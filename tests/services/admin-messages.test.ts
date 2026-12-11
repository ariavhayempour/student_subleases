import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { FEED_PAGE_SIZE } from '@/lib/admin-feed';
import { db } from '@/server/db/client';
import { adminAuditLog, listings, messages, users } from '@/server/db/schema';
import { listAdminMessages } from '@/server/services/admin-messages';
import { Forbidden } from '@/server/services/errors';
import { withRollback } from '../helpers/db';
import { actorFor, createSchool, createUser, insertListing } from '../helpers/fixtures';
import { insertConversation, insertMessage } from '../helpers/messaging';

const ago = (ms: number): Date => new Date(Date.now() - ms);
const HOUR = 3_600_000;

async function admin() {
  const user = await createUser();
  return { user, actor: actorFor(user.id, true) };
}

// A fresh school per test so other rows in the local database never leak into the feed.
async function thread() {
  const school = await createSchool();
  const host = await createUser({ displayName: 'Host H.', homeSchoolId: school.id });
  const renter = await createUser({ displayName: 'Renter R.', homeSchoolId: school.id });
  const listing = await insertListing(host.id, school.id, { reviewStatus: 'approved' });
  const convo = await insertConversation({
    listingId: listing.id,
    hostId: host.id,
    renterId: renter.id,
  });
  return { school, host, renter, listing, convo };
}

const auditRowsBy = (adminId: string) =>
  db().select().from(adminAuditLog).where(eq(adminAuditLog.adminId, adminId));

