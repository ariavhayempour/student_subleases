import { eq } from 'drizzle-orm';
import { db, type DbExecutor } from '@/server/db/client';
import { users } from '@/server/db/schema';
import type { UserActor } from './actor';
import { Forbidden } from './errors';

export type SchoolLock = 'inside' | 'other-school' | 'no-school';

// Server actions skip the onboarding redirect, so a missing home school must lock here too.
export async function schoolLockFor(
  user: UserActor,
  schoolId: string,
  executor: DbExecutor = db(),
): Promise<SchoolLock> {
  if (user.isAdmin) return 'inside';
  const [me] = await executor
    .select({ homeSchoolId: users.homeSchoolId })
    .from(users)
    .where(eq(users.id, user.userId));
  const home = me?.homeSchoolId;
  if (home == null) return 'no-school';
  return home === schoolId ? 'inside' : 'other-school';
}

export async function isOutsideHomeSchool(
  user: UserActor,
  schoolId: string,
  executor: DbExecutor = db(),
): Promise<boolean> {
  return (await schoolLockFor(user, schoolId, executor)) !== 'inside';
}

export const noHomeSchool = (): Forbidden => new Forbidden('Finish setting up your account first');

// Writes not tied to one school (reporting a user or message) still need a finished onboarding.
export async function assertHasHomeSchool(user: UserActor): Promise<void> {
  if (user.isAdmin) return;
  const [me] = await db()
    .select({ homeSchoolId: users.homeSchoolId })
    .from(users)
    .where(eq(users.id, user.userId));
  if (me?.homeSchoolId == null) throw noHomeSchool();
}

// Students may view another school's listing but not message, save, or report it.
export async function assertInHomeSchool(user: UserActor, schoolId: string): Promise<void> {
  const lock = await schoolLockFor(user, schoolId);
  if (lock === 'no-school') throw noHomeSchool();
  if (lock === 'other-school') throw new Forbidden('This listing is at another school');
}
