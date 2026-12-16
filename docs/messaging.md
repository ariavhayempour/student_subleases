# Messaging

Code: `server/services/messaging.ts` (writes), `messaging-reads.ts` (inbox, thread, unread count),
`moderation.ts` (block/unblock, blocked-users list), `reports.ts` (reporting),
`server/realtime/publish.ts`, `app/_lib/realtime-client.ts`,
`app/_components/messaging-provider.tsx`, `app/messages/`. Shared constants and types live in
`lib/messaging-options.ts`; schemas in `lib/validation/messaging.ts`; client helpers
(`mergeMessages`, `withUnreadPrefix`) in `lib/messages.ts`.

## Flow

1. A signed-in student opens a public listing they do not own. The listing page shows **Message
   host** (`MessageHostButton`) to every viewer except the owner and admins. Signed out, it shows a
   lock and reads "Sign in to message host"; it is Clerk's `SignUpButton` in redirect mode, since
   most signed-out visitors have no account yet. A student from another school sees a disabled
   "Message host" with a lock. A
   returning user follows the form's "Sign in" link, which carries the return URL, and lands back
   on the listing. A new account goes through onboarding and then back to the listing (see "Return after
   sign-up" in `auth.md`).
2. Signed in, it links to `/messages/new?listing=<id>`. If the viewer already has a conversation
   on that listing the button reads **View conversation** and links straight to it.
3. `/messages/new` calls `getConversationStart`. A missing, non-public, own, or blocked listing is
   a 404. An existing conversation redirects to `/messages/<id>`. A non-admin from another school
   is redirected to the listing page (the `locked` result carries no host data, since the listing
   page hides the host from them). Otherwise the page shows the listing header, the safety note,
   and an empty composer. No row exists yet.
4. The first message calls `startConversation`, which creates the `conversations` row and the
   first `messages` row in one transaction, then the browser replaces the URL with
   `/messages/<id>`.
5. A conversation is unique per `(listing, renter)`. Starting twice (a stale tab, a double submit)
   appends to the existing conversation instead of creating a second one.
6. Existing conversations keep working after the listing changes: `sendMessage` never checks the
   listing. A taken, expired, rejected, hidden, or deleted listing does not stop replies. If the
   listing is deleted, the header reads "Listing removed". Only a new conversation needs a
   public listing.

`/messages` is two panes at 768px and up (inbox left, thread right) and one pane below, with a
"Back to messages" link in a thread. It is `noindex`, requires sign-in and onboarding, and shows
the 100 most recent conversations. Empty states: "No messages yet. Message a host from any
listing to start a conversation." (inbox) and "Select a conversation" (no thread open, wide
screens).

## Rules

- **Who can start:** a signed-in, non-banned user who is not the listing's owner, on a listing
  that is public (`isPublicListing`) with no block in either direction, and (for non-admins) at
  the sender's home school, else `Forbidden` "This listing is at another school". Owners get
  "You can't message yourself"; a banned sender gets "You can't reply to this conversation". A
  user with a messaging restriction cannot start conversations either.
- **Who can send:** only the two participants (anyone else gets 404, below), and only while the
  composer state is `open`. A user with a messaging restriction cannot send (see `restricted`).
- **Body:** trimmed, 1 to 2,000 characters. Messages: "Write a message" and "Messages can be up
  to 2,000 characters". The textarea also has `maxLength` 2000. Enter sends, Shift+Enter adds a
  line (not while composing with an IME).
- **Composer states** (`composerStateFor`, checked in this order). The same states gate sending:
  `sendMessage` and `startConversation` (when a conversation exists) throw `Forbidden` with the
  matching text.

  - `open`: none of the below. The thread shows the composer.
  - `deleted_user`: the other participant's account was deleted. Shows "This account was
    deleted".
  - `restricted`: the viewer's own messaging was restricted after reports from 3 people (see
    "Auto-restrict" in `moderation.md`). Shows "Your messaging is paused while we review reports on
    your account." with a "Think this is a mistake? Contact us" link (`PausedNotice`). If the other
    participant is restricted, the viewer's composer stays open; the viewer just stops getting new
    messages from them. On `/messages/new` a restricted user sees the normal composer and gets the
    paused message on submit.
  - `you_blocked`: the viewer blocked the other user. Shows "You blocked this user" and Unblock.
  - `cannot_reply`: the other user blocked the viewer, or either is banned. Shows "You can't reply
    to this conversation".

