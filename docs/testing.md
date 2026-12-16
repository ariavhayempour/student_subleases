# Testing

## Vitest

Vitest runs every `tests/**/*.test.ts` (20 s timeout): `services/` (business rules), `lib/` (pure
helpers), `app/` (proxy matcher, canonical URLs, robots/sitemap, action results, the `LocalTime`
placeholder and the Privacy Policy's analytics and school-email disclosures via `renderToString`), `api/` (Clerk
webhook, cleanup cron), `db/` (schema, geography, RLS harness, migrations), `storage/`, and
`realtime/`. `tests/app/proxy-matcher.test.ts` uses `unstable_doesMiddlewareMatch`
(`next/experimental/testing/server`) to check that missing file paths run the proxy and real static
assets do not.

## Service tests

- Need local Supabase: `pnpm db:start`. Vitest global setup applies migrations first.
- Wrap each test in `withRollback(async () => { ... })` (`tests/helpers/db.ts`): everything the
  test and the services it calls write is rolled back. Seeded schools are always present.
- Expecting a constraint violation? Use `catchDbError(fn)`; it runs `fn` in a savepoint so the
  test transaction stays usable, and returns the error message chain.
- Fixtures: `createUser`, `createSchool`, `listingValues`, `actorFor`, `insertListing`,
  `insertPhoto` in `tests/helpers/fixtures.ts`; `listingInput`, `uploadedPhoto`, `fakeUpload` in
  `tests/helpers/listings.ts`; `expectRateLimited` in `tests/helpers/rate-limit.ts`.
- Webhooks: `signedClerkWebhook(payload)` signs a request with the test secret configured in
  `vitest.config.ts`; call the route's `POST` directly.

## Moderation and admin tests

- **Mock `@/server/clerk/users`** in any service test that bans or deletes, then `mockReset()` in
  `beforeEach` and set return values per test (`account.test.ts`, `admin-users.test.ts`). No test
  calls Clerk's real API.

  ```ts
  vi.mock('@/server/clerk/users', () => ({
    getClerkAccount: vi.fn(),
    setClerkBan: vi.fn(),
    deleteClerkAccount: vi.fn(),
  }));
  ```

- `account.test.ts` and `admin-listings.test.ts` also mock `deleteProcessedPhotos` so deleting a user never touches Storage.
- Fixtures: `insertReport`, `insertAudit` in `tests/helpers/moderation.ts`.

## Messaging and Realtime tests

- **Service tests mock the publisher.** `tests/services/messaging-send.test.ts` replaces
  `@/server/realtime/publish` with `vi.fn()` so sends never touch Realtime; it asserts the calls
  (recipient and sender, same event) and, with `mockRejectedValue`, that a failed publish does not
  fail the send. Fixtures: `tests/helpers/messaging.ts` (`liveListing`, `insertConversation`,
  `insertMessage`).
- **Realtime integration tests** (`tests/realtime/publish.test.ts`) use the real local Realtime
  service, so `supabase start` must include it (CI no longer excludes it).
  `tests/helpers/realtime.ts` reads the URL, publishable key, and JWT secret from
  `supabase status`, refuses non-local hosts, and signs a short-lived HS256 token locally (claims
  `sub`, `role: authenticated`) with `node:crypto`, standing in for a Clerk token. They cover
  delivery to the owner of a channel, refusal to join another user's channel, no delivery to
  public (anonymous or other-user) subscriptions of a user channel, publishing with no subscriber,
  and the unreachable-host error. A client must call `realtime.setAuth()` before joining a private
  channel. `joinChannel` waits through transient `CHANNEL_ERROR`s until `SUBSCRIBED` (rejects on
  `CLOSED`, `TIMED_OUT`, or a 10 s deadline); tests expecting refusal pass
  `{ expect: 'refused' }`.
- **Policy test:** `tests/db/realtime-policy.test.ts` (see `database.md`).

## Storage

- Storage tests use the local Supabase stack (`pnpm db:start`); `tests/local-supabase.ts` reads
  the URL and secret key from `supabase status` (or the CI env) and refuses non-local hosts.
