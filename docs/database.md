# Database

## Access rules

- Only `server/services/*` import `server/db`. The browser never talks to Postgres.
- Services call `db()`, never a module-level client. `db()` returns the transaction bound by
  `withDbScope()` (tests bind a rolled-back transaction per test) or the root client.
- Nested `db().transaction(...)` calls become savepoints, so services can compose.
- Runtime uses `DATABASE_URL` (Supabase transaction pooler; `prepare: false`). Migrations use
  `DATABASE_DIRECT_URL`. Locally both are `postgresql://postgres:postgres@127.0.0.1:54322/postgres`.
- Each server instance opens at most 5 connections (`DB_POOL_MAX` in `server/db/client.ts`;
  postgres.js defaults to 10). A page render runs up to about four queries at once (search results
  and map pins, plus the user lookups), so one request never waits on itself, while Fluid instances
  serving many requests hold fewer pooler connections. Extra queries queue briefly. Transactions
  pass their own `tx` to every helper, so a small pool cannot deadlock on advisory locks.

## Row-level security

Every table in `public` has RLS enabled and **no policies**, so Supabase's auto-generated API and
the `anon`/`authenticated` roles can read nothing. The server connects as `postgres`, which
bypasses RLS. `tests/db/harness.test.ts` enforces both facts for every table. New tables must call
`.enableRLS()` (the installed drizzle-orm has no `pgTable.withRLS` helper).

### Realtime policy

