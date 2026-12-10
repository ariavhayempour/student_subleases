import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { STALE_AFTER_MS, sweepStaleStorage } from '@/server/services/storage-cleanup';
import { BUCKETS, removeObjects, uploadObject } from '@/server/storage/client';
import { withRollback } from '../helpers/db';
import { createSchool, createUser, insertListing, insertPhoto } from '../helpers/fixtures';
import { cleanupStorage, putUpload, testUserId } from '../helpers/photos';

// The unscoped sweep covers every folder, so record its deletes instead of touching other data.
vi.mock('@/server/storage/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/server/storage/client')>();
  return { ...actual, removeObjects: vi.fn(async () => {}) };
});

const later = (): Date => new Date(Date.now() + STALE_AFTER_MS + 60_000);
const owners = { userIds: [] as string[], listingIds: [] as string[] };

afterAll(async () => {
  const { removeObjects: realRemove } =
    await vi.importActual<typeof import('@/server/storage/client')>('@/server/storage/client');
  vi.mocked(removeObjects).mockImplementation(realRemove);
  await cleanupStorage(owners);
});

const removedFrom = (bucket: string): string[] =>
  vi
    .mocked(removeObjects)
    .mock.calls.filter(([name]) => name === bucket)
    .flatMap(([, paths]) => paths);

describe('sweepStaleStorage without a scope', () => {
  it('finds stale uploads and orphaned photos in every folder', () =>
    withRollback(async () => {
      const userId = testUserId();
      owners.userIds.push(userId);
      const upload = await putUpload(userId, Buffer.from('jpeg bytes'));

      const owner = await createUser();
      const school = await createSchool();
      const listing = await insertListing(owner.id, school.id);
      owners.listingIds.push(listing.id);
      const kept = `${listing.id}/${randomUUID()}`;
      const orphan = `${listing.id}/${randomUUID()}`;
      for (const base of [kept, orphan]) {
        await uploadObject(
          BUCKETS.listingPhotos,
          `${base}-thumb.webp`,
          Buffer.from('x'),
          'image/webp',
        );
      }
      await insertPhoto(listing.id, 0, kept);

      await sweepStaleStorage({ now: later() });

      expect(removedFrom(BUCKETS.uploads)).toContain(upload);
      expect(removedFrom(BUCKETS.listingPhotos)).toContain(`${orphan}-thumb.webp`);
      expect(removedFrom(BUCKETS.listingPhotos)).not.toContain(`${kept}-thumb.webp`);
    }));
});
