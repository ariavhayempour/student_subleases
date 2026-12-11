import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { db } from '@/server/db/client';
import { schoolEmailClaims, schoolEmailDomains, schools, users } from '@/server/db/schema';
import { catchDbError, withRollback } from '../helpers/db';
import { createSchool, createUser } from '../helpers/fixtures';

describe('school email schema', () => {
  it('gives every active school at least one email domain', () =>
    withRollback(async () => {
      const rows = await db().execute<{ slug: string }>(sql`
        select s.slug from schools s
        where s.is_active
          and not exists (select 1 from school_email_domains d where d.school_id = s.id)`);
      expect(rows.map((row) => row.slug)).toEqual([]);
    }));

  it('defaults new users to not exempt', () =>
    withRollback(async () => {
      const user = await createUser();
      expect(user.schoolEmailExempt).toBe(false);
      expect(user.schoolEmailKey).toBeNull();
    }));

  it('rejects a second user with the same school email key', () =>
    withRollback(async () => {
      await createUser({ schoolEmailKey: 'abc@wisc.edu' });
      const message = await catchDbError(() => createUser({ schoolEmailKey: 'abc@wisc.edu' }));
      expect(message).toMatch(/users_school_email_key_unique|unique/i);
    }));

  it('nulls the claim user when the user is deleted', () =>
    withRollback(async () => {
      const user = await createUser();
      const [claim] = await db()
        .insert(schoolEmailClaims)
        .values({ keyHash: 'hash', userId: user.id })
        .returning();
      await db().delete(users).where(eq(users.id, user.id));
      const [after] = await db()
        .select()
        .from(schoolEmailClaims)
        .where(eq(schoolEmailClaims.id, claim.id));
      expect(after.userId).toBeNull();
    }));

  it('deletes the email domains of a deleted school', () =>
    withRollback(async () => {
      const school = await createSchool();
      await db()
        .insert(schoolEmailDomains)
        .values({ domain: 'test-cascade.edu', schoolId: school.id });
      await db().delete(schools).where(eq(schools.id, school.id));
      const left = await db()
        .select()
        .from(schoolEmailDomains)
        .where(eq(schoolEmailDomains.domain, 'test-cascade.edu'));
      expect(left).toEqual([]);
    }));
});
