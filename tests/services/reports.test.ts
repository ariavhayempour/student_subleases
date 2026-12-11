import { and, eq, inArray, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
  AUTO_RESTRICT_REPORTERS,
  MAX_REPORTS_PER_DAY,
  REPORT_DUPLICATE,
  REPORT_RATE_LIMITED,
} from '@/lib/moderation-options';
import { db, rootDb } from '@/server/db/client';
import {
  adminAuditLog,
  blocks,
  conversations,
  listings,
  messages,
  reports,
  schools,
  users,
} from '@/server/db/schema';
import { ANONYMOUS } from '@/server/services/actor';
import {
  Conflict,
  Forbidden,
  NotFound,
  RateLimited,
  ValidationError,
} from '@/server/services/errors';
import { createReport } from '@/server/services/reports';
import {
  actorFor,
  createSchool,
  createUser as createAnyUser,
  insertListing,
} from '../helpers/fixtures';
import { insertConversation, insertMessage, liveListing } from '../helpers/messaging';
import { insertReport } from '../helpers/moderation';
import { withRollback } from '../helpers/db';

const HOUR = 3_600_000;

// Reporting needs a finished onboarding, so users here get a home school unless a test picks one.
async function createUser(
  overrides: Parameters<typeof createAnyUser>[0] = {},
): ReturnType<typeof createAnyUser> {
  const [seeded] = await db()
    .select({ id: schools.id })
    .from(schools)
    .where(eq(schools.slug, 'uw-madison'));
  return createAnyUser({ homeSchoolId: seeded.id, ...overrides });
}

async function fieldErrors(promise: Promise<unknown>): Promise<Record<string, string[]>> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ValidationError) return error.fieldErrors;
    throw error;
  }
  throw new Error('Expected ValidationError');
}

async function auditRows(targetId: string) {
  return db().select().from(adminAuditLog).where(eq(adminAuditLog.targetId, targetId));
}