A deleted account is checked first, then `restricted`, then `you_blocked`, then `cannot_reply`. The
blocked user is never told they were blocked: they see the generic `cannot_reply` text. The thread's
block flag (header menu, composer-area Unblock) comes from `ThreadView.viewerBlocked`, not from the
composer state, so a restricted user who blocked someone still gets Unblock. `startConversation`
also checks the restriction before the transaction and again under the sender's lock.

- **Rate limits** (counted from the database, rolling windows):
  - 10 messages per sender per minute across all conversations: "Slow down! You can send up to
    10 messages a minute." The composer shows it above the textarea and keeps the draft.
  - 15 new conversations per renter per 24 hours: "You can start up to 15 new conversations a
    day — try again tomorrow". Only creating a conversation counts; replying never does.
  - 15 "load earlier messages" calls per user per minute (fixed window; see `rate-limits.md`).
- **Limit-check order and locking:** each send or start runs in one transaction that first takes a
  per-sender advisory lock (`pg_advisory_xact_lock(hashtext('messaging:' || userId))`), so
  concurrent sends cannot both pass the check. `markConversationRead` takes no lock. Permission
  checks (listing, blocks, bans) also run before the transaction, so common refusals fail fast,
  and are re-checked under the lock:
  - `sendMessage`: lock, full composer-state re-check, message limit, insert.
  - `startConversation`: lock, look the conversation up again, re-check, message limit,
    conversation limit (only when creating one). For an existing conversation the re-check is the
    full composer state. For a new one a block gives "Listing not found", and a ban of either
    user gives "You can't reply to this conversation", both checked under the lock.
  - `blockUser` takes both users' locks (sorted, via `lockMessagingUsers`) before inserting, so a
    send either commits before the block or waits and sees it.

  Both windows compare against `clock_timestamp()`.

- **`clock_timestamp()`, not `now()`:** messaging writes `created_at`, `last_message_at`, and read
  times with `clock_timestamp()`. `now()` is frozen for a whole transaction, which would give
  several messages in one transaction (and every rolled-back service test) identical times, and
  the unread rule and paging order depend on distinct, ordered times. `last_message_at` and the
  sender's read time use `greatest(...)` so concurrent sends from both sides cannot move them
  backwards.
- **Sending marks the conversation read for the sender**, to the new message's time.
- **No edit or delete.** Users cannot edit or delete messages in v1.

## Unread

- A conversation is unread for a user when its `last_message_at` is later than that user's
  `host_last_read_at`/`renter_last_read_at` (null counts as never read) **and** the latest
  message was not sent by that user. The badge counts unread **conversations**, not messages.
- Read times are written by `markConversationRead` (server action `markReadAction`) when a
  thread mounts, when a message from the other person arrives while the tab is visible, and on a
  resync while visible; and by sending (above). A message that arrives in a hidden tab waits, and
  the next focus resync marks it read.
- The nav link shows the count in a badge and its accessible name becomes "Messages, N unread".
  The tab title gets a `(N) ` prefix (`withUnreadPrefix`); a `MutationObserver` re-applies it
  because Next rewrites `<title>` on navigation.
- The inbox marks unread rows with a bolder name and preview and a dot ("Unread" for screen readers), and
  previews the last message (whitespace collapsed, 120 characters, "You: " prefix for your own).
- Mark-read, send, start, and block actions call `revalidatePath('/messages', 'layout')` so the
  inbox reflects them.
- **Times render in the viewer's zone:** `LocalTime` (`app/_components/local-time.tsx`) renders a
  non-breaking space on the server and during hydration, then formats with `formatMessageTime`
  after mount (`dateOnly` shows just the date, as on the blocked-users list). The placeholder keeps
  the line height and avoids a hydration mismatch; it is written `'\u00a0'` so it can't silently
  become a plain space (`tests/app/local-time.test.ts`).

## Realtime

Live delivery is a convenience on top of the database, which is the source of truth.

- **Channels:** one private broadcast channel per user, named `user:<clerk user id>`
  (`userTopic`). Event name `message`.
- **Policy:** one policy on `realtime.messages` lets an `authenticated` user `select` only when
  `realtime.topic() = 'user:' || (select auth.jwt() ->> 'sub')` (migration
  `0006_realtime-user-channel-policy.sql`; see `database.md`). There is no insert policy, so
  browsers can listen on their own channel and cannot send.
