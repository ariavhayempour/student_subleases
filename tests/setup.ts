import { afterAll, vi } from 'vitest';
import { closeDb } from '@/server/db/client';

// unstable_cache needs Next's incremental cache, which only exists inside a Next request.
vi.mock('next/cache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/cache')>()),
  unstable_cache: <T>(fn: T): T => fn,
}));

afterAll(async () => {
  await closeDb();
});