describe('createReport', () => {
  it('creates a report on a user, a public listing, and a message', async () => {
    await withRollback(async () => {
      const { owner, listing } = await liveListing();
      const reporter = await createUser({ homeSchoolId: listing.schoolId });
      const actor = actorFor(reporter.id);
      const conversation = await insertConversation({
        listingId: listing.id,
        hostId: owner.id,
        renterId: reporter.id,
      });
      const message = await insertMessage(conversation.id, owner.id, 'hello');

      const onUser = await createReport(actor, {
        targetType: 'user',
        targetId: owner.id,
        reason: 'scam',
        details: '  looks fake  ',
      });
      expect(onUser.autoHidden).toBe(false);
      const [row] = await db().select().from(reports).where(eq(reports.id, onUser.id));
      expect(row).toMatchObject({
        reporterId: reporter.id,
        targetType: 'user',
        targetId: owner.id,
        reason: 'scam',
        status: 'open',
        details: 'looks fake',
      });

      const onListing = await createReport(actor, {
        targetType: 'listing',
        targetId: listing.id,
        reason: 'spam',
        details: '',
      });
      expect(onListing.autoHidden).toBe(false);
      const [listingRow] = await db().select().from(reports).where(eq(reports.id, onListing.id));
      expect(listingRow.details).toBeNull();

      const onMessage = await createReport(actor, {
        targetType: 'message',
        targetId: message.id,
        reason: 'harassment',
      });
      expect(onMessage.autoHidden).toBe(false);
      const [messageRow] = await db().select().from(reports).where(eq(reports.id, onMessage.id));
      expect(listingRow).toMatchObject({ targetType: 'listing', targetId: listing.id });
      expect(messageRow).toMatchObject({ targetType: 'message', targetId: message.id });
    });
  });

  it('rejects the system-only repeat_school_email reason', async () => {
    await withRollback(async () => {
      const { owner } = await liveListing();
      const reporter = await createUser();
      await expect(
        createReport(actorFor(reporter.id), {
          targetType: 'user',
          targetId: owner.id,
          reason: 'repeat_school_email',
        }),
      ).rejects.toBeInstanceOf(ValidationError);
    });
  });

  it('rejects a second open report, allows one after resolution', async () => {
    await withRollback(async () => {
      const { owner } = await liveListing();
      const reporter = await createUser();
      const input = { targetType: 'user', targetId: owner.id, reason: 'spam' };
      const first = await createReport(actorFor(reporter.id), input);
      await expect(createReport(actorFor(reporter.id), input)).rejects.toThrow(
        new Conflict(REPORT_DUPLICATE),
      );
      await db().update(reports).set({ status: 'resolved' }).where(eq(reports.id, first.id));
      await expect(createReport(actorFor(reporter.id), input)).resolves.toBeTruthy();
    });
  });

  it('does not reveal targets the reporter cannot see', async () => {
    await withRollback(async () => {
      const owner = await createUser();
      const reporter = await createUser();
      const { school } = await liveListing();
      const pending = await insertListing(owner.id, school.id);
      const other = await createUser();
      const conversation = await insertConversation({
        listingId: pending.id,
        hostId: owner.id,
        renterId: other.id,
      });
      const message = await insertMessage(conversation.id, owner.id, 'hi');
      const actor = actorFor(reporter.id);
      const base = { reason: 'spam' };
      await expect(
        createReport(actor, { ...base, targetType: 'listing', targetId: pending.id }),
      ).rejects.toBeInstanceOf(NotFound);
      await expect(
        createReport(actor, { ...base, targetType: 'listing', targetId: 'nope' }),
      ).rejects.toBeInstanceOf(NotFound);
      await expect(
        createReport(actor, { ...base, targetType: 'message', targetId: message.id }),
      ).rejects.toBeInstanceOf(NotFound);
      await expect(
        createReport(actor, { ...base, targetType: 'user', targetId: 'user_missing' }),
      ).rejects.toBeInstanceOf(NotFound);
    });
  });

  it('lets a renter report a non-public listing they have a conversation on', async () => {
    await withRollback(async () => {
      const { owner, listing } = await liveListing();
      const renter = await createUser({ homeSchoolId: listing.schoolId });
      await insertConversation({ listingId: listing.id, hostId: owner.id, renterId: renter.id });
      await db().update(listings).set({ status: 'taken' }).where(eq(listings.id, listing.id));
      await expect(
        createReport(actorFor(renter.id), {
          targetType: 'listing',
          targetId: listing.id,
          reason: 'scam',
        }),
      ).resolves.toMatchObject({ autoHidden: false });
    });
  });

  it('does not reveal a public listing across a block', async () => {
    await withRollback(async () => {
      const { owner, listing } = await liveListing();
      const reporter = await createUser({ homeSchoolId: listing.schoolId });
      const input = { targetType: 'listing', targetId: listing.id, reason: 'spam' };
      await db().insert(blocks).values({ blockerId: owner.id, blockedId: reporter.id });
      await expect(createReport(actorFor(reporter.id), input)).rejects.toBeInstanceOf(NotFound);
      await db().delete(blocks);
      await db().insert(blocks).values({ blockerId: reporter.id, blockedId: owner.id });
      await expect(createReport(actorFor(reporter.id), input)).rejects.toBeInstanceOf(NotFound);
      await insertConversation({ listingId: listing.id, hostId: owner.id, renterId: reporter.id });
      await expect(createReport(actorFor(reporter.id), input)).resolves.toBeTruthy();
    });
  });

  it('refuses self-reports with field errors', async () => {
    await withRollback(async () => {
      const { owner, listing } = await liveListing();
      await db()
        .update(users)
        .set({ homeSchoolId: listing.schoolId })
        .where(eq(users.id, owner.id));
      const renter = await createUser();
      const conversation = await insertConversation({
        listingId: listing.id,
        hostId: owner.id,
        renterId: renter.id,
      });
      const message = await insertMessage(conversation.id, renter.id, 'mine');
      const base = { reason: 'spam' };
      expect(
        await fieldErrors(
          createReport(actorFor(owner.id), { ...base, targetType: 'user', targetId: owner.id }),
        ),
      ).toEqual({ targetId: ["You can't report yourself"] });
      expect(
        await fieldErrors(
          createReport(actorFor(owner.id), {
            ...base,
            targetType: 'listing',
            targetId: listing.id,
          }),
        ),
      ).toEqual({ targetId: ["You can't report your own listing"] });
      expect(
        await fieldErrors(
          createReport(actorFor(renter.id), {
            ...base,
            targetType: 'message',
            targetId: message.id,
          }),
        ),
      ).toEqual({ targetId: ["You can't report your own message"] });
    });
  });

  it('validates reason and details', async () => {
    await withRollback(async () => {
      const { owner } = await liveListing();
      const actor = actorFor((await createUser()).id);
      const base = { targetType: 'user', targetId: owner.id };
      expect((await fieldErrors(createReport(actor, { ...base, reason: 'bogus' }))).reason).toEqual(
        ['Choose a reason'],
      );
      expect(
        (
          await fieldErrors(
            createReport(actor, { ...base, reason: 'spam', details: 'a'.repeat(1001) }),
          )
        ).details,
      ).toEqual(['Keep details under 1,000 characters']);
    });
  });

  it('limits reports to 20 per rolling 24 hours', async () => {
    await withRollback(async () => {
      const { owner } = await liveListing();
      const reporter = await createUser();
      const old = [];
      for (let i = 0; i < MAX_REPORTS_PER_DAY; i += 1) {
        old.push(
          await insertReport({
            reporterId: reporter.id,
            targetType: 'user',
            targetId: `user_x${i}`,
            status: 'resolved',
            createdAt: new Date(Date.now() - 23 * HOUR),
          }),
        );
      }
      const input = { targetType: 'user', targetId: owner.id, reason: 'spam' };
      await expect(createReport(actorFor(reporter.id), input)).rejects.toThrow(
        new RateLimited(REPORT_RATE_LIMITED),
      );
      await db()
        .update(reports)
        .set({ createdAt: new Date(Date.now() - 25 * HOUR) })
        .where(eq(reports.id, old[0].id));
      await expect(createReport(actorFor(reporter.id), input)).resolves.toBeTruthy();
    });
  });

  it('requires sign-in', async () => {
    await expect(
      createReport(ANONYMOUS, { targetType: 'user', targetId: 'x', reason: 'spam' }),
    ).rejects.toBeInstanceOf(Forbidden);
  });
});