- **Public access off:** the policy only guards private channels. A public join of `user:<id>`
  is allowed but never receives the server's private broadcasts (`tests/realtime` proves this).
  Production must still turn off the Realtime "Allow public access" setting so every channel
  needs a valid token; see `launch-checklist.md`.
- **Publish (server):** after the transaction commits, `publishToUser`
  (`server/realtime/publish.ts`) uses a Supabase client with `SUPABASE_SECRET_KEY` (created once
  per server instance), opens the
  private channel, and sends with `httpSend` (an HTTP call, no socket kept open), then removes
  the channel. It publishes to the
  recipient and to the sender (so their other tabs update); `publishMessage` also handles a null
  recipient by publishing to the sender only, which is defensive since sends to a deleted account
  are refused first. On failure it throws `Realtime publish failed for <topic>` with the cause.
- **Event shape:** `RealtimeEvent`, which is
  `{ type: 'message', conversationId, message: { id, conversationId, senderId, body, createdAt } }`.
  It never carries the listing, the unit, or a display name.
- **Link flag (not realtime):** after the commit, `sendMessage` and `startConversation` call
  `flagColdLinkMessage` (`link-flags.ts`) inside `bestEffort`, after publishing. A cold message
  with a website link files a system report; it never blocks, fails, or delays the send, and a
  failure goes to Sentry (see "Link auto-flag" in `moderation.md`).
- **Best-effort:** `publishMessage` runs after commit with `Promise.allSettled`; each failure goes
  to Sentry and nothing is rethrown, so a failed broadcast never fails a committed send.