- Storage writes are not rolled back with `withRollback`. Tests clean up with `cleanupStorage()`
  (`tests/helpers/photos.ts`). Known gap: some service tests that process photos inside
  `withRollback` still leak processed `listing-photos` objects, so local storage accumulates
  files over time.
- Buckets (`uploads`, `listing-photos`) are declared in `supabase/config.toml` and seeded by
  `pnpm db:start` (`supabase seed buckets --local`); `supabase start` alone does not create them.
- Troubleshooting: storage uploads fail with a 500 and Postgres 42P10 ("no unique or exclusion
  constraint matching the ON CONFLICT specification"). The storage schema on a long-lived local
  volume has likely drifted from the storage-api image. Local-only workaround (run as
  `supabase_admin`):

  ```sql
  create unique index idx_objects_current_version_c
    on storage.objects (bucket_id, name collate "C") where archived_at is null;
  ```

  Clean alternative that wipes local data: `supabase stop --no-backup && pnpm db:start`.

## E2E (Playwright)

- `pnpm test:e2e` starts `pnpm dev` locally (`pnpm start` in CI, after `pnpm build`).
- Clerk: `clerkSetup()` in global setup issues a testing token (bypasses bot protection);
  `signInTestUser()` (`e2e/helpers/sign-in.ts`) signs in the test user from
  `E2E_CLERK_USER_EMAIL` (a real user in the Clerk dev instance whose address contains
  `+clerk_test`). It signs in from `/`, where no `<SignIn />` is mounted to race Clerk's own
  redirect.
- Sign-in uses the `email_code` strategy (fixed code `424242` for `+clerk_test` addresses).
  Password sign-in returns `needs_client_trust` because Client Trust treats every fresh
  Playwright browser as a new device, and `@clerk/testing` does not handle that status.
- Without `E2E_CLERK_USER_EMAIL` the Clerk-dependent tests are skipped locally but fail in CI, so
  a missing secret cannot produce a green run.
- Tests that need a fresh user state read the Clerk user ID from `window.Clerk` after sign-in
  and call `resetUserById` (`e2e/helpers/reset-user.ts`). It now updates the row instead of
  deleting it: it clears the home school and school email and keeps `school_email_exempt = true`,
  so the school picker shows next.
- **Exemption:** the E2E accounts predate the school-email rule, so `signInTestUser(page, email,
{ exempt })` (default `true`) visits `/` to create the `users` row, then runs
  `markSchoolEmailExempt`. Pass `{ exempt: false }` to test the school-email onboarding paths
  (the one-click continue card and the dead end in `e2e/onboarding.spec.ts`).
- **Sign-up E2E** (`e2e/sign-up.spec.ts`): a throwaway `...+clerk_test@wisc.edu` address signs up
  through `/sign-up` with code `424242` and lands on `/uw-madison?welcome=1` with the "You're in."
  line; an unserved address (`jane@gmail.com`) shows "Your school isn't on ..." with Create account
  disabled and no `/v1/client/sign_ups` request; a different email from the code step replaces the
  first address. `e2e/public.spec.ts` checks the auth board renders one tape strip per active school
  (`data-testid="auth-tape-strip"`, hidden from assistive tech). `+clerk_test` passes the form's `+` refusal only because the
  publishable key starts with `pk_test_`, so these tests need a dev instance. They skip locally
  without `CLERK_SECRET_KEY` and fail in CI.
- **Throwaway kinds:** `throwawayEmail(kind, domain)` builds
  `e2e-<kind>-<run>-<tag>+clerk_test@<domain>`. `kind` `throwaway` users (moderation tests) carry
  `private_metadata.e2eThrowaway = true`; `kind` `signup` users are made by the form, so they are
  accepted by address alone. `deleteThrowawaysByEmail(emails)` finds them by email, since the id is
  unknown until the form creates the account, and the spec registers each address before submitting
  so a failure can't leak one. `sweepThrowawayUsers` removes both kinds.
- Listing tests seed rows directly via SQL (`e2e/helpers/listings.ts`), so E2E needs no Mapbox
  token; the create form itself is verified manually.
- Browse/favorites specs seed approved listings owned by a database-only host
  (`user_e2e_browse_host`, `e2e/helpers/browse.ts`) so the Clerk test user can save them;
  deleting the host cascades its listings and favorites. Seeded text includes "Zebracorn" and
  tests scope to `?q=zebracorn`, so other local data never affects assertions.
- `seedBrowseListings` takes an optional `description`; a listing seeded without "Zebracorn" in
  its title or description proves a keyword filter is carried (e.g. by "Load more").
- `signInThroughForm()` fills Clerk's `<SignIn />` form on the current page (email, "Use another
  method", email code `424242`), for tests that must prove Clerk's return redirect.
  `setupClerkTestingToken({ page })` must run first. Each control is found by an attribute first
  and by its accessible name as the one fallback (`.or(...).first()`): the identifier by
  `input[name="identifier"]`, Continue by the form's visible `button[type="submit"]` (Clerk's
  form also holds a hidden `aria-hidden` submit button), the code by
  `input[autocomplete="one-time-code"]`, and the two links/buttons with no name or type by Clerk's
  `data-localization-key` (`signIn.password.actionLink`,
  `signIn.alternativeMethods.blockButton__emailCode`).