describe('auto-hide', () => {
  const reportListing = (reporterId: string, listingId: string) =>
    createReport(actorFor(reporterId), {
      targetType: 'listing',
      targetId: listingId,
      reason: 'scam',
    });

  it('auto-hides an approved listing at 3 distinct reporters', async () => {
    await withRollback(async () => {
      const { listing } = await liveListing();
      // now() is frozen in the test transaction, so backdate the listing before reports arrive
      await db()
        .update(listings)
        .set({ createdAt: new Date(Date.now() - HOUR) })
        .where(eq(listings.id, listing.id));
      const local = { homeSchoolId: listing.schoolId };
      const [a, b, c] = [await createUser(local), await createUser(local), await createUser(local)];
      const first = await reportListing(a.id, listing.id);
      await db().update(reports).set({ status: 'resolved' }).where(eq(reports.id, first.id));
      await reportListing(a.id, listing.id);
      expect((await reportListing(b.id, listing.id)).autoHidden).toBe(false);
      const [still] = await db().select().from(listings).where(eq(listings.id, listing.id));
      expect(still.reviewStatus).toBe('approved');

      expect((await reportListing(c.id, listing.id)).autoHidden).toBe(true);
      const [hidden] = await db().select().from(listings).where(eq(listings.id, listing.id));
      expect(hidden.reviewStatus).toBe('hidden');
      const audit = await auditRows(listing.id);
      expect(audit).toHaveLength(1);
      expect(audit[0]).toMatchObject({
        action: 'auto_hid_listing',
        adminId: null,
        targetType: 'listing',
        targetId: listing.id,
      });
    });
  });

  it('counts only reports after the latest review', async () => {
    await withRollback(async () => {
      const { listing } = await liveListing();
      const local = { homeSchoolId: listing.schoolId };
      const reporters = [
        await createUser(local),
        await createUser(local),
        await createUser(local),
        await createUser(local),
      ];
      await db()
        .update(listings)
        .set({ reviewedAt: new Date(Date.now() - HOUR / 2) })
        .where(eq(listings.id, listing.id));
      for (const u of reporters.slice(0, 2)) {
        await insertReport({
          reporterId: u.id,
          targetType: 'listing',
          targetId: listing.id,
          createdAt: new Date(Date.now() - HOUR),
        });
      }
      expect((await reportListing(reporters[2].id, listing.id)).autoHidden).toBe(false);
      await insertReport({
        reporterId: (await createUser()).id,
        targetType: 'listing',
        targetId: listing.id,
      });
      expect((await reportListing(reporters[3].id, listing.id)).autoHidden).toBe(true);
    });
  });

  it('ignores reports filed before reviewed_at and hides at 3 new distinct reporters', async () => {
    await withRollback(async () => {
      const { listing } = await liveListing();
      await db()
        .update(listings)
        .set({
          createdAt: new Date(Date.now() - 2 * HOUR),
          reviewedAt: new Date(Date.now() - HOUR / 2),
        })
        .where(eq(listings.id, listing.id));
      for (let i = 0; i < 2; i += 1) {
        await insertReport({
          reporterId: (await createUser()).id,
          targetType: 'listing',
          targetId: listing.id,
          createdAt: new Date(Date.now() - HOUR),
        });
      }
      const local = { homeSchoolId: listing.schoolId };
      const [a, b, c] = [await createUser(local), await createUser(local), await createUser(local)];
      expect((await reportListing(a.id, listing.id)).autoHidden).toBe(false);
      expect((await reportListing(b.id, listing.id)).autoHidden).toBe(false);
      const [still] = await db().select().from(listings).where(eq(listings.id, listing.id));
      expect(still.reviewStatus).toBe('approved');
      expect((await reportListing(c.id, listing.id)).autoHidden).toBe(true);
      const [hidden] = await db().select().from(listings).where(eq(listings.id, listing.id));
      expect(hidden.reviewStatus).toBe('hidden');
      expect((await auditRows(listing.id)).map((row) => row.action)).toEqual(['auto_hid_listing']);
    });
  });

  it('does not auto-hide pending listings and never hides users', async () => {
    await withRollback(async () => {
      const { owner, school } = await liveListing();
      const pending = await insertListing(owner.id, school.id);
      const target = await createUser();
      for (let i = 0; i < 3; i += 1) {
        const reporter = await createUser({ homeSchoolId: school.id });
        await insertConversation({
          listingId: pending.id,
          hostId: owner.id,
          renterId: reporter.id,
        });
        expect((await reportListing(reporter.id, pending.id)).autoHidden).toBe(false);
        await createReport(actorFor(reporter.id), {
          targetType: 'user',
          targetId: target.id,
          reason: 'scam',
        });
      }
      const [row] = await db().select().from(listings).where(eq(listings.id, pending.id));
      expect(row.reviewStatus).toBe('pending');
      const [user] = await db().select().from(users).where(eq(users.id, target.id));
      expect(user.status).toBe('active');
      expect(await auditRows(pending.id)).toHaveLength(0);
      expect(
        await db()
          .select()
          .from(adminAuditLog)
          .where(and(eq(adminAuditLog.targetType, 'user'), eq(adminAuditLog.targetId, target.id))),
      ).toHaveLength(0);
    });
  });
});

