# Auth (Clerk ↔ database)

- Clerk owns identity, credentials, sessions, and bans. `users` mirrors Clerk users by ID and
  stores no password; it keeps the school email the account signed up with (see below).
- **Webhook** `POST /api/webhooks/clerk` verifies the Svix signature with
  `CLERK_WEBHOOK_SIGNING_SECRET` (400 on failure) and handles `user.created`/`user.updated`
  (upsert first/last name, derived display name, ban status, and the admin flag; never touches the home
  school) and `user.deleted` (delete-if-exists, and best-effort deletion of the user's listing
  photo files). Duplicate deliveries are harmless.
- **Lazy creation:** when the `users` row is missing (webhook delay; local dev, where webhooks
  don't reach localhost), `getActor()` reads the name with `currentUser()` and creates it.
- **Display name:** always `formatDisplayName(first, last)` (`lib/display-name.ts`), e.g.
  "Ada L.", recomputed on every sync. Users change their name in Clerk's profile component.
- **Actor:** `getActor()` returns `{ kind: 'anonymous', ip? }` (the client IP, for per-IP
  rate limits) or `{ kind: 'user', userId, isAdmin }`, memoized per request with React `cache`. It
  also tags Sentry with the user id.
- **Admin role:** `publicMetadata.role = "admin"`, set in the Clerk dashboard. Read from the
  session token claim `metadata.role`, which requires the session-token customization
  `{ "metadata": "{{user.public_metadata}}" }` in every Clerk instance. A role change takes
  effect on the user's next token refresh (≤ 60 s).
- **Admin mirror:** `users.is_admin` copies the role for search ordering only; permission checks
  always use the session claim. `syncUserFromClerk` sets it (webhook and ban/unban), `ensureUser`
  sets it on lazy creation, and `getActor` calls `syncAdminFlag` when the claim and the row
  disagree, so local dev (no webhooks) and a missed webhook both converge on the next request.
- **Clerk Backend API wrapper** (`server/clerk/users.ts`, the only module that calls the Backend
  API for users): `getClerkAccount` (null on 404), `setClerkBan`, `deleteClerkAccount` (a 404
  counts as success). Called by `admin-users` (the admin flag on the user page, ban/unban) and
  `account` (delete). `getActor` uses Clerk's `currentUser()` directly.
- **Ban mirroring:** Clerk owns the ban. After `setClerkBan` succeeds, `banUser`/`unbanUser` write
  the returned state to `users.status` through `syncUserFromClerk`, the same mapping the webhook
  uses; the webhook then confirms it. See `admin.md`.
- **Deleted users:** if the `users` row is missing and Clerk reports the user gone, `getActor`
  returns anonymous instead of recreating the row (the token stays valid for up to 60 s). See
  `moderation.md`.
- **Onboarding:** users without a home school are redirected to `/onboarding`
  (`requireOnboardedUser()` in `app/_lib/guards.ts`; `/` also redirects). Server actions don't
  redirect, so `server/services/school-lock.ts` treats a missing home school as outside every
  school: such a user can't message, post, save, or report a listing, user, or message (`Forbidden`;
  `createReport` checks `assertHasHomeSchool` for every target).