describe('listAdminMessages', () => {
  it('admins only, and a refused call logs nothing', () =>
    withRollback(async () => {
      const user = await createUser();
      await expect(listAdminMessages(actorFor(user.id), {})).rejects.toBeInstanceOf(Forbidden);
      expect(await auditRowsBy(user.id)).toHaveLength(0);
    }));

  it('lists a school’s messages newest first with both people, and logs the view', () =>
    withRollback(async () => {
      const { school, host, renter, listing, convo } = await thread();
      await insertMessage(convo.id, renter.id, 'is it free?', ago(2 * HOUR));
      await insertMessage(convo.id, host.id, 'yes', ago(HOUR));
      const { user, actor } = await admin();

      const feed = await listAdminMessages(actor, { school: school.slug });
      expect(feed.messages.map((m) => m.body)).toEqual(['yes', 'is it free?']);
      expect(feed.messages[0]).toMatchObject({
        conversationId: convo.id,
        sender: { id: host.id, displayName: 'Host H.', banned: false, restricted: false },
        recipient: { id: renter.id },
        listing: { id: listing.id },
        school: { slug: school.slug, name: school.name },
      });
      expect(feed.messages[1]).toMatchObject({
        sender: { id: renter.id },
        recipient: { id: host.id },
      });
      expect(feed.nextCursor).toBeNull();

      const rows = await auditRowsBy(user.id);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        action: 'viewed_messages',
        targetType: 'messages',
        targetId: 'all',
        snapshot: { window: '24h', school: school.slug },
      });
    }));

  it('limits to the chosen window', () =>
    withRollback(async () => {
      const { school, renter, convo } = await thread();
      await insertMessage(convo.id, renter.id, 'recent', ago(HOUR));
      await insertMessage(convo.id, renter.id, 'two days', ago(48 * HOUR));
      await insertMessage(convo.id, renter.id, 'a month', ago(30 * 24 * HOUR));
      const { actor } = await admin();
      const bodies = async (window: string) =>
        (await listAdminMessages(actor, { school: school.slug, window })).messages.map(
          (m) => m.body,
        );
      expect(await bodies('24h')).toEqual(['recent']);
      expect(await bodies('7d')).toEqual(['recent', 'two days']);
      expect(await bodies('all')).toEqual(['recent', 'two days', 'a month']);
    }));

  it('filters to one sender and logs the view against that user', () =>
    withRollback(async () => {
      const { school, host, renter, convo } = await thread();
      await insertMessage(convo.id, renter.id, 'from renter', ago(HOUR));
      await insertMessage(convo.id, host.id, 'from host', ago(HOUR / 2));
      const { user, actor } = await admin();

      const feed = await listAdminMessages(actor, { school: school.slug, sender: renter.id });
      expect(feed.messages.map((m) => m.body)).toEqual(['from renter']);
      expect(feed.sender).toMatchObject({ id: renter.id, displayName: 'Renter R.' });
      const [row] = await auditRowsBy(user.id);
      expect(row).toMatchObject({ targetType: 'user', targetId: renter.id });
    }));

  it('ranks top senders with message, conversation, and started counts', () =>
    withRollback(async () => {
      const school = await createSchool({ shortName: 'Short U' });
      const spammer = await createUser({ homeSchoolId: school.id, status: 'banned' });
      const hosts = await Promise.all([1, 2, 3].map(() => createUser()));
      for (const host of hosts) {
        const listing = await insertListing(host.id, school.id, { reviewStatus: 'approved' });
        const convo = await insertConversation({
          listingId: listing.id,
          hostId: host.id,
          renterId: spammer.id,
          createdAt: ago(HOUR),
        });
        await insertMessage(convo.id, spammer.id, 'cheap rooms', ago(HOUR));
        await insertMessage(convo.id, spammer.id, 'reply pls', ago(HOUR / 2));
      }
      await db()
        .update(users)
        .set({ messagingRestrictedAt: new Date() })
        .where(eq(users.id, spammer.id));
      const { actor } = await admin();

      const feed = await listAdminMessages(actor, { school: school.slug });
      expect(feed.topSenders).toHaveLength(1);
      expect(feed.topSenders[0]).toMatchObject({
        id: spammer.id,
        banned: true,
        restricted: true,
        homeSchool: { slug: school.slug, name: 'Short U' },
        messages: 6,
        conversations: 3,
        started: 3,
      });
    }));

  it('falls back to the sender’s home school once the listing is gone', () =>
    withRollback(async () => {
      const { school, host, renter, listing, convo } = await thread();
      await db().delete(listings).where(eq(listings.id, listing.id));
      await insertMessage(convo.id, renter.id, 'still here?', ago(HOUR));
      const { actor } = await admin();

      const feed = await listAdminMessages(actor, { school: school.slug });
      expect(feed.messages).toHaveLength(1);
      expect(feed.messages[0]).toMatchObject({
        listing: null,
        school: { slug: school.slug },
        recipient: { id: host.id },
      });
    }));

  it('shows a deleted sender’s message to the remaining participant', () =>
    withRollback(async () => {
      const { school, host, renter, convo } = await thread();
      await insertMessage(convo.id, renter.id, 'bye', ago(HOUR));
      await db().delete(users).where(eq(users.id, renter.id));
      const { actor } = await admin();

      const feed = await listAdminMessages(actor, { school: school.slug });
      expect(feed.messages[0]).toMatchObject({ sender: null, recipient: { id: host.id } });
      expect(feed.topSenders).toEqual([]);
    }));

  it('pages with a cursor', () =>
    withRollback(async () => {
      const { school, renter, convo } = await thread();
      const base = Date.now() - HOUR;
      await db()
        .insert(messages)
        .values(
          Array.from({ length: FEED_PAGE_SIZE + 5 }, (_, i) => ({
            conversationId: convo.id,
            senderId: renter.id,
            body: `m${i}`,
            createdAt: new Date(base + i * 1000),
          })),
        );
      const { actor } = await admin();

      const first = await listAdminMessages(actor, { school: school.slug });
      expect(first.messages).toHaveLength(FEED_PAGE_SIZE);
      expect(first.messages[0].body).toBe(`m${FEED_PAGE_SIZE + 4}`);
      expect(first.nextCursor).toBe(first.messages.at(-1)?.id);

      const second = await listAdminMessages(actor, {
        school: school.slug,
        before: first.nextCursor,
      });
      expect(second.messages.map((m) => m.body)).toEqual(['m4', 'm3', 'm2', 'm1', 'm0']);
      expect(second.nextCursor).toBeNull();
    }));
});
