import { eq, inArray, sql } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { db, rootDb } from '@/server/db/client';
import { reports, schoolEmailClaims, schoolEmailDomains, users } from '@/server/db/schema';
import {
  findVerifiedSchoolEmail,
  isSchoolEmailKeyTaken,
  matchVerifiedSchoolEmail,
  recordSchoolEmailClaim,
} from '@/server/services/school-email';
import { getVerifiedEmails } from '@/server/clerk/users';
import { withRollback } from '../helpers/db';
import { createSchool, createUser } from '../helpers/fixtures';

vi.mock('@/server/clerk/users', () => ({ getVerifiedEmails: vi.fn() }));

describe('matchVerifiedSchoolEmail', () => {
  it('matches the first school email and normalizes it', () =>
    withRollback(async () => {
      const match = await matchVerifiedSchoolEmail(['me@gmail.com', 'Jane@CS.Wisc.edu']);
      expect(match).toMatchObject({
        schoolSlug: 'uw-madison',
        email: 'jane@cs.wisc.edu',
        key: 'jane@cs.wisc.edu',
      });
    }));

  it('lets order win between schools', () =>
    withRollback(async () => {
      const match = await matchVerifiedSchoolEmail(['a@umich.edu', 'b@wisc.edu']);
      expect(match?.schoolSlug).toBe('umich');
    }));

  it('returns null for no emails', () =>
    withRollback(async () => {
      expect(await matchVerifiedSchoolEmail([])).toBeNull();
    }));

  it('ignores a domain whose school is inactive', () =>
    withRollback(async () => {
      const school = await createSchool({ isActive: false });
      await db()
        .insert(schoolEmailDomains)
        .values({ domain: 'inactive-test.edu', schoolId: school.id });
      expect(await matchVerifiedSchoolEmail(['x@inactive-test.edu'])).toBeNull();
    }));
});

describe('findVerifiedSchoolEmail', () => {
  it('wraps the Clerk lookup and the match', () =>
    withRollback(async () => {
      vi.mocked(getVerifiedEmails).mockResolvedValue(['k@wisc.edu']);
      expect((await findVerifiedSchoolEmail('user_x'))?.schoolSlug).toBe('uw-madison');
      expect(getVerifiedEmails).toHaveBeenCalledWith('user_x');
    }));
});

describe('isSchoolEmailKeyTaken', () => {
  it('is true only when another account holds the key', () =>
    withRollback(async () => {
      const holder = await createUser({ schoolEmailKey: 'taken@wisc.edu' });
      const other = await createUser();
      expect(await isSchoolEmailKeyTaken('taken@wisc.edu', other.id)).toBe(true);
      expect(await isSchoolEmailKeyTaken('taken@wisc.edu', holder.id)).toBe(false);
      expect(await isSchoolEmailKeyTaken('free@wisc.edu', other.id)).toBe(false);
    }));
});

const reportsFor = (userIds: string[]) =>
  db().select().from(reports).where(inArray(reports.targetId, userIds));

describe('recordSchoolEmailClaim', () => {
  it('does not report the first two claims', () =>
    withRollback(async () => {
      const [a, b] = [await createUser(), await createUser()];
      const ids = [a.id, b.id];
      await expect(recordSchoolEmailClaim(db(), a.id, 'k1@wisc.edu')).resolves.toEqual({
        flagged: false,
      });
      await expect(recordSchoolEmailClaim(db(), b.id, 'k1@wisc.edu')).resolves.toEqual({
        flagged: false,
      });
      expect(await reportsFor(ids)).toHaveLength(0);
    }));

  it('reports the third claim once and links it', () =>
    withRollback(async () => {
      const users3 = [await createUser(), await createUser(), await createUser()];
      for (const u of users3.slice(0, 2)) await recordSchoolEmailClaim(db(), u.id, 'k2@wisc.edu');
      await expect(recordSchoolEmailClaim(db(), users3[2].id, 'k2@wisc.edu')).resolves.toEqual({
        flagged: true,
      });
      const rows = await reportsFor(users3.map((u) => u.id));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        source: 'system',
        reporterId: null,
        targetType: 'user',
        targetId: users3[2].id,
        reason: 'repeat_school_email',
        details: 'This school email has been used on 3 accounts.',
      });
      const [claim] = await db()
        .select()
        .from(schoolEmailClaims)
        .where(eq(schoolEmailClaims.userId, users3[2].id));
      expect(claim.reportId).toBe(rows[0].id);

      const fourth = await createUser();
      const allIds = [...users3, fourth].map((u) => u.id);
      await expect(recordSchoolEmailClaim(db(), fourth.id, 'k2@wisc.edu')).resolves.toEqual({
        flagged: false,
      });
      expect(await reportsFor(allIds)).toHaveLength(1);
    }));

  it('reports again after the open report is resolved', () =>
    withRollback(async () => {
      const ids: string[] = [];
      for (let i = 0; i < 4; i++) ids.push((await createUser()).id);
      for (const id of ids.slice(0, 3)) await recordSchoolEmailClaim(db(), id, 'k3@wisc.edu');
      await db().update(reports).set({ status: 'resolved' }).where(inArray(reports.targetId, ids));
      await recordSchoolEmailClaim(db(), ids[3], 'k3@wisc.edu');
      expect(await reportsFor(ids)).toHaveLength(2);
    }));

  it('counts claims whose earlier users were deleted', () =>
    withRollback(async () => {
      const early = [await createUser(), await createUser()];
      for (const u of early) await recordSchoolEmailClaim(db(), u.id, 'k4@wisc.edu');
      await db()
        .delete(users)
        .where(
          inArray(
            users.id,
            early.map((u) => u.id),
          ),
        );
      const third = await createUser();
      await expect(recordSchoolEmailClaim(db(), third.id, 'k4@wisc.edu')).resolves.toEqual({
        flagged: true,
      });
    }));

  // Real concurrency needs committed rows on separate connections, so it cleans up by hand.
  it('files once under concurrent third claims', async () => {
    const created: string[] = [];
    try {
      for (let round = 0; round < 5; round++) {
        await Promise.all(
          [0, 1].map(() => rootDb().transaction((t) => t.execute(sql`select pg_sleep(0.05)`))),
        );
        const key = `race${Date.now()}${round}@wisc.edu`;
        const people = [];
        for (let i = 0; i < 4; i++) {
          const [u] = await rootDb()
            .insert(users)
            .values({
              id: `user_race_${Date.now()}_${round}_${i}`,
              firstName: 'R',
              lastName: 'T',
              displayName: 'R T.',
            })
            .returning();
          people.push(u);
          created.push(u.id);
        }
        for (const u of people.slice(0, 2)) {
          await rootDb().transaction((tx) => recordSchoolEmailClaim(tx, u.id, key));
        }
        const results = await Promise.all(
          people
            .slice(2)
            .map((u) => rootDb().transaction((tx) => recordSchoolEmailClaim(tx, u.id, key))),
        );
        expect(results.filter((r) => r.flagged)).toHaveLength(1);
        const rows = await rootDb()
          .select()
          .from(reports)
          .where(inArray(reports.targetId, created));
        expect(rows.filter((r) => r.reason === 'repeat_school_email')).toHaveLength(round + 1);
      }
    } finally {
      if (created.length) {
        await rootDb().delete(reports).where(inArray(reports.targetId, created));
        await rootDb().delete(schoolEmailClaims).where(inArray(schoolEmailClaims.userId, created));
        await rootDb().delete(users).where(inArray(users.id, created));
      }
    }
  });
});
