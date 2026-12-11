import { sql } from 'drizzle-orm';
import { boolean, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, updatedAt } from './columns';
import { userStatus } from './enums';
import { schools } from './schools';

export const users = pgTable(
  'users',
  {
    id: text('id').primaryKey(),
    firstName: text('first_name'),
    lastName: text('last_name'),
    // Derived from the names on every Clerk sync; see lib/display-name.ts.
    displayName: text('display_name').notNull(),
    homeSchoolId: uuid('home_school_id').references(() => schools.id),
    status: userStatus('status').notNull().default('active'),
    // Mirrors Clerk publicMetadata.role so search can pin admin listings; Clerk stays the authority.
    isAdmin: boolean('is_admin').notNull().default(false),
    messagingRestrictedAt: timestamp('messaging_restricted_at', { withTimezone: true }),
    messagingReviewedAt: timestamp('messaging_reviewed_at', { withTimezone: true }),
    // Existing accounts are exempt; new ones must verify a school email.
    schoolEmailExempt: boolean('school_email_exempt').notNull().default(false),
    schoolEmail: text('school_email'),
    // Normalized school email (lowercase, no plus tag); unique so one inbox backs one account.
    schoolEmailKey: text('school_email_key'),
    updatedAt: updatedAt(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('users_school_email_key_unique')
      .on(t.schoolEmailKey)
      .where(sql`${t.schoolEmailKey} is not null`),
  ],
).enableRLS();
