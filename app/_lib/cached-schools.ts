import { unstable_cache } from 'next/cache';
import { cache } from 'react';
import {
  getActiveSchoolBySlug,
  listActiveSchools,
  type School,
  type SchoolSummary,
} from '@/server/services/schools';

// Schools change only through migrations; see docs/database.md (School cache) for the trade-offs.
const SCHOOL_CACHE_SECONDS = 600;
const DEPLOYMENT = process.env.VERCEL_DEPLOYMENT_ID ?? 'local';

const listCached = unstable_cache(listActiveSchools, ['active-schools', DEPLOYMENT], {
  revalidate: SCHOOL_CACHE_SECONDS,
});

const bySlugCached = unstable_cache(getActiveSchoolBySlug, ['active-school-by-slug', DEPLOYMENT], {
  revalidate: SCHOOL_CACHE_SECONDS,
});

export const cachedActiveSchools = cache((): Promise<SchoolSummary[]> => listCached());

// Throws NotFound like the service; misses are not cached. The cache stores JSON, so revive the date.
export const cachedActiveSchoolBySlug = cache(async (slug: string): Promise<School> => {
  const school = await bySlugCached(slug);
  return { ...school, createdAt: new Date(school.createdAt) };
});