- CI has no Mapbox token, so E2E never asserts on the map.
- Playwright keeps traces on failure (`trace: 'retain-on-failure'`); CI retries once.
- **Two-user messaging E2E** (`e2e/messaging.spec.ts`): host and renter sign in with
  `E2E_CLERK_USER_EMAIL` and `E2E_CLERK_USER2_EMAIL` in separate browser contexts, each with its
  own `setupClerkTestingToken`. The listing is seeded and approved by SQL
  (`e2e/helpers/listings.ts`). Without either email the test is skipped locally and fails in CI.
  The test sets a 90 s timeout (two sign-ins plus a multi-page flow). Live assertions (the host's
  unread badge and the renter's incoming reply) use 15 s timeouts, since they depend on Realtime
  delivery. The host waits on `/me/listings` so the badge must arrive without navigation.
- **Cleanup:** `resetMessaging(userIds)` (`e2e/helpers/messaging.ts`) deletes conversations
  (messages cascade) involving the users and the blocks between them. An `afterEach` runs the
  independent steps (close contexts, `resetMessaging`, `removeListings`, `removeBrowseHost`) under
  `Promise.allSettled` and reports every failure, so a failed step cannot skip the rest.
- **Admin E2E** (`e2e/admin.spec.ts`): a third dev-instance user, `E2E_CLERK_ADMIN_EMAIL`, has
  `publicMetadata.role = "admin"`. Two tests cover "admin approves" (the row moves to the Approved
  tab and a signed-out page loads the listing) and "admin rejects, the owner sees the reason, edits
  and resubmits" (the badge returns to "Pending review" and the admin page shows it pending again,
  with Approve). Listings are seeded by SQL; `seedListing(..., { withPhoto: true })` adds one
  `listing_photos` row so the edit form's 1-photo minimum passes. `removeAudit(listingIds)`
  deletes the audit rows the admin actions wrote. Without either email the tests skip locally and
  fail in CI.
- **Admin pages are opened by id** (`/admin/listings/<id>`), never found by scanning the Pending
  tab: that tab lists the oldest 100 pending rows first, so a fresh listing can fall off it. The
  Approved and Rejected tabs sort newest first, so the tests still check those.
- **Hydration wait:** before filling or clicking on an admin page, `waitForHydration` waits for the
  first `<time>` in `main` to have text. `LocalTime` renders a blank placeholder until React has
  hydrated, and the admin listing and report pages always show one. Waiting for an enabled button
  does not work here: the server-rendered buttons are already enabled, and a value typed before
  hydration never reaches React's state.
- Badge and status assertions use `{ exact: true }` ("Pending review", "Rejected: <note>",
  "Active", "Banned").
