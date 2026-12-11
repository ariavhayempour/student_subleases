import * as Sentry from '@sentry/nextjs';
import { and, eq, exists, isNull, not, or } from 'drizzle-orm';
import { db, type DbExecutor } from '@/server/db/client';
import { listingPhotos, listings, schools, users } from '@/server/db/schema';
import { formatDisplayName } from '@/lib/display-name';
import { onboardingSchema, schoolEmailOnboardingSchema } from '@/lib/validation/onboarding';
import { requireUser, type Actor, type UserActor } from './actor';
import { bestEffort } from './best-effort';
import { Conflict, Forbidden, parseInput, ValidationError } from './errors';
import { hasPgCode } from './pg-errors';
import { findVerifiedSchoolEmail, recordSchoolEmailClaim } from './school-email';
import { consume, RATE_LIMITS } from './rate-limit';
import { deleteProcessedPhotos } from './photos';

export type UserRow = typeof users.$inferSelect;
export type ClerkUserNames = { firstName: string | null; lastName: string | null };
export type ClerkUserSnapshot = ClerkUserNames & { id: string; banned: boolean; isAdmin: boolean };

const nameColumns = ({ firstName, lastName }: ClerkUserNames) => ({
  firstName: firstName?.trim() || null,
  lastName: lastName?.trim() || null,
  displayName: formatDisplayName(firstName, lastName),
});

export async function syncUserFromClerk(
  snapshot: ClerkUserSnapshot,
  executor: DbExecutor = db(),
): Promise<void> {
  const values = {
    ...nameColumns(snapshot),
    status: snapshot.banned ? 'banned' : 'active',
    isAdmin: snapshot.isAdmin,
  } as const;
  await executor
    .insert(users)
    .values({ id: snapshot.id, ...values })
    .onConflictDoUpdate({ target: users.id, set: { ...values, updatedAt: new Date() } });
}

export async function deleteUserFromClerk(userId: string): Promise<void> {
  const paths = await db().transaction(async (tx) => {
    const photos = await tx
      .select({ storagePath: listingPhotos.storagePath })
      .from(listingPhotos)
      .innerJoin(listings, eq(listings.id, listingPhotos.listingId))
      .where(eq(listings.ownerId, userId));
    await tx.delete(users).where(eq(users.id, userId));
    return photos.map((photo) => photo.storagePath);
  });
  await bestEffort(() => deleteProcessedPhotos(paths));
}

export async function getUserById(userId: string): Promise<UserRow | null> {
  const [row] = await db().select().from(users).where(eq(users.id, userId));
  return row ?? null;
}

// Covers webhook delay and local development, where the Clerk webhook may never arrive.
export async function ensureUser(
  snapshot: ClerkUserNames & { id: string; isAdmin: boolean },
): Promise<UserRow> {
  await db()
    .insert(users)
    .values({ id: snapshot.id, ...nameColumns(snapshot), isAdmin: snapshot.isAdmin })
    .onConflictDoNothing();
  const row = await getUserById(snapshot.id);
  if (!row) throw new Error(`Could not create user ${snapshot.id}`);
  return row;
}

// The session claim is fresher than a missed webhook, so the request path corrects the mirror.
export async function syncAdminFlag(userId: string, isAdmin: boolean): Promise<void> {
  await db().update(users).set({ isAdmin, updatedAt: new Date() }).where(eq(users.id, userId));
}

export type OnboardingMode = 'picker' | 'school-email';

export async function getOnboardingState(
  actor: UserActor,
): Promise<{ needsOnboarding: boolean; homeSchoolSlug: string | null; mode: OnboardingMode }> {
  const [row] = await db()
    .select({
      homeSchoolId: users.homeSchoolId,
      schoolSlug: schools.slug,
      schoolActive: schools.isActive,
      exempt: users.schoolEmailExempt,
    })
    .from(users)
    .leftJoin(schools, eq(schools.id, users.homeSchoolId))
    .where(eq(users.id, actor.userId));
  return {
    needsOnboarding: !row?.homeSchoolId,
    homeSchoolSlug: row?.schoolActive ? (row.schoolSlug ?? null) : null,
    mode: row?.exempt || actor.isAdmin ? 'picker' : 'school-email',
  };
}

export async function getSchoolEmail(actor: UserActor): Promise<string | null> {
  const [row] = await db()
    .select({ schoolEmail: users.schoolEmail })
    .from(users)
    .where(eq(users.id, actor.userId));
  return row?.schoolEmail ?? null;
}

export async function completeOnboarding(
  actor: Actor,
  input: unknown,
): Promise<{ schoolSlug: string }> {
  const user = requireUser(actor);
  const [account] = await db()
    .select({ exempt: users.schoolEmailExempt })
    .from(users)
    .where(eq(users.id, user.userId));
  if (account?.exempt || user.isAdmin) return completeWithPicker(user, input);
  return completeWithSchoolEmail(user, input);
}

async function completeWithPicker(
  user: UserActor,
  input: unknown,
): Promise<{ schoolSlug: string }> {
  const data = parseInput(onboardingSchema, input);
  await consume(RATE_LIMITS.onboarding, user.userId);
  const [school] = await db()
    .select({ id: schools.id, slug: schools.slug })
    .from(schools)
    .where(and(eq(schools.id, data.homeSchoolId), eq(schools.isActive, true)));
  if (!school) throw new ValidationError({ homeSchoolId: ['Choose your school'] });
  await db()
    .update(users)
    .set({ homeSchoolId: school.id, updatedAt: new Date() })
    .where(eq(users.id, user.userId));
  return { schoolSlug: school.slug };
}

async function activeHomeSlug(userId: string): Promise<string | null> {
  const [row] = await db()
    .select({ slug: schools.slug })
    .from(users)
    .innerJoin(schools, eq(schools.id, users.homeSchoolId))
    .where(and(eq(users.id, userId), eq(schools.isActive, true)));
  return row?.slug ?? null;
}

async function completeWithSchoolEmail(
  user: UserActor,
  input: unknown,
): Promise<{ schoolSlug: string }> {
  if (input && typeof input === 'object' && 'homeSchoolId' in input) throw new Forbidden();
  parseInput(schoolEmailOnboardingSchema, input);
  await consume(RATE_LIMITS.onboarding, user.userId);

  const existing = await activeHomeSlug(user.userId);
  if (existing) return { schoolSlug: existing };

  let match;
  try {
    match = await findVerifiedSchoolEmail(user.userId);
  } catch (error) {
    Sentry.captureException(error);
    throw new Conflict('Something went wrong. Try again.');
  }
  if (!match) throw new Forbidden('This account needs a school email');

  try {
    await db().transaction(async (tx) => {
      const updated = await tx
        .update(users)
        .set({
          homeSchoolId: match.schoolId,
          schoolEmail: match.email,
          schoolEmailKey: match.key,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(users.id, user.userId),
            or(
              isNull(users.homeSchoolId),
              exists(
                tx
                  .select({ id: schools.id })
                  .from(schools)
                  .where(and(eq(schools.id, users.homeSchoolId), not(schools.isActive))),
              ),
            ),
          ),
        )
        .returning({ id: users.id });
      if (updated.length > 0) await recordSchoolEmailClaim(tx, user.userId, match.key);
    });
  } catch (error) {
    if (hasPgCode(error, '23505')) {
      throw new Conflict('That school email is already on another account.');
    }
    throw error;
  }
  return { schoolSlug: (await activeHomeSlug(user.userId)) ?? match.schoolSlug };
}
