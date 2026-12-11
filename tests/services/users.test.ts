import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { db } from '@/server/db/client';
import { schoolEmailClaims, schools, users } from '@/server/db/schema';
import { getVerifiedEmails } from '@/server/clerk/users';
import { deleteProcessedPhotos } from '@/server/services/photos';
import { ANONYMOUS } from '@/server/services/actor';
import { Conflict, Forbidden, ValidationError } from '@/server/services/errors';
import {
  completeOnboarding,
  deleteUserFromClerk,
  ensureUser,
  getOnboardingState,
  getSchoolEmail,
  getUserById,
  syncAdminFlag,
  syncUserFromClerk,
} from '@/server/services/users';
import { withRollback } from '../helpers/db';
import {
  actorFor,
  createSchool,
  createUser,
  insertListing,
  insertPhoto,
} from '../helpers/fixtures';
import { RATE_LIMITS } from '@/server/services/rate-limit';
import { expectRateLimited } from '../helpers/rate-limit';

vi.mock('@/server/services/photos', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/server/services/photos')>()),
  deleteProcessedPhotos: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/server/clerk/users', () => ({ getVerifiedEmails: vi.fn() }));

const seededId = async (slug: string): Promise<string> =>
  (await db().select({ id: schools.id }).from(schools).where(eq(schools.slug, slug)))[0].id;

describe('Clerk sync', () => {
  it('creates, updates, and bans idempotently', () =>
    withRollback(async () => {
      await syncUserFromClerk({
        id: 'user_sync',
        firstName: 'Ada',
        lastName: 'Lovelace',
        banned: false,
        isAdmin: false,
      });
      await syncUserFromClerk({
        id: 'user_sync',
        firstName: 'Ada',
        lastName: 'Lovelace',
        banned: false,
        isAdmin: false,
      });
      await syncUserFromClerk({
        id: 'user_sync',
        firstName: 'Ada',
        lastName: 'Byron',
        banned: true,
        isAdmin: false,
      });
      const row = await getUserById('user_sync');
      expect(row).toMatchObject({
        firstName: 'Ada',
        lastName: 'Byron',
        displayName: 'Ada B.',
        status: 'banned',
      });
    }));

  it('mirrors the Clerk admin role and clears it on demotion', () =>
    withRollback(async () => {
      const snapshot = { id: 'user_role', firstName: 'Ada', lastName: 'L', banned: false };
      await syncUserFromClerk({ ...snapshot, isAdmin: true });
      expect(await getUserById('user_role')).toMatchObject({ isAdmin: true });
      await syncUserFromClerk({ ...snapshot, isAdmin: false });
      expect(await getUserById('user_role')).toMatchObject({ isAdmin: false });
    }));

  it('syncAdminFlag updates only the admin flag', () =>
    withRollback(async () => {
      const user = await createUser({ status: 'banned' });
      await syncAdminFlag(user.id, true);
      expect(await getUserById(user.id)).toMatchObject({ isAdmin: true, status: 'banned' });
    }));

  it('does not overwrite the home school on update', () =>
    withRollback(async () => {
      const user = await createUser({ homeSchoolId: await seededId('ucla') });
      await syncUserFromClerk({
        id: user.id,
        firstName: 'Grace',
        lastName: 'Hopper',
        banned: false,
        isAdmin: false,
      });
      expect(await getUserById(user.id)).toMatchObject({
        displayName: 'Grace H.',
        homeSchoolId: user.homeSchoolId,
      });
    }));

  it('deletes idempotently', () =>
    withRollback(async () => {
      const user = await createUser();
      await deleteUserFromClerk(user.id);
      await deleteUserFromClerk(user.id);
      expect(await getUserById(user.id)).toBeNull();
    }));
});

describe('ensureUser', () => {
  it('creates a missing user and leaves an existing one untouched', () =>
    withRollback(async () => {
      const created = await ensureUser({
        id: 'user_lazy',
        firstName: 'Alan',
        lastName: 'Turing',
        isAdmin: false,
      });
      expect(created).toMatchObject({
        id: 'user_lazy',
        firstName: 'Alan',
        lastName: 'Turing',
        displayName: 'Alan T.',
        homeSchoolId: null,
        status: 'active',
        isAdmin: false,
      });
      const existing = await createUser({ displayName: 'Grace H.' });
      const again = await ensureUser({
        id: existing.id,
        firstName: 'Ignored',
        lastName: 'Name',
        isAdmin: true,
      });
      expect(again).toMatchObject({
        firstName: existing.firstName,
        displayName: 'Grace H.',
        isAdmin: false,
      });
    }));
});

describe('onboarding', () => {
  it('requires a home school', () =>
    withRollback(async () => {
      const user = await createUser({ schoolEmailExempt: true });
      expect(await getOnboardingState(actorFor(user.id))).toEqual({
        needsOnboarding: true,
        homeSchoolSlug: null,
        mode: 'picker',
      });
    }));

  it('completes onboarding and reports the home school slug', () =>
    withRollback(async () => {
      const user = await createUser({ schoolEmailExempt: true });
      const result = await completeOnboarding(actorFor(user.id), {
        homeSchoolId: await seededId('umich'),
      });
      expect(result).toEqual({ schoolSlug: 'umich' });
      expect(await getOnboardingState(actorFor(user.id))).toEqual({
        needsOnboarding: false,
        homeSchoolSlug: 'umich',
        mode: 'picker',
      });
    }));

  it('rejects anonymous actors', async () => {
    await expect(completeOnboarding(ANONYMOUS, {})).rejects.toBeInstanceOf(Forbidden);
  });

  it('returns field errors for invalid input', () =>
    withRollback(async () => {
      const user = await createUser({ schoolEmailExempt: true });
      const error = await completeOnboarding(actorFor(user.id), { homeSchoolId: 'x' }).catch(
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(ValidationError);
      expect((error as ValidationError).fieldErrors).toEqual({
        homeSchoolId: ['Choose your school'],
      });
    }));

  it('rejects inactive schools', () =>
    withRollback(async () => {
      const user = await createUser({ schoolEmailExempt: true });
      const closed = await createSchool({ isActive: false });
      const error = await completeOnboarding(actorFor(user.id), { homeSchoolId: closed.id }).catch(
        (e: unknown) => e,
      );
      expect((error as ValidationError).fieldErrors).toEqual({
        homeSchoolId: ['Choose your school'],
      });
    }));

  it('treats an inactive home school as having no home school slug', () =>
    withRollback(async () => {
      const closed = await createSchool({ isActive: false });
      const user = await createUser({ schoolEmailExempt: true, homeSchoolId: closed.id });
      expect(await getOnboardingState(actorFor(user.id))).toEqual({
        needsOnboarding: false,
        homeSchoolSlug: null,
        mode: 'picker',
      });
    }));
});

describe('deleteUserFromClerk photo cleanup', () => {
  it('removes their listing photo files after commit', () =>
    withRollback(async () => {
      const owner = await createUser();
      const school = await createSchool();
      const listing = await insertListing(owner.id, school.id);
      await insertPhoto(listing.id, 0, `${listing.id}/a`);
      await insertPhoto(listing.id, 1, `${listing.id}/b`);
      await deleteUserFromClerk(owner.id);
      expect(await getUserById(owner.id)).toBeNull();
      expect(deleteProcessedPhotos).toHaveBeenCalledTimes(1);
      const paths = vi.mocked(deleteProcessedPhotos).mock.calls[0][0];
      expect([...paths].sort()).toEqual([`${listing.id}/a`, `${listing.id}/b`]);
    }));
});

describe('school email onboarding', () => {
  const verified = (...emails: string[]) => vi.mocked(getVerifiedEmails).mockResolvedValue(emails);
  const claimsFor = async (userId: string) =>
    (await db().select().from(schoolEmailClaims).where(eq(schoolEmailClaims.userId, userId)))
      .length;
  const rowOf = async (id: string) => (await getUserById(id))!;

  it('assigns the school from a verified school email and records one claim', () =>
    withRollback(async () => {
      const user = await createUser();
      verified('me@gmail.com', ' Jane@WISC.edu');
      expect(await completeOnboarding(actorFor(user.id), {})).toEqual({ schoolSlug: 'uw-madison' });
      expect(await rowOf(user.id)).toMatchObject({
        schoolEmail: 'jane@wisc.edu',
        schoolEmailKey: 'jane@wisc.edu',
      });
      expect(await claimsFor(user.id)).toBe(1);
    }));

  it('is idempotent: a second call returns the slug with no new claim', () =>
    withRollback(async () => {
      const user = await createUser();
      verified('jane@wisc.edu');
      await completeOnboarding(actorFor(user.id), {});
      expect(await completeOnboarding(actorFor(user.id), {})).toEqual({ schoolSlug: 'uw-madison' });
      expect(await claimsFor(user.id)).toBe(1);
    }));

  it('refuses with no school email and writes nothing', () =>
    withRollback(async () => {
      const user = await createUser();
      verified('me@gmail.com');
      const error = await completeOnboarding(actorFor(user.id), {}).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(Forbidden);
      expect((error as Forbidden).message).toBe('This account needs a school email');
      expect((await rowOf(user.id)).homeSchoolId).toBeNull();
      expect(await claimsFor(user.id)).toBe(0);
    }));

  it('refuses a picker choice from a non-exempt user', () =>
    withRollback(async () => {
      const user = await createUser();
      verified('jane@wisc.edu');
      await expect(
        completeOnboarding(actorFor(user.id), { homeSchoolId: await seededId('umich') }),
      ).rejects.toBeInstanceOf(Forbidden);
      expect((await rowOf(user.id)).homeSchoolId).toBeNull();
    }));

  it('lets an admin use the picker', () =>
    withRollback(async () => {
      const user = await createUser();
      const result = await completeOnboarding(actorFor(user.id, true), {
        homeSchoolId: await seededId('umich'),
      });
      expect(result).toEqual({ schoolSlug: 'umich' });
    }));

  it('rejects a second account claiming the same address', () =>
    withRollback(async () => {
      const first = await createUser();
      const second = await createUser();
      verified('jane@wisc.edu');
      await completeOnboarding(actorFor(first.id), {});
      verified('jane+2@wisc.edu');
      const error = await completeOnboarding(actorFor(second.id), {}).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(Conflict);
      expect((error as Conflict).message).toBe('That school email is already on another account.');
      expect((await rowOf(second.id)).homeSchoolId).toBeNull();
    }));

  it('frees the address when the holder is deleted', () =>
    withRollback(async () => {
      const first = await createUser();
      const second = await createUser();
      verified('jane@wisc.edu');
      await completeOnboarding(actorFor(first.id), {});
      await db().delete(users).where(eq(users.id, first.id));
      expect(await completeOnboarding(actorFor(second.id), {})).toEqual({
        schoolSlug: 'uw-madison',
      });
      const claims = await db()
        .select()
        .from(schoolEmailClaims)
        .where(
          eq(schoolEmailClaims.keyHash, createHash('sha256').update('jane@wisc.edu').digest('hex')),
        );
      expect(claims).toHaveLength(2);
    }));

  it('re-matches a user whose home school is inactive', () =>
    withRollback(async () => {
      const closed = await createSchool({ isActive: false });
      const user = await createUser({ homeSchoolId: closed.id });
      verified('jane@wisc.edu');
      expect(await completeOnboarding(actorFor(user.id), {})).toEqual({ schoolSlug: 'uw-madison' });
      expect(await claimsFor(user.id)).toBe(1);
    }));

  it('turns a Clerk failure into a retryable conflict', () =>
    withRollback(async () => {
      const user = await createUser();
      vi.mocked(getVerifiedEmails).mockRejectedValue(new Error('clerk down'));
      const error = await completeOnboarding(actorFor(user.id), {}).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(Conflict);
      expect((error as Conflict).message).toBe('Something went wrong. Try again.');
    }));

  it('reports the school-email mode and the stored address', () =>
    withRollback(async () => {
      const user = await createUser();
      expect(await getOnboardingState(actorFor(user.id))).toMatchObject({ mode: 'school-email' });
      verified('jane@wisc.edu');
      await completeOnboarding(actorFor(user.id), {});
      expect(await getSchoolEmail(actorFor(user.id))).toBe('jane@wisc.edu');
    }));

  it('rate limits the school-email path', () =>
    withRollback(async () => {
      const user = await createUser();
      verified('jane@wisc.edu');
      for (let i = 0; i < RATE_LIMITS.onboarding.limit; i++) {
        await completeOnboarding(actorFor(user.id), {});
      }
      await expectRateLimited(completeOnboarding(actorFor(user.id), {}));
    }));
});

describe('completeOnboarding rate limit', () => {
  it('allows 10 submits an hour, then refuses', () =>
    withRollback(async () => {
      const user = await createUser({ schoolEmailExempt: true });
      const input = { homeSchoolId: await seededId('umich') };
      for (let i = 0; i < RATE_LIMITS.onboarding.limit; i++) {
        await completeOnboarding(actorFor(user.id), input);
      }
      await expectRateLimited(completeOnboarding(actorFor(user.id), input));
    }));
});