- **Subscribe (browser):** `MessagingProvider` (in the root layout, inside `ClerkProvider`) calls
  `subscribeToUserChannel` once per signed-in user. It creates a Supabase client with
  `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and an `accessToken` callback returning the Clerk session
  token (`useAuth().getToken()`), calls `realtime.setAuth()` before joining (otherwise the socket
  carries the publishable key and the private join is refused), and listens for `message`.
  Channel errors and timeouts log a `console.warn` and nothing else.
- **What an event does:** the provider refetches the unread count; an open thread merges the
  message (deduplicated by id) and, if the viewport was at the bottom, follows it; the inbox calls
  `router.refresh()`.
- **Recovery (resync):** on every `SUBSCRIBED` (the first join included, so events committed
  before the join are caught) and on window `focus` or `visibilitychange` to visible, the provider
  refetches the unread count and emits a resync. A tab return resyncs only if an event arrived
  while the tab was hidden or the last resync was at least 60 seconds ago
  (`FOCUS_RESYNC_INTERVAL_MS`); focus and `visibilitychange` fire together, so returns within a
  second of a resync are always skipped. Quick tab switches therefore cost no server action or
  `router.refresh()`: live events already updated the tab, and a dropped socket resyncs on its
  rejoin. `ResyncRefresher` then calls `router.refresh()` once, which re-renders the inbox and the
  open thread together; the thread merges the new server window on render (seen messages are
  never dropped) and, if the tab is visible, marks the conversation read. A message missed while
  offline therefore appears on return.
- **One refresher per resync:** `ResyncRefresher` (mounted once in the `/messages` layout) is the
  only resync listener that calls `router.refresh()`. The inbox and thread panel must not refresh
  on resync themselves; each extra listener adds another RSC payload per tab return. Outside
  `/messages` a resync only refetches the unread count.
- **Refresh after a block action:** the thread menu and the composer-area Unblock run their
  action through `useRefreshAfter`, which calls `router.refresh()` once when the result is `ok`.
- **Without the publishable key** (or the Supabase URL), `subscribeToUserChannel` returns null:
  no socket, no live updates. The app still works through refetch on focus (at most once a
  minute) and navigation.
- **Auth:** Realtime accepts the Clerk token through Supabase's Clerk third-party auth (see
  `auth.md`).

## Privacy

- The unit appears in the thread header for the host always, and for the renter only while the
  host shares it (see Unit sharing). It never appears in the inbox, the "new conversation" header,
  Realtime payloads, Open Graph tags, or cards.

## Unit sharing

- The unit is hidden from renters by default so nobody can collect addresses by messaging hosts.
  `conversations.unit_shared_at` (nullable) is the per-conversation share; NULL means not shared,
  and conversations from before this column start unshared.
- `setUnitShared(actor, { conversationId, shared })` in `messaging.ts`: only the conversation's
  host may call it (renter → Forbidden; non-participant, admin, malformed id → NotFound), and it is
  refused while either side has blocked the other or the listing was removed.
- **A block clears the share:** `blockUser` sets `unit_shared_at` to NULL on every conversation
  between the two users, so unblocking never re-reveals the unit.
- `getThread` returns the unit to the renter only while shared and unblocked, sets
  `listing.unitHidden` when a unit exists the viewer can't see and nobody is blocked (the
  renter's "hasn't shared" tag),
  and sets `unitSharing` only for the host when the listing has a unit and nobody is blocked (the
  Share / Stop sharing control). The share is a flag, not a snapshot: an edited unit shows as edited.
- Sharing posts no message and sends no Realtime event; the renter sees the change on their next
  refresh.
- The control moves focus to the new button after a toggle and announces the change in a polite
  `role="status"` region. The composer's after-send refocus only fires when focus is on nothing
  (`body`), so it never steals focus from the header control.
- **Non-participants get 404** on `/messages/[id]`, admins included, and so does a malformed id.
  A "load earlier" request with a cursor from another conversation returns a NotFound error
  result, which the thread shows as "Could not load earlier messages. Try again." (not a 404
  page). Admins read a thread at `/admin/conversations/[id]`, read-only, and each view writes an
  audit row (see `admin.md`).
- Message bodies render as plain text with `whitespace-pre-wrap`; HTML is never interpreted.
- Every thread shows the safety note (`SAFETY_NOTICE`): "Never send money or a deposit before
  seeing the place in person and meeting the tenant."
- Deleted accounts: the other side keeps the thread. The person shows as "Deleted user", their
  messages stay (sender set null), and sending is refused.

## Blocks

- **Block user / Unblock** is in the thread's "Conversation options" menu (the `⋯` button); once
  you have blocked someone, the composer area also shows an **Unblock** button.
- A block hides listings both ways. For a signed-in viewer, browse and search, saved listings,
  and the save action exclude the other user's listings (`noBlockWith`). The listing page is a 404
  for a visitor when either side blocked the other, and "Message host" or starting a conversation
  there is refused. The owner and admins can still open the page.
- **Sending:** a block stops sending in that conversation in both directions (composer states
  above). The history stays readable to both, and unblocking reopens the composer on both sides.
- The thread header links to the listing when the viewer owns it, or when it is public and no
  block exists in either direction, since the listing page is a 404 to a blocked visitor.
- Blocking is silent: the blocked user gets no notification and sees only the generic "You can't
  reply" text. The server refuses their next send immediately; their open page updates on its
  next refresh or resync.
- **Report user** is in the same menu; **Report message** sits beside each message from the other
  person (not shown for messages whose sender is gone). Both open the report dialog described in
  `moderation.md`.
- `/settings` lists everyone you have blocked with an **Unblock** button.

## Phones and the keyboard

On a phone (below `md`), opening the keyboard in a conversation must leave the message box and the
newest message visible. Browsers disagree on what the keyboard does to the page, so two pieces
work together:

- **Android Chrome** honors `interactive-widget=resizes-content` (the `viewport` export in
  `app/layout.tsx`): the whole page shrinks to the area above the keyboard, so `100dvh` already
  fits. This applies site-wide, which the real-phone pass checks on the listing form, contact form
  and filters.
- **iOS Safari** ignores that setting and overlays the keyboard. `useTypingViewport`
  (`app/messages/_components/typing-state.ts`, called by `MessagesShell`) reads
  `window.visualViewport` instead: while typing it writes the visible height to `--typing-h` on
  `<html>` and calls `window.scrollTo(0, 0)` on every `visualViewport` resize and scroll, to undo
  iOS shifting the page up under the keyboard. It reads `visualViewport` on Android too, where the
  height already matches the page, so dropping the setting later needs no rework.

The **typing flag** is `data-typing` on `<html>`. The composer sets it on focus (`startTyping`, a
no-op unless `(max-width: 47.99rem)` matches) and two rules in `app/globals.css` react to it:
`[data-site-header]` is hidden, and `[data-messages-shell]` takes `height: var(--typing-h, 100dvh)`
(no 4rem header to subtract). Back to messages and the thread header stay.

The flag clears when:

- **Blur:** `stopTypingAfterTap` waits for the tap that blurred the box to finish (the next
  `click`, or 300 ms when there is none, such as iOS's Done key) before clearing. Clearing on blur
  itself brings the 64px header back mid-tap, so the tapped control (e.g. Back to messages) moves
  out from under the finger and the click misses. Focusing the box again cancels the pending clear.
- **A successful send:** the composer skips its usual refocus, blurs the box and clears the flag,
  so the keyboard closes. Replies on this site are not instant, so a send usually ends the
  exchange (owner decision). A failed send keeps today's behavior: the box keeps the text and
  focus, and the flag stays.

Two details keep the header from flashing out and back during a send. On a phone, the Send button
cancels its `mousedown`, so tapping it leaves focus (and the keyboard) in the box. And the box is
disabled while sending, which blurs it; the composer's `sending` ref makes that blur skip
`stopTypingAfterTap`, so a send slower than the 300 ms fallback doesn't end the typing view. The
flag then ends only through the success path above.

- **The page crosses `md`** (rotation, resize): `useTypingViewport` clears it, so a desktop-width
  page never loses its header.
- **Unmount:** both the composer and the shell clear it, so leaving a conversation never strands a
  headerless page.

`ThreadPanel` keeps the log pinned to the newest message when it shrinks: a `ResizeObserver` on
the log scrolls to the bottom if the reader was already at the bottom (`pinned`). Desktop is
untouched: nothing sets the flag at `md` and up.

The **safety note** on phones shows pinned when a conversation opens (`ThreadPanel` or
`NewConversationPanel`) and hides on the first focus of the message box, for the rest of that
visit: it does not return on blur, after Send or on the next tap. Each panel holds the dismissal in
state, and opening the conversation again remounts the panel (`ThreadPanel` is keyed by thread
id), so the note shows again. A conversation with no message box (paused, blocked, deleted user)
never hides it. On `md` and up it stays pinned as before.

## Decisions that can look like bugs

- **A conversation row appears only with the first message.** Opening `/messages/new` never
  creates one.
- **Non-participants and admins get 404** on `/messages/[id]`. Admin access is the separate,
  logged `/admin/conversations/[id]`.
- **Deleted other participant:** the thread stays readable; the composer is replaced by "This
  account was deleted" and sending is refused. A **banned** other participant gets the generic
  "You can't reply to this conversation".
- **Paging:** a thread loads the latest 100 messages; "Load earlier messages" fetches 100 more.
  The inbox shows the 100 most recent conversations, with no pagination.
- **Sending marks the conversation read for the sender.**
- **`clock_timestamp()` instead of `now()`** (see Rules).
- **Length is validated in UTF-16 units** (Zod `.max(2000)`), which is never looser than the
  database `char_length` check (code points), so a valid body can never fail the constraint. A
  message of emoji can therefore be shorter than 2,000 characters on screen.
- **Realtime is best-effort** (see Realtime). A failed broadcast is reported to Sentry and never
  fails a send; without the publishable key the browser relies on refetch on focus.
- **Messages cannot be edited or deleted** by users.
- **A restricted user still reads their threads and receives messages;** only sending is paused. The
  restriction outranks a block they set, so the composer shows the paused notice, with Unblock still
  available.
- **Links in a cold first message are delivered and flagged,** not held. Emails and phone numbers
  are never flagged.
- **"Message host" is not shown to the listing's owner** (or admins). Signed out, it is Clerk's
  `SignUpButton` in redirect mode, labeled "Sign in to message host" with a lock. For another
  school's student it is a disabled button with a lock; `startConversation` still refuses them.
- **The local Clerk domain is committed** in `supabase/config.toml` (`[auth.third_party.clerk]`).
  It is the dev instance's public Frontend API domain, not a secret.
- **E2E uses two real Clerk test users** (`E2E_CLERK_USER_EMAIL`, `E2E_CLERK_USER2_EMAIL`). The
  listing is seeded and approved by SQL, as in earlier plans.

## Known issues

- **A visible open thread still gets two RSC payloads per resync.** `ResyncRefresher` sends one,
  and the thread's mark-read (`markReadAction`) sends a second because it calls
  `revalidatePath('/messages', 'layout')`, which re-renders the current route in the action
  response. Mark-read needs that revalidation so the inbox drops the unread dot.
