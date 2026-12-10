# Storage (Supabase)

For Storage, only `server/storage/client.ts` imports `@supabase/supabase-js` (Realtime uses it
separately in `server/realtime/publish.ts` and `app/_lib/realtime-client.ts`). It uses
`NEXT_PUBLIC_SUPABASE_URL` + `SUPABASE_SECRET_KEY` (server only, `storageEnv()` in `lib/env.ts`).
The URL variable is public but is also read server-side here.

## Buckets

| Bucket           | Public | Limit | Types           | Path pattern                              |
| ---------------- | ------ | ----- | --------------- | ----------------------------------------- |
| `uploads`        | no     | 10 MB | JPEG, PNG, WebP | `listings/{userId}/{uuid}.{ext}`          |
| `listing-photos` | yes    | 5 MB  | WebP            | `{listingId}/{uuid}-{thumb,gallery}.webp` |

`uploads` holds raw browser uploads; `listing-photos` holds the processed thumbnail and gallery
images.

The buckets enforce size and type (signed upload URLs cannot). Local buckets are declared in
`supabase/config.toml` and seeded by `pnpm db:start` (`supabase seed buckets --local`; see
`testing.md`). Staging and production buckets are created in the dashboard with the same
settings.

## Photo flow

1. `requestPhotoUploads` signs one upload URL per file (20 per user per hour, counted at
   issuance); the browser PUTs the raw file.
2. On save, `processListingUploads` checks every path is under `listings/{actorId}/` and exists,
   checks the real format with `sharp`, and writes a 640×480 thumbnail and a ≤1600px gallery
   image as WebP. `sharp` drops EXIF (including GPS) by default; `rotate()` applies orientation
   first.
   - **Pixel cap (decompression bombs):** a photo over 40 megapixels (`MAX_PHOTO_PIXELS` in
     `server/services/photos.ts`, width × height from the header) is rejected with "Photos must
     be under 40 megapixels" before decoding. The decoding pipeline is also built with
     `limitInputPixels` set to the same constant. The header read itself disables the limit,
     because sharp would otherwise fail it as an unreadable file and show the wrong message.
3. After the database commit, raw uploads are deleted (and, on edit, removed photos). These
   deletes are best-effort and reported to Sentry; a storage failure never fails a committed
   save. If the save fails, the processed files are deleted instead (the raw uploads stay so the
   user can retry).
4. Leftovers (failed deletes, including a deleted user's photos, and abandoned uploads) are
   removed by the daily cleanup cron (see Cleanup).

Photo URLs are public but unguessable. Pages render them with the global
`images: { unoptimized: true }` in `next.config.ts` (photos are pre-sized WebP, so no Vercel image
quota is used).

## Cleanup

`GET /api/cron/cleanup` runs `sweepStaleStorage` (`server/services/storage-cleanup.ts`) once a day,
alongside `purgeExpiredRateLimits` (rate-limit counters older than 24 hours; see `rate-limits.md`).
Neither failure skips the other; the first failure is rethrown so Sentry sees it.
It answers `{ uploadsRemoved, photosRemoved, rateLimitRowsDeleted }`.
`vercel.json` schedules it at `0 9 * * *` (UTC; Hobby crons fire at an imprecise time within that
hour). Vercel sends `Authorization: Bearer <CRON_SECRET>`; `isCronAuthorized` (`lib/cron-auth.ts`)
compares it in constant time and the route answers 401 when it does not match or `CRON_SECRET` is
unset.

The sweep only touches objects older than 24 hours (`STALE_AFTER_MS`). That grace period protects
raw uploads the user has not saved yet and processed photos written by a save that has not
committed its `listing_photos` rows yet.

Stale objects are found with **one database query per bucket** against Supabase Storage's
object index, `storage.objects`, not by listing folders through the Storage API (which took two
API calls plus a query per folder and grew with every user and listing). Deletes still go through
the Storage API (`removeObjects`, batches of 100), because deleting `storage.objects` rows directly
would leave the files behind.

- **Raw uploads:** every object in `uploads` under `listings/` older than 24 hours is removed.
  A successful save deletes its uploads right away, so anything left is abandoned or a failed
  delete.
- **Processed photos:** a stale `listing-photos` object is removed unless its base path (the name
  without `-thumb.webp` / `-gallery.webp`) is in `listing_photos.storage_path` (a `NOT EXISTS`
  subquery). Stale files without either suffix are always removed. Deleted listings (and so
  deleted users) lose their rows by cascade, so their photos go on the next run.
- **Per-run cap:** each bucket's query returns at most `MAX_REMOVALS_PER_RUN` (5,000) paths,
  oldest first, so one run stays well inside the function timeout; any excess goes the next day.

**About `storage.objects`:** the service declares it as a read-only Drizzle table with only the
long-standing core columns (`bucket_id`, `name`, `created_at`); it is not in
`server/db/schema`, so drizzle-kit never migrates it. The server's `postgres` role can read it and
bypasses its row-level security, on hosted Supabase as locally. Newer Storage versions add
versioning columns (`archived_at`, `is_delete_marker`); the query ignores them because neither
bucket is versioned. If the sweep ever fails with a permission or missing-column error, Storage's
schema changed: check the columns in the Supabase SQL editor.

`sweepStaleStorage({ now, scope })` takes an optional clock and a `scope` of `userIds` and
`listingIds` (the second path segment of an upload, the first of a photo). Without a scope it
sweeps both buckets; tests pass a scope holding only their own ids, because other test runs share
the local buckets. `tests/services/storage-cleanup-unscoped.test.ts` covers the unscoped query with
`removeObjects` mocked, so it records deletes instead of making them.

The route does not catch storage errors: the request fails, Sentry records the error, and the next
day's run retries whatever was left.