describe('auto-restrict', () => {
  const HOUR_AGO = () => new Date(Date.now() - HOUR);

  // now() is frozen in the test transaction, so the sender is backdated before reports arrive.
  async function senderWithMessages(
    count: number,
    overrides: Partial<typeof users.$inferInsert> = {},
  ) {
    const sender = await createUser({ createdAt: HOUR_AGO(), ...overrides });
    const school = await createSchool();
    const messageIds: string[] = [];
    for (let i = 0; i < count; i += 1) {
      const host = await createUser();
      const listing = await insertListing(host.id, school.id, { reviewStatus: 'approved' });
      const conversation = await insertConversation({
        listingId: listing.id,
        hostId: host.id,
        renterId: sender.id,
      });
      messageIds.push((await insertMessage(conversation.id, sender.id, 'hi')).id);
    }
    return { sender, school, messageIds };
  }

  const reportMessage = (reporterId: string, messageId: string) =>
    createReport(actorFor(reporterId), {
      targetType: 'message',
      targetId: messageId,
      reason: 'scam',
    });

  const reportUser = (reporterId: string, userId: string) =>
    createReport(actorFor(reporterId), { targetType: 'user', targetId: userId, reason: 'scam' });

  const restrictedAt = async (id: string) =>
    (await db().select().from(users).where(eq(users.id, id)))[0].messagingRestrictedAt;

  // Each message report needs its own reporter in the conversation, so reporters are the hosts.
  async function hostReporters(messageIds: string[]) {
    const rows = await db()
      .select({ id: messages.id, hostId: conversations.hostId })
      .from(messages)
      .innerJoin(conversations, eq(conversations.id, messages.conversationId));
    return messageIds.map((id) => rows.find((r) => r.id === id)!.hostId!);
  }

  // Real concurrency needs committed rows on separate connections, so these clean up by hand.
  async function cleanup(userIds: string[], messageIds: string[]) {
    if (messageIds.length)
      await rootDb().delete(reports).where(inArray(reports.targetId, messageIds));
    if (userIds.length) {
      await rootDb().delete(adminAuditLog).where(inArray(adminAuditLog.targetId, userIds));
      await rootDb().delete(conversations).where(inArray(conversations.hostId, userIds));
      await rootDb().delete(users).where(inArray(users.id, userIds));
    }
  }

  // Two warm connections let both transactions overlap instead of queueing.
  const warmPool = () =>
    Promise.all(
      [0, 1].map(() => rootDb().transaction((t) => t.execute(sql`select pg_sleep(0.05)`))),
    );

  it('restricts once when the third and fourth reporters race', async () => {
    const userIds: string[] = [];
    const messageIds: string[] = [];
    try {
      for (let round = 0; round < 3; round += 1) {
        await warmPool();
        const sender = await createUser({ createdAt: HOUR_AGO() });
        userIds.push(sender.id);
        const reporters: Array<{ id: string; messageId: string }> = [];
        for (let i = 0; i < 4; i += 1) {
          const host = await createUser();
          userIds.push(host.id);
          const conversation = await insertConversation({
            listingId: null,
            hostId: host.id,
            renterId: sender.id,
          });
          const message = await insertMessage(conversation.id, sender.id, 'hi');
          messageIds.push(message.id);
          reporters.push({ id: host.id, messageId: message.id });
        }
        await reportMessage(reporters[0].id, reporters[0].messageId);
        await reportMessage(reporters[1].id, reporters[1].messageId);
        const results = await Promise.all(
          reporters.slice(2).map((r) => reportMessage(r.id, r.messageId)),
        );
        expect(results.filter((r) => r.autoRestricted)).toHaveLength(1);
        expect(await restrictedAt(sender.id)).not.toBeNull();
        const audit = await rootDb()
          .select()
          .from(adminAuditLog)
          .where(
            and(
              eq(adminAuditLog.targetId, sender.id),
              eq(adminAuditLog.action, 'auto_restricted_user'),
            ),
          );
        expect(audit).toHaveLength(1);
      }
    } finally {
      await cleanup(userIds, messageIds);
    }
  });

  it('lets two users report each other concurrently without deadlocking', async () => {
    const userIds: string[] = [];
    const messageIds: string[] = [];
    try {
      for (let round = 0; round < 5; round += 1) {
        await warmPool();
        const a = await createUser({ createdAt: HOUR_AGO() });
        const b = await createUser({ createdAt: HOUR_AGO() });
        userIds.push(a.id, b.id);
        const conversation = await insertConversation({
          listingId: null,
          hostId: a.id,
          renterId: b.id,
        });
        const fromA = await insertMessage(conversation.id, a.id, 'hi');
        const fromB = await insertMessage(conversation.id, b.id, 'hello');
        messageIds.push(fromA.id, fromB.id);
        const results = await Promise.all([
          reportMessage(a.id, fromB.id),
          reportMessage(b.id, fromA.id),
        ]);
        expect(results).toHaveLength(2);
      }
    } finally {
      await cleanup(userIds, messageIds);
    }
  });

  it('restricts at exactly 3 distinct reporters', async () => {
    await withRollback(async () => {
      expect(AUTO_RESTRICT_REPORTERS).toBe(3);
      const { sender, messageIds } = await senderWithMessages(3);
      const [h1, h2, h3] = await hostReporters(messageIds);
      expect((await reportMessage(h1, messageIds[0])).autoRestricted).toBe(false);
      expect((await reportMessage(h2, messageIds[1])).autoRestricted).toBe(false);
      expect(await restrictedAt(sender.id)).toBeNull();

      // h3 reports the user; a user report counts the same as a message report
      const third = await reportUser(h3, sender.id);
      expect(third.autoRestricted).toBe(true);
      expect(third.autoHidden).toBe(false);
      expect(await restrictedAt(sender.id)).not.toBeNull();
      const audit = await auditRows(sender.id);
      expect(audit).toHaveLength(1);
      expect(audit[0]).toMatchObject({
        action: 'auto_restricted_user',
        adminId: null,
        targetType: 'user',
        targetId: sender.id,
      });
    });
  });

  it('counts a reporter once across user and message reports', async () => {
    await withRollback(async () => {
      const { sender, messageIds } = await senderWithMessages(2);
      const [h1, h2] = await hostReporters(messageIds);
      await reportUser(h1, sender.id);
      await reportMessage(h1, messageIds[0]);
      const last = await reportMessage(h2, messageIds[1]);
      expect(last.autoRestricted).toBe(false);
      expect(await restrictedAt(sender.id)).toBeNull();
    });
  });

  it('ignores listing reports and system reports', async () => {
    await withRollback(async () => {
      const { sender, school, messageIds } = await senderWithMessages(2);
      const [h1, h2] = await hostReporters(messageIds);
      const own = await insertListing(sender.id, school.id, { reviewStatus: 'approved' });
      const other = await createUser();
      await insertReport({ reporterId: other.id, targetType: 'listing', targetId: own.id });
      const systemReporter = await createUser();
      await insertReport({
        reporterId: systemReporter.id,
        targetType: 'user',
        targetId: sender.id,
        source: 'system',
      });
      await reportMessage(h1, messageIds[0]);
      expect((await reportMessage(h2, messageIds[1])).autoRestricted).toBe(false);
      expect(await restrictedAt(sender.id)).toBeNull();
    });
  });

  it('ignores reporters who deleted their account', async () => {
    await withRollback(async () => {
      const { sender, messageIds } = await senderWithMessages(2);
      const [h1, h2] = await hostReporters(messageIds);
      await insertReport({
        reporterId: null,
        targetType: 'user',
        targetId: sender.id,
        source: 'user',
      });
      await reportMessage(h1, messageIds[0]);
      expect((await reportMessage(h2, messageIds[1])).autoRestricted).toBe(false);
      expect(await restrictedAt(sender.id)).toBeNull();
    });
  });

  it('counts only reports after messaging_reviewed_at', async () => {
    await withRollback(async () => {
      const { sender, messageIds } = await senderWithMessages(1);
      await db()
        .update(users)
        .set({ messagingReviewedAt: new Date(Date.now() - HOUR / 2) })
        .where(eq(users.id, sender.id));
      for (let i = 0; i < 3; i += 1) {
        const old = await createUser();
        await insertReport({
          reporterId: old.id,
          targetType: 'user',
          targetId: sender.id,
          createdAt: HOUR_AGO(),
        });
      }
      const [host] = await hostReporters(messageIds);
      expect((await reportMessage(host, messageIds[0])).autoRestricted).toBe(false);
      expect(await restrictedAt(sender.id)).toBeNull();
    });
  });

  it('never restricts admins', async () => {
    await withRollback(async () => {
      const { sender, messageIds } = await senderWithMessages(3, { isAdmin: true });
      const hosts = await hostReporters(messageIds);
      let last = { autoRestricted: true };
      for (const [i, host] of hosts.entries()) last = await reportMessage(host, messageIds[i]);
      expect(last.autoRestricted).toBe(false);
      expect(await restrictedAt(sender.id)).toBeNull();
      expect(await auditRows(sender.id)).toHaveLength(0);
    });
  });

  it('does not restrict twice', async () => {
    await withRollback(async () => {
      const { sender, messageIds } = await senderWithMessages(4);
      const hosts = await hostReporters(messageIds);
      for (const [i, host] of hosts.slice(0, 3).entries()) await reportMessage(host, messageIds[i]);
      expect(await restrictedAt(sender.id)).not.toBeNull();
      expect((await reportMessage(hosts[3], messageIds[3])).autoRestricted).toBe(false);
      expect(await auditRows(sender.id)).toHaveLength(1);
    });
  });
});
