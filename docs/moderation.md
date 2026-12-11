# Moderation

Code: `server/services/reports.ts` (create, auto-hide, auto-restrict), `link-flags.ts` (link
auto-flag), `lib/link-detection.ts` (link finder), `moderation.ts` (blocks), `account.ts`
(deletion), `server/clerk/users.ts` (Clerk Backend API wrapper), `audit.ts`, `locks.ts`,
`best-effort.ts`. UI: `app/_components/report-button.tsx` and `report-dialog.tsx`,
`app/_lib/report-action.ts`, `app/settings/`. Constants (limits, labels, copy) live in
`lib/moderation-options.ts`; schemas in `lib/validation/moderation.ts`. The admin side is in
`admin.md`.

## Reports

- **Who can report what** (`createReport`, signed-in users with a home school, or admins; anyone who
  hasn't finished onboarding gets `Forbidden` "Finish setting up your account first" from
  `assertHasHomeSchool`, so throwaway accounts can't count toward auto-restrict):
  - A **user** that exists and is not the reporter.
  - A **listing** that is public (`isPublicListing`) with no block between reporter and owner
    (`noBlockWith`), or one the reporter has a conversation on as renter. Not the reporter's own. For
    non-admins, it must be at the reporter's home school, else `Forbidden` "This listing is at
    another school" (`assertInHomeSchool`).
  - A **message** in a conversation the reporter is part of, sent by the other person.
  - Anything the reporter may not see gives `NotFound`, so ids cannot be probed. The self cases
    give a `ValidationError` on `targetId`: "You can't report yourself", "You can't report your
    own listing", "You can't report your own message".
- **Reasons** (`REPORT_REASONS`): Scam or fraud, Spam, Inappropriate content, Harassment,
  Something else. Optional details, up to 1,000 characters ("Keep details under 1,000
  characters"). A missing reason gives "Choose a reason".
- **Rate limit:** 20 reports per reporter per rolling 24 hours (`MAX_REPORTS_PER_DAY`), counted in
  the database. The check and the insert run in one transaction after a per-reporter advisory lock
  (`pg_advisory_xact_lock(hashtext('reports:' || userId))`), so concurrent reports cannot both
  pass. Over the limit: `RateLimited`, "You can send up to 20 reports a day. Try again tomorrow."
- **Block and unblock** share one limit of 10 per user per hour, including unblocks from
  Settings (fixed window; see `rate-limits.md`).
- **Duplicates:** a partial unique index (`reports_open_unique`: reporter, target type, target id,
  where `status = 'open'`) allows one open report per reporter per target. The insert uses
  `ON CONFLICT DO NOTHING`; a conflict gives `Conflict`, "You've already reported this. We'll
  review it soon." Once an admin resolves the report, the same person may report the target again.
- **Confirmation copy:** "Thanks. We'll review your report." (`REPORT_SENT`).
- **Where the buttons are** (all signed-in only; they open `ReportDialog`):
  - **Report listing** on the listing page, for visitors only: not the owner, not admins, not students from another school
    (`crossSchool`).
  - **Report user** in the thread's "Conversation options" menu (`⋯`).
  - **Report message** next to each message from the other person in a thread (messages whose
    sender is gone get no button).
- `reportAction` revalidates the `/admin` layout so the nav badge and queue counts update.

## Auto-hide

- A listing that is `approved` and has reports from **3 distinct reporters** (`AUTO_HIDE_REPORTERS`)
  since its last review (`reviewed_at`, or `created_at` if never reviewed) becomes `hidden`. The
  same transaction writes an `auto_hid_listing` audit row with no admin.
- The count is made under a row lock on the listing, so concurrent reports cross the threshold
  exactly once. The locked read also returns the count start,
  `coalesce(reviewed_at, created_at)`, as text (a JS `Date` would drop its microseconds), and the
  count query takes it as a `timestamptz` parameter instead of joining `listings` again.
- Only reports with a non-null reporter count; a deleted reporter's report stops counting. Reports
  on listings that are not `approved` only queue.
- **Counter reset:** every Approve, Reject, Hide, and Unhide sets `reviewed_at`, so reports filed
  before that no longer count. A confirmed or reversed auto-hide therefore starts from zero.
- **"Auto-hidden" flag:** a `hidden` listing is flagged "Auto-hidden" (on the admin Hidden tab and
  listing page) while an `auto_hid_listing` audit row for it is newer than `reviewed_at`. The
  review button reads "Keep hidden" while the flag is set. Clicking it hides the already-hidden
  listing, which writes `hid_listing`, sets `reviewed_at`, and clears the flag: that is how an
  admin confirms an auto-hide. Unhide restores `approved`.

## Auto-restrict

- A user who has reports from **3 distinct reporters** (`AUTO_RESTRICT_REPORTERS`) since their last
  messaging review (`messaging_reviewed_at`, or `created_at` if never reviewed) gets
  `users.messaging_restricted_at = now()`. `createReport` runs the check (`restrictIfReported`) in
  the same transaction as the report insert, so the restriction lands with the third report and
  returns `autoRestricted: true`. The same transaction writes an `auto_restricted_user` audit row
  with no admin ("System").
- **What counts:** reports whose target is the user, or any message they sent, from non-null
  reporters, with `source = 'user'`, filed after the count start. Reports on their listings do not
  count (those feed auto-hide).
- **What it does:** the restricted user cannot send or start conversations (composer state
  `restricted`, "Your messaging is paused while we review reports on your account."; see
  `messaging.md`). Everything else works, and they still receive messages.
- **Lock:** the count runs under the subject's `users` row locked `for no key update`, so
  concurrent reports cross the threshold exactly once. Not `for update`: the report insert holds a
  key-share lock on the reporter's row, so two people reporting each other would deadlock. Like
  auto-hide, the count start is read as text to keep microseconds.
- **Never applies to** admins, or to a user who is already restricted.
- **Lifting:** an admin's **Lift restriction** (see `admin.md`) clears `messaging_restricted_at`,
  sets `messaging_reviewed_at = now()`, and writes `lifted_restriction`. Reports filed before then no
  longer count, so a lifted user needs 3 new reporters to be restricted again.
- A ban is separate: banning does not touch the restriction, and unbanning does not lift it.

## Link auto-flag

- A **cold message** that contains a website link files a system report so an admin can review it.
  The message is still delivered; the flag never blocks or holds a send. Cold means no message in
  the conversation from anyone other than the sender (`is distinct from`, so a deleted former
  participant's message counts as a reply).
- **The report:** `source = 'system'`, no reporter, target the message, reason `spam`, details
  `Contains a link: <links>` (cut to 1,000 characters). The queue shows the reporter as "Auto-flag"
  and the report page reads "Flagged automatically: a cold message with a link".
- **Link finder** (`findLinks`, `lib/link-detection.ts`): scheme URLs (`http://`, `https://`),
  `www.` hosts, and bare domains whose TLD is on an allowlist (`LINK_TLDS`, which includes
  shorteners and link-in-bio hosts such as `ee`, `gl`, `gle`, `ai`, `ca`, `ru`, `cc`, and `tv`;
  "St.Paul" and "a.m." are not domains). Emails and phone numbers never match, and neither does
  a host right after `%`, so percent-encoded URLs (a sign-in `redirect_url`) are left alone. The
  site's own host and its subdomains are ignored (the host from `siteUrl()`; a backslash ends the
  host as browsers read it, so `https://evil.com\@own.com` is judged by `evil.com`). A bare domain
  whose TLD is Title-case and also an English word (`WORD_TLDS`, such as `me`, `to`, `us`) is
  treated as a sentence with a missing space ("May.To") and ignored, unless the match has a `/`
  path ("cheap.Shop/deal" is flagged); non-word TLDs match in any case ("CheapStays.Com" is
  flagged). When a match's host is the site's own (scheme, `www.`, or bare), the rest of that
  match is rescanned, so `own.com/,cheapstays.com` still flags `cheapstays.com`.
- **When it runs:** after the send commits, inside `bestEffort` (so a failure goes to Sentry and
  never fails the send), from both `sendMessage` and `startConversation`.
- **One open flag per sender:** `flagColdLinkMessage` takes a per-sender advisory lock
  (`hashtext('link-flags:' || senderId)`), and skips if the sender already has an open system
  report on any of their messages. The lock is the only dedupe, because `reports_open_unique`
  treats null reporters as distinct. Resolving the flag lets the next cold link be flagged.
- A system report never counts toward auto-restrict or auto-hide. The repeat school email flag is
  the other kind (below).

## Repeat school email flag

- A school email backs one account, but a student can sign up, delete the account, and sign up again.
  Each claim of a school email key is logged in `school_email_claims` (SHA-256 hex of
  `schoolEmailKey`, so `jane+1@` and `jane@` count together, and an aliased domain such as
  `g.ucla.edu` counts with its target). Rows outlive account deletion; the address is never kept.
- **Rules** (`recordSchoolEmailClaim`, inside the transaction that sets the school email): take a
  per-hash advisory lock, insert the claim, count claims for the hash. At `SCHOOL_EMAIL_FLAG_AT = 3`
  (`lib/moderation-options.ts`) or more, and with no claim for the hash linked to an open report, file
  one report and link it on the new claim. So the 3rd use flags, the 4th does not while that flag is
  open, and the next use after it is resolved flags again. The lock makes concurrent claims flag
  once, because `reports_open_unique` treats null reporters as distinct.
- **The report:** `source = 'system'`, no reporter, target the new user, reason `repeat_school_email`
  ("Repeat school email"), details "This school email has been used on N accounts." It never contains
  the address. Resolve, audit, and Ban work as for any report.
- **Admin only:** the reason is in `ADMIN_REPORT_REASONS`, not `REPORT_REASONS` (the student picker),
  and `createReport` refuses it. `systemReportSummary(reason)` gives the report page's sentence per
  reason: "Flagged automatically: this school email has been used on several accounts", or "Flagged
  automatically: a cold message with a link".
- **Outside the limits:** like the link flag, a system report never counts toward auto-restrict, the
  daily report limit, or listing auto-hide. Repeat use is flagged, not blocked. Exempt users and
  admins never claim, so they never log.

## Blocks

- **Block user / Unblock** are in the thread menu (see `messaging.md`). `/settings` lists every
  user you have blocked, newest first, with the date (in the viewer's zone, via
  `<LocalTime dateOnly />`) and an **Unblock** button; the empty state
  is "You haven't blocked anyone." Unblocking from `/settings` revalidates `/settings` and the
  `/messages` layout.
- `blockUser` takes both users' messaging advisory locks (sorted, via `lockMessagingUsers` in
  `locks.ts`) before inserting. `sendMessage` and `startConversation` take the sender's lock and
  re-check blocks inside their transaction, so a send either commits before the block or waits and
  sees it. A foreign-key failure on the insert (the other user was just deleted) gives
  `NotFound`, "User not found".
- Reports respect blocks only for public listings: a visitor who is blocked in either direction
  cannot report that listing, since the listing page is a 404 to them. A blocked renter who has a
  conversation on the listing still can, and anyone can report the user from a thread.

## Account deletion

- **`/settings` → Delete account:** the user types `DELETE` (`CONFIRM_WORD`); anything else gives
  "Type DELETE to confirm". The copy says it permanently deletes listings, photos, and favorites,
  and that messages stay visible to the other person as "Deleted user".
- **Order** (`deleteAccount`): validate, then delete the Clerk account (`deleteClerkAccount`; a
  Clerk 404 counts as success), then `deleteUserFromClerk` removes the `users` row and, after the
  transaction commits, the listings' photo files (`bestEffort`, failures go to Sentry). Clerk
  goes first so a Clerk failure leaves the local account intact and retryable.
- **After success** the browser signs out and goes to `/`. `deleteAccountAction` deliberately does
  not revalidate: re-rendering as the just-deleted user would hit a missing Clerk account.
- **Deleted:** the user, their listings (and photo rows, favorites on them), their favorites, and
  blocks in both directions.
- **Stays, with the user set to null:** messages (shown as "Deleted user"), conversations (the
  other side keeps the thread; sending is refused), reports they filed (they stop counting toward
  auto-hide), and audit rows naming them as admin. Reports about them or their listings stay in
  the queue and show the target as deleted.
- **Webhook path:** Clerk's `user.deleted` event calls the same `deleteUserFromClerk`, which
  deletes if the row exists, so it is harmless after `deleteAccount` and also cleans up accounts
  deleted from the Clerk dashboard, photo files included.
- **Token window:** a deleted user's session token stays valid for up to 60 s. `getActor` finds the
  `users` row missing, asks Clerk, and returns anonymous if the account is gone (`currentUser()`
  null or a 404) instead of recreating the row.

## Side-effect helpers

- `bestEffort(cleanup)` (`best-effort.ts`) runs storage cleanup after commit and sends failures to
  Sentry instead of failing the request. Used by listing saves and deletes, admin delete, user
  deletion, and the link auto-flag after a send.
- `lockMessagingUsers(executor, ids)` (`locks.ts`) takes `pg_advisory_xact_lock` for each distinct
  id in sorted order, so two callers locking the same pair cannot deadlock. Used by messaging,
  `blockUser`, and ban/unban.

## Decisions that can look like bugs

- **Report UI is signed-in only.** Anonymous visitors see no report buttons. The owner and admins
  do not see "Report listing".
- **A resolved report can be re-filed;** only open duplicates are blocked.
- **Resolving a report takes no action on its target.** Hide, delete, and ban are separate admin
  buttons.
- **A reporter's deletion lowers the auto-hide count** because only non-null reporters count.
- **Resolved reports still count toward the 3 distinct reporters.** Resolving two reports with no
  action does not reset the count; only a review of the listing does.
- **Auto-hide never touches a listing that is not `approved`.** It cannot un-reject or re-hide.
- **Any reporter counts toward auto-restrict.** There is no weighting by account age, and it is
  not limited to people who talked to the user. Three accounts can restrict someone; an admin lifts
  it from the user page.
- **Auto-restrict counts reports on the user and their messages only,** not reports on their
  listings, and a deleted reporter's report stops counting.
- **Resolved reports still count toward auto-restrict;** only lifting the restriction (a messaging
  review) resets the count.
- **The link flag looks at outgoing messages only:** it checks the sender's cold message, never one
  they received. Links in a reply to an existing exchange are not flagged.
- **Flags never count** toward restriction or auto-hide, and there is **one open flag per sender**
  at a time; more cold links wait until an admin resolves it.
- **Emails and phone numbers are never flagged;** only links (owner decision).
- **A restriction outranks a block the user set,** but the thread still offers Unblock (see
  `messaging.md`).
- **There is no home-school setting.** The home school is chosen once at onboarding; `/settings`
  has only profile, blocked users, and account deletion.
- **Name, email, and password** are edited in Clerk's profile (`Edit profile` opens
  `useClerk().openUserProfile()`); the header has a "Settings" link.
- **Account deletion needs Clerk to be reachable.** If Clerk fails with anything but a 404 the
  action errors and nothing local changes.
