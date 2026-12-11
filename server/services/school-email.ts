import { createHash } from 'node:crypto';
import { and, count, eq, ne, sql } from 'drizzle-orm';
import { matchSchoolDomain, schoolEmailKey } from '@/lib/school-email';
import { SCHOOL_EMAIL_FLAG_AT } from '@/lib/moderation-options';
import { getVerifiedEmails } from '@/server/clerk/users';
import { db, type DbExecutor } from '@/server/db/client';
import { reports, schoolEmailClaims, schoolEmailDomains, schools, users } from '@/server/db/schema';

export type SchoolEmailMatch = {
  email: string;
  key: string;
  schoolId: string;
  schoolSlug: string;
  schoolShortName: string;
};

// The first email, in order, whose domain belongs to an active school wins.
export async function matchVerifiedSchoolEmail(
  emails: string[],
  executor: DbExecutor = db(),
): Promise<SchoolEmailMatch | null> {
  if (emails.length === 0) return null;
  const rows = await executor
    .select({
      domain: schoolEmailDomains.domain,
      schoolId: schools.id,
      slug: schools.slug,
      name: schools.name,
      shortName: schools.shortName,
    })
    .from(schoolEmailDomains)
    .innerJoin(schools, eq(schools.id, schoolEmailDomains.schoolId))
    .where(eq(schools.isActive, true));
  const domains = rows.map((row) => row.domain);

  for (const raw of emails) {
    const email = raw.trim().toLowerCase();
    const domain = matchSchoolDomain(email, domains);
    if (!domain) continue;
    const school = rows.find((row) => row.domain === domain);
    if (!school) continue;
    return {
      email,
      key: schoolEmailKey(email),
      schoolId: school.schoolId,
      schoolSlug: school.slug,
      schoolShortName: school.shortName ?? school.name,
    };
  }
  return null;
}

export async function findVerifiedSchoolEmail(userId: string): Promise<SchoolEmailMatch | null> {
  return matchVerifiedSchoolEmail(await getVerifiedEmails(userId));
}

// Read-only mirror of the unique index that would refuse this key at onboarding.
export async function isSchoolEmailKeyTaken(key: string, userId: string): Promise<boolean> {
  const [row] = await db()
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.schoolEmailKey, key), ne(users.id, userId)))
    .limit(1);
  return row != null;
}

// Logs a claim of a school email and files one open system report once it hits the threshold.
export async function recordSchoolEmailClaim(
  tx: DbExecutor,
  userId: string,
  key: string,
): Promise<{ flagged: boolean }> {
  const keyHash = createHash('sha256').update(key).digest('hex');
  // The unique index treats null reporters as distinct, so this lock is the only dedupe.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('school-email:' || ${keyHash}))`);

  const [claim] = await tx
    .insert(schoolEmailClaims)
    .values({ keyHash, userId })
    .returning({ id: schoolEmailClaims.id });
  const [{ total }] = await tx
    .select({ total: count() })
    .from(schoolEmailClaims)
    .where(eq(schoolEmailClaims.keyHash, keyHash));
  if (total < SCHOOL_EMAIL_FLAG_AT) return { flagged: false };

  const [open] = await tx
    .select({ id: reports.id })
    .from(schoolEmailClaims)
    .innerJoin(reports, eq(reports.id, schoolEmailClaims.reportId))
    .where(and(eq(schoolEmailClaims.keyHash, keyHash), eq(reports.status, 'open')))
    .limit(1);
  if (open) return { flagged: false };

  const [report] = await tx
    .insert(reports)
    .values({
      reporterId: null,
      source: 'system',
      targetType: 'user',
      targetId: userId,
      reason: 'repeat_school_email',
      details: `This school email has been used on ${total} accounts.`,
    })
    .returning({ id: reports.id });
  await tx
    .update(schoolEmailClaims)
    .set({ reportId: report.id })
    .where(eq(schoolEmailClaims.id, claim.id));
  return { flagged: true };
}