- **Moderation tests:** "a renter reports a listing and the admin resolves it" (needs
  `E2E_CLERK_USER2_EMAIL` too; checks the duplicate-report message, the Resolved status, the Open
  filter, and the audit row) and "the admin bans and unbans a user". The report test skips
  locally without `E2E_CLERK_USER2_EMAIL`, and the ban test without `CLERK_SECRET_KEY`; both fail
  in CI.
- **Throwaway Clerk users** (`e2e/helpers/moderation.ts`): the ban test creates one with
  `createThrowawayUser()`, plus its `users` row, and asserts `banned` on the Clerk side after each
  action. The helpers use the Backend API over `fetch` with `CLERK_SECRET_KEY`, because
  `@clerk/nextjs/server` does not load under Playwright, and refuse to run unless the key starts
  with `sk_test_`.
  - **Naming:** `e2e-throwaway-<runId>-<12 hex>+clerk_test@example.com`, with
    `private_metadata.e2eThrowaway = true`. A Clerk user is deleted only if both match. `runId` is
    8 hex characters that `e2e/global-setup.ts` puts in `E2E_RUN_ID` once per Playwright run, so
    every worker and retry shares it. It is internal; nothing needs to set it.
  - **Sweep:** a `beforeAll` runs `sweepThrowawayUsers()`. It lists Clerk users matching
    `e2e-throwaway-` (oldest first, up to 100), re-checks each one because Clerk's `query` is
    fuzzy, and deletes only throwaways from this run or created over an hour ago. A concurrent
    CI or local run never loses a user mid-test. A sweep failure is logged and the tests carry on.
  - **Cleanup:** `afterEach` runs `deleteThrowawayUser(id)` and `removeReports(targetIds)`, which
    is limited to the test's own listing ids and the throwaway user id. `deleteThrowawayUser`
    deletes the Clerk user first (a 404 counts as done), then its `users`, report, and audit rows.
    If Clerk refuses the delete (an API error, or the user is not a throwaway), it logs the failure
    and keeps the rows, so nothing local is removed for a user that still exists; the next sweep
    retries it.
- **School switcher:** "students stay on their school while the admin switches schools" checks a
  student opening `/umich` is redirected to their home school with no "Viewing school" switcher,
  while the admin can switch.
- **Rate limits:** `e2e/global-setup.ts` truncates `rate_limit_counters` (`resetRateLimits`);
  `fillRateLimit` (`e2e/helpers/rate-limits.ts`) fills the current and next windows for rate-limit
  specs.
- Every spec runs on desktop Chrome (`desktop-chromium`; the site is desktop-first), and
  `e2e/mobile.spec.ts` runs on two phone projects (see Phone projects). Tests run serially
  (`workers: 1`).

### Phone projects

- `playwright.config.ts` has three projects. `desktop-chromium` runs every spec except
  `e2e/mobile.spec.ts` (`testIgnore`). `mobile-safari` (`devices['iPhone SE (3rd gen)']`, WebKit,
  375×667) and `mobile-chrome` (`devices['Pixel 5']` with a 375×727 viewport) run only that file
  (`testMatch`), so the desktop suite never runs three times. Playwright's plain `iPhone SE`
  preset is the 320px first-generation phone, so it is not used.
- Run them with `pnpm test:e2e --project=mobile-safari --project=mobile-chrome`. Install WebKit
  once locally with `pnpm exec playwright install webkit`; CI installs `chromium webkit`.