- **School email at sign-up:** a new account must sign up with a verified email at a served
  school's domain. That email is its sign-in email and sets its home school. The rules live in
  `lib/school-email.ts` and `server/services/school-email.ts`; the data and domains in `database.md`.
  - **Sign-up form** (`app/sign-up/[[...sign-up]]/`, Clerk 7 `useSignUp`): step 1 collects names,
    school email, password, and the Terms checkbox, and matches the domain in the browser as the
    student types (`emailSchoolState` in `lib/validation/sign-up.ts`; the page passes active schools
    with their domains via `listSignUpSchools`). An unserved domain blocks submit and sends nothing
    to Clerk. Submit calls `signUp.password({ emailAddress, password, firstName, lastName,
legalAccepted })`, then `signUp.verifications.sendEmailCode()`. Step 2 takes the 6-digit code
    (`verifyEmailCode`, resend with a 30 s cooldown, "Use a different email" keeps the fields).
    Step 3 runs `signUp.finalize()` (activates the session) and calls `completeOnboardingAction`
    with `welcome = true`, which assigns the school and redirects to `next` or the school page
    with `?welcome=1` (a one-time "You're in" line; nothing is stored). If onboarding fails after
    finalize, the form sends the user to `/onboarding`, which recovers. Clerk's `<SignUp />` is not
    used; `/sign-in` still is. The page shares `AuthShell` (see `design-system.md`).
  - **`+tag` rule:** a `+` in the local part is refused in the browser, so a student can't create a
    Clerk account the server would refuse as a duplicate key. The server's key still strips `+tag`
    as the backstop. Exception: `+clerk_test` (Clerk's test marker) is allowed only when the
    publishable key starts with `pk_test_` (`isClerkTestKey`), never in production.
  - **`getVerifiedEmails(userId)`** (`server/clerk/users.ts`): verified addresses only, lowercased,
    primary first; `[]` when the account is gone. The browser's view of the school is never trusted:
    `completeOnboarding` reads the verified emails from Clerk and matches them against active
    schools' domains (`matchVerifiedSchoolEmail`; the longest domain wins, subdomains match,
    look-alikes don't).
  - **`completeOnboarding` paths:** exempt users and admins use the picker, unchanged. Everyone else
    takes the school-email path: it consumes `RATE_LIMITS.onboarding`, matches, and in one
    transaction sets `home_school_id`, `school_email`, and `school_email_key` where the school is
    null or inactive, then logs the claim (see `moderation.md`). No match: `Forbidden`. Unique
    violation on the key: "That school email is already on another account." A Clerk failure goes
    to Sentry and the user sees "Try again". A non-exempt user can't set a school through picker
    input.
  - **`/onboarding` for non-exempt users:** with a verified matching email but no school (the tab
    closed after verifying) it shows a one-click "Continue with <email>" card; assignment happens
    on click, never on render. With no matching email (an account made outside our form, or a
    duplicate `+tag` claim) it shows a dead end with a contact link and Sign out. If another
    account already holds the matching key (`isSchoolEmailKeyTaken`, e.g. a `g.ucla.edu` alias of
    a `ucla.edu` account), the same dead end reads "That school email is already on another
    account." instead of offering a Continue that would fail.
  - **One school email per account.** It frees only when the account is deleted; a banned account
    keeps it, and removing the address in Clerk later neither moves the home school nor frees the
    key. The webhook never touches the school or school email.
  - **Exemption and admin path:** `users.school_email_exempt` is true for every account that
    existed before the code went live (the `0022` backfill, plus the launch-checklist re-run for
    the deploy window). Exempt users keep their email and the school picker. Admins skip the check
    too, and get the picker if they reach onboarding without a school. Exempt users and admins never
    claim an email, so they never log a claim.
  - **Instance settings:** no social or OAuth connections may be enabled in Clerk (sign-in could
    otherwise transfer into a Clerk-side sign-up that skips our form); the onboarding gate is the
    backstop.
- **Return after sign-up:** sign-up buttons (Save, Message host) send Clerk's `redirect_url`, in the
  query or the URL hash (`hashReturnPath`). The sign-up form passes the safe path to the onboarding
  action, which sends the user to it instead of the home school once the school is set (a failed
  action falls back to `/onboarding?next=<path>`, which also redirects an already-onboarded user). `safeReturnPath` in `lib/return-path.ts` keeps only the
  path, query, and hash, rejects protocol-relative input, and drops auth, onboarding, `/api`, and `/` targets; the
  onboarding action re-checks it because its arguments come from the browser. A returning user
  who switches to sign-in from the sign-up form is returned by Clerk directly.
- **Agreement to the Terms:** the sign-up form's required consent checkbox, in
  `app/sign-up/[[...sign-up]]/sign-up-details-step.tsx`, reads "I agree to the Terms of Use and
  Privacy Policy" and links both pages; the form sends `legalAccepted: true` to Clerk, which the
  instance requires (see the instance checklist). Courts often refuse to enforce terms that are
  only linked in a footer, so keep the checkbox on.
- **Supabase ↔ Clerk third-party auth:** Supabase Realtime accepts the Clerk session token
  directly (no Supabase Auth users). It is used only so the browser can join its own private
  channel (see `messaging.md`); nothing else in the app reads Supabase as the user. Supabase needs
  the token's `role` claim to be `authenticated`, which Clerk adds once the Supabase integration
  is activated for the instance (`https://clerk.com/setup/supabase`,
  also referenced in `supabase/config.toml`); the channel policy is
  `to authenticated` and reads the `sub` claim (the Clerk user ID). Supabase must also trust the
  instance's Clerk domain (its Frontend API domain, not a secret):
  - **Local:** `[auth.third_party.clerk]` in `supabase/config.toml` (committed; the dev instance
    domain).
  - **Staging:** Supabase dashboard → Authentication → Sign In / Providers → Third-Party Auth →
    add Clerk with the dev instance domain.
  - **Production:** the same, with the production Clerk instance's domain.
- `proxy.ts` runs `clerkMiddleware` on every path except real static assets (`/_next/`,
  `/_vercel/`, `/landing/`, `/favicon.ico`, `/icon.svg`, `/opengraph-image.jpg`, `/apple-icon*`)
  and the routes that never read auth: `/robots.txt`, `/sitemap.xml`, `/api/cron/*`, and
  `/api/webhooks/*` (the cron checks `CRON_SECRET`, the webhook its signature). Skipping them
  saves a middleware run per crawler or job request. `/{school}/opengraph-image` still runs it:
  `/messages/opengraph-image` and `/sign-in/opengraph-image` resolve to pages that need Clerk, so a
  blanket `*/opengraph-image` exclusion would turn those into 500s. Missing file-like paths still run it,
  so the 404 page (which needs Clerk) returns 404, not 500 (`tests/app/proxy-matcher.test.ts`). It
  also sets `x-pathname` for school theming. It protects nothing by itself — pages and services
  enforce access.

## Clerk instance checklist (dev and production)

Email + password sign-up with first and last name required; no usernames; email verification
code required (our custom sign-up form drives it); no social or OAuth connections; legal consent required (`compliance.legal_consent`, linking
`https://studentsubleases.com/terms` and `/privacy`), which adds a required "I agree" checkbox to
Clerk's sign-up form (our custom form submits it as `legalAccepted`); bot protection on (the form
mounts Clerk's captcha element); session-token customization above; webhook endpoint
`/api/webhooks/clerk` subscribed to `user.created`, `user.updated`, `user.deleted`
(production + staging); admin role set on owners; Supabase integration activated (adds the
`role: "authenticated"` claim) and the instance's Clerk domain added under Supabase Third-Party
Auth (config file locally, dashboard for staging and production). The production steps, with
the other launch settings, are in `launch-checklist.md`.
