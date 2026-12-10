import { and, eq, inArray, like, lt, notExists, or, sql, type SQL } from 'drizzle-orm';
import { pgSchema, text, timestamp } from 'drizzle-orm/pg-core';
import { db } from '@/server/db/client';
import { listingPhotos } from '@/server/db/schema';
import { BUCKETS, type Bucket, removeObjects } from '@/server/storage/client';

// Grace period that protects uploads awaiting a save and photos written mid-save.
export const STALE_AFTER_MS = 24 * 60 * 60 * 1000;
// Bounds one run's Storage deletes; anything left over goes in the next day's run.
export const MAX_REMOVALS_PER_RUN = 5000;

export type CleanupScope = { userIds: string[]; listingIds: string[] };
export type CleanupResult = { uploadsRemoved: number; photosRemoved: number };

const UPLOADS_ROOT = 'listings';
const PHOTO_SUFFIX = '-(thumb|gallery)\\.webp$';

// Supabase Storage's object index (read-only here; only stable core columns). See docs/storage.md.
const storageObjects = pgSchema('storage').table('objects', {
  bucketId: text('bucket_id').notNull(),
  name: text('name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
});

const pathSegment = (index: number): SQL<string> =>
  sql<string>`split_part(${storageObjects.name}, '/', ${index})`;

async function stalePaths(bucket: Bucket, cutoff: Date, filters: (SQL | undefined)[]) {
  const rows = await db()
    .select({ name: storageObjects.name })
    .from(storageObjects)
    .where(
      and(eq(storageObjects.bucketId, bucket), lt(storageObjects.createdAt, cutoff), ...filters),
    )
    .orderBy(storageObjects.createdAt)
    .limit(MAX_REMOVALS_PER_RUN);
  return rows.map((row) => row.name);
}

async function sweepUploads(cutoff: Date, userIds: string[] | undefined): Promise<number> {
  if (userIds?.length === 0) return 0;
  const paths = await stalePaths(BUCKETS.uploads, cutoff, [
    like(storageObjects.name, `${UPLOADS_ROOT}/%`),
    userIds ? inArray(pathSegment(2), userIds) : undefined,
  ]);
  await removeObjects(BUCKETS.uploads, paths);
  return paths.length;
}

async function sweepPhotos(cutoff: Date, listingIds: string[] | undefined): Promise<number> {
  if (listingIds?.length === 0) return 0;
  const basePath = sql`regexp_replace(${storageObjects.name}, ${PHOTO_SUFFIX}, '')`;
  const paths = await stalePaths(BUCKETS.listingPhotos, cutoff, [
    listingIds ? inArray(pathSegment(1), listingIds) : undefined,
    // Files without a photo suffix can never be referenced, so they go too.
    or(
      sql`${storageObjects.name} !~ ${PHOTO_SUFFIX}`,
      notExists(
        db()
          .select({ one: sql`1` })
          .from(listingPhotos)
          .where(eq(listingPhotos.storagePath, basePath)),
      ),
    ),
  ]);
  await removeObjects(BUCKETS.listingPhotos, paths);
  return paths.length;
}

// System operation run by the cron route, which authenticates by shared secret.
export async function sweepStaleStorage(
  options: { now?: Date; scope?: CleanupScope } = {},
): Promise<CleanupResult> {
  const cutoff = new Date((options.now ?? new Date()).getTime() - STALE_AFTER_MS);
  return {
    uploadsRemoved: await sweepUploads(cutoff, options.scope?.userIds),
    photosRemoved: await sweepPhotos(cutoff, options.scope?.listingIds),
  };
}
