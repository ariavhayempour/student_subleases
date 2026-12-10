import { describe, expect, it } from 'vitest';
import SchoolImage from '@/app/[school]/opengraph-image';
import { createSchool } from '../helpers/fixtures';
import { withRollback } from '../helpers/db';

describe('school share image', () => {
  it('serves a PNG card for an active school with no theme', async () => {
    await withRollback(async () => {
      const school = await createSchool(); // theme is null, so the card uses NEUTRAL_THEME
      const res = await SchoolImage({ params: Promise.resolve({ school: school.slug }) });
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('image/png');
      expect(res.headers.get('cache-control')).toBe(
        'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400',
      );
      const bytes = new Uint8Array(await res.arrayBuffer());
      expect([...bytes.slice(1, 4)]).toEqual([0x50, 0x4e, 0x47]);
    });
  });

  it('serves a PNG card for a long name with no short name', async () => {
    await withRollback(async () => {
      const school = await createSchool({
        name: 'University of California, Los Angeles',
        shortName: null,
        campusName: 'the North Campus Research and Engineering Quadrangle',
        city: 'Los Angeles, CA',
      });
      const res = await SchoolImage({ params: Promise.resolve({ school: school.slug }) });
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('image/png');
    });
  });

  it('404s for an inactive school', async () => {
    await withRollback(async () => {
      const school = await createSchool({ isActive: false });
      const res = await SchoolImage({ params: Promise.resolve({ school: school.slug }) });
      expect(res.status).toBe(404);
    });
  });
});