- `e2e/mobile.spec.ts` covers:
  - **No sideways scroll** (`expectNoSidewaysScroll`): `scrollWidth <= innerWidth` at 375px on the
    public pages (home, schools, a school's browse page, contact, about, terms, privacy, sign-in,
    sign-up, a seeded listing) and, signed in, on new and edit listing, messages, a new
    conversation, a conversation, favorites, my listings, settings and onboarding.
  - **Signed-out phone menu:** brand, menu button and Sign up inline; the menu holds Home, Browse
    schools, How it works, FAQ and Sign in, and Sign in reaches `/sign-in`. The in-between width
    (700px) and desktop are in `e2e/site-header.spec.ts`.
  - **Photo tiles:** the tile's `touch-action` is not `none`, Remove has a 44px tap area
    (`expectTapArea`, the hit area's `boundingBox()`), and the hint copy. The mouse drag is in
    `e2e/listing-form.spec.ts`.
  - **Typing in a conversation:** the viewport meta has `interactive-widget=resizes-content`;
    focusing the box sets `data-typing` and hides `[data-site-header]`; a send clears it and
    leaves the box unfocused; Back to messages while typing returns a headed inbox; resizing to
    1024px clears it; a failed send (messaging paused after the page loaded) keeps the text,
    focus and flag; the log stays pinned to the newest message when the viewport shrinks.
  - **Safety note:** hidden from the first focus of the box for the rest of the visit, shown again
    when the conversation reopens, and kept when there is no message box (paused user).
  - **16px fields** (`expectFieldsAtLeast16px`): every visible input, select and textarea (except
    checkbox, radio, hidden and file) has a computed `font-size` of at least 16px on the browse
    page with More filters open, `/sign-in` (Clerk), `/sign-up`, `/contact`, and, signed in, new
    listing, settings, a new conversation and the report dialog. The admin-only school switcher
    isn't reached.
  - **44px tap areas** (`expectTapArea`): active-filter chips, Clear area, the Save heart, the
    Furnished, Private bathroom and amenity checkbox rows, the thread menu, and photo Remove.
  - **Browse:** Show map / Show list swaps the list and the map pane (or "Map unavailable" without
    a Mapbox token), and More filters opens without sideways scroll.
- On WebKit, Clerk's post-sign-in refresh can redirect `/` to the home school before
  `signInTestUser`'s own visit to `/` finishes. The helper treats that interrupted navigation as
  the signed-in visit it needed.
- Emulation does not open a software keyboard or reproduce iOS touch scrolling, so the keyboard,
  touch drag, Mapbox address search, Clerk and hCaptcha on phones are checked on real devices.

### Real-phone pass

Run on a real iPhone (Safari) and a real Android phone (Chrome) against the branch's Vercel
preview deploy. Emulation can't open a software keyboard, hold-to-drag, or show Mapbox, Clerk and
hCaptcha as a phone renders them, so these steps are checked by hand.

- **Browse** (`/<school>`):
  - Show map / Show list switch views; More filters opens, scrolls, and applies.
  - Tap a pin: the popup fits on screen and its close button works.
  - Pan the map: "Search this area" appears top center and does not overlap the zoom or recenter
    buttons; tapping it then Clear area works.
  - Tap a field (search, Sort by, a filter select): the page does not zoom.
- **Messages** (open a conversation, then a new one from a listing's Message host):
  - Tap the message box: the keyboard opens, the site header hides, and the box, Back to
    messages, the thread header and the newest message stay visible.
  - Send: the message appears and the keyboard closes (expected).
  - Tap Back to messages while typing: the inbox opens with the header.
  - The safety note shows on open, hides from the first tap in the box, and shows again when the
    conversation is reopened.
- **Listing form** (`/listings/new`, then edit):
  - Add photos from the camera roll.
  - A swipe that starts on a photo scrolls the page; press and hold lifts it, and a drag reorders.
  - Drag a photo into first place: it becomes the cover. Remove a photo.
  - The Mapbox address search dropdown fits at 375px and selecting an address works.
  - Android: with the keyboard open, every field stays reachable (the page shrinks site-wide).
- **Sign-up and onboarding:**
  - The Clerk sign-up and sign-in forms and the school picker fit; tapping a field does not zoom.
  - `/contact`: the hCaptcha fits and the form sends; on Android the page still works with the
    keyboard open.

Results (fill in; link a fix or a follow-up issue for every defect):

| Date | Device | Browser | Flow | Pass or defect | Fix or issue |
| ---- | ------ | ------- | ---- | -------------- | ------------ |
|      |        |         |      |                |              |