`realtime.messages` (Supabase's table behind Realtime) has exactly one policy, "users join their
own channel": `for select to authenticated using (realtime.topic() = 'user:' || (select
auth.jwt() ->> 'sub'))`. It was added by the custom migration
`0006_realtime-user-channel-policy.sql`.
`tests/db/realtime-policy.test.ts` pins it (exactly one policy on `realtime.messages`, command
`SELECT`, role `authenticated`, and a `USING` expression containing the `'user:'` literal and
`sub`), so a second policy fails the test. See `messaging.md`.

## PostGIS

PostGIS lives in the `extensions` schema (Supabase convention; on the default search_path).
`geographyPoint` maps `geography(Point, 4326)` to `{ lng, lat }`: writes go through
`ST_MakePoint`, reads parse the hex EWKB Postgres returns (`server/db/geography.ts`).

## Migrations

- Edit `server/db/schema/*`, then `pnpm db:generate --name <change>`. Review the SQL.
- Extensions, seed data, and anything drizzle-kit cannot express: `pnpm db:custom <name>` and
  write the SQL by hand.
- Apply locally with `pnpm db:migrate` (tests also apply migrations in Vitest global setup).
- Never edit a migration that has been applied anywhere (staging applies PR migrations).
- Migrations must work with the previous deploy's code: expand first (add nullable columns,
  new tables), contract in a later PR.
- drizzle-kit quotes custom column types (e.g. emits `"geography(Point, 4326)"` as a quoted
  identifier) in generated SQL; hand-fix the migration file to remove the quotes before applying.
- Deploys: `.github/workflows/migrate.yml` applies migrations to staging when a PR touches
  `server/db/migrations/**`, and to production when a merge to `main` touches them (or manually
  via `workflow_dispatch` with `target: production`). Vercel deploys independently,
  so new code can briefly run against the old schema (and vice versa); expand-then-contract keeps
  that safe. See `environment.md`.

## Moderation tables and indexes

`reports` and `admin_audit_log` (RLS enabled, no policies) back `moderation.md` and `admin.md`.
Migration `0007_moderation-indexes.sql` added two indexes:
`admin_audit_log_target` (`target_type`, `target_id`, `created_at`) for per-target history, and
`reports_reporter` (`reporter_id`, `created_at`) for the 24-hour report rate limit. Reports have a
partial unique index `reports_open_unique` (reporter, target type, target id, where open) for
duplicates. Report and audit `target_id` is text, so joins to uuid ids compare as text. Their user
references are `ON DELETE SET NULL`, so deleting an account keeps the rows.

The auto-moderation migration `0019_free_proemial_gods.sql` is expand-only: enum `report_source`
(`user`, `system`) and `reports.source` (not null, default `user`; system rows are link auto-flags
with a null `reporter_id`), two new `admin_action` values (`auto_restricted_user`,
`lifted_restriction`), and nullable `users.messaging_restricted_at` and `users.messaging_reviewed_at`
(the restriction time and the auto-restrict count start). See `moderation.md`.

Migration `0020` adds the `viewed_messages` audit action and `messages_created` (`created_at`, `id`)
on `messages`, for the admin messages feed's site-wide newest-first scan (see `admin.md`).

## School email

Migrations `0021` (generated) and `0022_school-email-domains.sql` (custom) are additive:

- `school_email_domains` (`domain` pk, `school_id` fk on delete cascade, `created_at`; RLS, no
  policies) maps a lowercase email domain to its school; deleting a school deletes its domains. Every
  active school needs at least one row (checked by `tests/db/school-email-schema.test.ts`).
- `users.school_email_exempt` (not null, default false), `users.school_email`, and
  `users.school_email_key`, with partial unique index `users_school_email_key_unique` where the key is
  not null. `0022` sets `school_email_exempt = true` for every account that existed before sign-up
  required a school email.
- `school_email_claims` (`id`, `key_hash`, `user_id` and `report_id` both `ON DELETE SET NULL`,
  `created_at`; index `school_email_claims_key_hash`) logs each claim of a school email key, so reuse
  across accounts survives deletion of the account.
- `report_reason` gains `repeat_school_email`. It is system-only: filed with `source = 'system'` and a
  null reporter, never offered to students (`REPORT_REASONS`), and shown to admins through
  `ADMIN_REPORT_REASONS`.

Domain sources: `wisc.edu` (UW-Madison), `umich.edu` (Michigan), `ucla.edu` and `g.ucla.edu` (UCLA),
`sdsu.edu` (San Diego State), `illinois.edu` (UIUC). Confirmed against university IT documentation:

- SDSU: <https://registrar.sdsu.edu/students/additional_resources_students/email-policy> (the
  official SDSU email is the Google Workspace account).
- Illinois: <https://answers.uillinois.edu/90853> (use `netid@illinois.edu`). Legacy `uiuc.edu`
  addresses are retired and not seeded.

Exemption: `school_email_exempt` covers accounts that existed before the code went live. `0022`
backfills the rows present at migration time; the launch checklist re-runs the same `UPDATE` after
the production deploy for rows created in the deploy window (migration and Vercel deploy run at the
same time on merge).

Key rules (`lib/school-email.ts`): `schoolEmailKey` lowercases the address, drops any `+tag` from the
local part, and maps an aliased domain to its target through `SCHOOL_EMAIL_DOMAIN_ALIASES`
(`g.ucla.edu` to `ucla.edu`), so one mailbox has one key. Aliases match the exact domain only;
subdomains stay distinct. A new alias is a code edit, not data. The claim log stores only
`sha256(key)`; the address is never kept after deletion.

## Listing photo positions

`listing_photos` has a unique index `listing_photos_listing_position` (`listing_id`, `position`),
added by `0008_listing-photo-position-unique.sql` (it replaces the non-unique
`listing_photos_listing`). Listing saves delete all photo rows before re-inserting, so no reorder
collides. Before applying to staging or production, check for duplicates; the migration fails if
any exist:

```sql
select listing_id, position, count(*) from listing_photos group by 1,2 having count(*) > 1;
```

## Conventions

UUID primary keys, except `users.id` (Clerk user ID) and the composite keys of `favorites`,
`blocks`, and `rate_limit_counters`; `created_at timestamptz not null default now()` on every table
except `rate_limit_counters`; money in integer cents; availability as `date`; locations as geography points.

## Seed data

Launch schools are inserted by a custom migration (`*_seed-schools.sql`, `ON CONFLICT DO NOTHING`),
so every environment gets them. Adding a school = a new custom migration with one `INSERT`, including
its branding columns (`short_name`, `city`, `campus_name`, `theme`; see `design-system.md`). School
slugs share the top-level URL space and must not appear in `lib/reserved-slugs.ts`
(`tests/services/schools.test.ts` checks every stored slug). `sort_order` (migration
`0014_school-sort-order.sql`, `smallint`, default 100) orders every school list, lowest first and
ties by name; UW–Madison is 0. A new school's `INSERT` may set it. The same migration must also insert
the school's email domains into `school_email_domains` (see "School email"), or no one can sign up
for it.

### School cache

Every page reads the school list (the root layout picks the theme from it), so the public pages
read schools through `app/_lib/cached-schools.ts` instead of querying per request:

- `cachedActiveSchools()` and `cachedActiveSchoolBySlug(slug)` wrap the services in Next's
  `unstable_cache` (Vercel's shared data cache) for 10 minutes, plus React `cache()` so one render
  reads each value once. Callers: the root layout's theme context, `/`, `/schools`, `/{school}`,
  listing pages, `/onboarding`, and `sitemap.xml`.
- The cache key includes `VERCEL_DEPLOYMENT_ID` (a Vercel system variable; `local` elsewhere) and
  the wrapped function's source, so a deploy never reads entries written by older code.
- Production migrations run from GitHub Actions alongside the deploy, so a new or edited school
  can take up to 10 minutes (one cache lifetime) to appear after its migration lands.
- An unknown slug throws `NotFound` and is not cached, so probes for random paths never fill the
  cache. The cache stores JSON, so `cachedActiveSchoolBySlug` turns `createdAt` back into a `Date`.
- Admin pages and the share-image route still call the services directly: admin traffic is low and
  wants fresh data, and share images are already cached a day by the CDN.
- `unstable_cache` only works inside a Next request, so `tests/setup.ts` replaces it with a
  pass-through for Vitest.

## Users

`users` mirrors Clerk by user ID. Accounts are email + password with first and last name; there
are no usernames, and email lives only in Clerk. `first_name`/`last_name` are nullable (Clerk
allows users without names, e.g. created from the dashboard). `display_name` is never edited
directly: `syncUserFromClerk` and `ensureUser` derive it with `formatDisplayName`
(`lib/display-name.ts`) as "First L." so the full last name is never shown to other users.
`is_admin` (migration `0015_admin-flag.sql`) mirrors Clerk's `publicMetadata.role = "admin"` so
search can pin admin listings; it is never used for authorization (see `auth.md`).

## Rate-limit counters

`rate_limit_counters` (`key`, `window_start`, `count`; primary key `(key, window_start)`; RLS
enabled, no policies) holds the fixed-window counters behind `server/services/rate-limit.ts`.
Keys are `<rule name>:<user id>` or `<rule name>:ip:<address>` (IPv6 by its /64 prefix; `unknown`
when there is no IP). Migration
`0012_rate-limit-counters.sql`. The daily cleanup cron deletes rows older than 24 hours. See
`rate-limits.md`.
