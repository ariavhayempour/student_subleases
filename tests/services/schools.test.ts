import { describe, expect, it } from 'vitest';
import { rootDb } from '@/server/db/client';
import { schools } from '@/server/db/schema';
import { isReservedSlug } from '@/lib/reserved-slugs';
import { NotFound } from '@/server/services/errors';
import { NEUTRAL_THEME } from '@/lib/school-theme';
import {
  getActiveSchoolBySlug,
  listActiveSchools,
  listSignUpSchools,
} from '@/server/services/schools';
import { withRollback } from '../helpers/db';
import { createSchool } from '../helpers/fixtures';

describe('schools service', () => {
  it('seeds the schools with their timezones', async () => {
    const rows = await rootDb().select().from(schools);
    const bySlug = Object.fromEntries(rows.map((row) => [row.slug, row.timezone]));
    expect(bySlug).toMatchObject({
      'uw-madison': 'America/Chicago',
      umich: 'America/Detroit',
      ucla: 'America/Los_Angeles',
      sdsu: 'America/Los_Angeles',
      uiuc: 'America/Chicago',
    });
  });

  it('never stores a reserved slug', async () => {
    const rows = await rootDb().select({ slug: schools.slug }).from(schools);
    for (const { slug } of rows) expect(isReservedSlug(slug)).toBe(false);
  });

  it('lists only active schools, UW–Madison first, then by name', () =>
    withRollback(async () => {
      await createSchool({ name: 'AAA Closed University', isActive: false });
      const list = await listActiveSchools();
      expect(list.map((school) => school.slug)).toEqual(
        expect.arrayContaining(['uw-madison', 'umich', 'ucla', 'sdsu', 'uiuc']),
      );
      expect(list.some((school) => school.name === 'AAA Closed University')).toBe(false);
      expect(list[0]?.slug).toBe('uw-madison');
      const rest = list.slice(1).map((school) => school.name);
      expect(rest).toEqual([...rest].sort((a, b) => a.localeCompare(b)));
    }));

  it('sorts UIUC between UCLA and Michigan', async () => {
    const slugs = (await listActiveSchools()).map((school) => school.slug);
    expect(slugs.indexOf('uiuc')).toBeGreaterThan(slugs.indexOf('ucla'));
    expect(slugs.indexOf('uiuc')).toBeLessThan(slugs.indexOf('umich'));
  });

  it('finds an active school by slug', async () => {
    const school = await getActiveSchoolBySlug('uw-madison');
    expect(school.name).toBe('University of Wisconsin–Madison');
    expect(school.campusLocation.lat).toBeCloseTo(43.0753, 4);
  });

  it('places UIUC on the Quad', async () => {
    const school = await getActiveSchoolBySlug('uiuc');
    expect(school.campusLocation.lat).toBeCloseTo(40.1075, 4);
    expect(school.campusLocation.lng).toBeCloseTo(-88.2272, 4);
  });

  it('throws NotFound for unknown or inactive slugs', () =>
    withRollback(async () => {
      const closed = await createSchool({ isActive: false });
      await expect(getActiveSchoolBySlug('nope')).rejects.toBeInstanceOf(NotFound);
      await expect(getActiveSchoolBySlug(closed.slug)).rejects.toBeInstanceOf(NotFound);
    }));

  it('brands the launch schools with their colors and campus names', async () => {
    const bySlug = Object.fromEntries((await listActiveSchools()).map((s) => [s.slug, s]));
    expect(bySlug.umich).toMatchObject({
      shortName: 'Michigan',
      campusName: 'the Diag',
      theme: { primary: '#00274C', secondary: '#FFCB05' },
    });
    expect(bySlug['uw-madison'].theme.primary).toBe('#C5050C');
    expect(bySlug.ucla.theme.highlight).toBe('#FFD100');
    expect(bySlug.sdsu).toMatchObject({
      shortName: 'SDSU',
      campusName: 'Hepner Hall',
      theme: { primary: '#A6192E', highlight: '#000000' },
    });
    expect(bySlug.uiuc).toMatchObject({ shortName: 'UIUC', campusName: 'the Quad' });
    expect(bySlug.uiuc.theme).toEqual({
      primary: '#13294B',
      primaryDeep: '#0B1A33',
      onPrimary: '#FFFFFF',
      secondary: '#FF5F05',
      onSecondary: '#13294B',
      highlight: '#FF5F05',
      onHighlight: '#13294B',
      tint: '#EEF1F6',
      link: '#1D58A7',
    });
  });

  it('falls back to the full name and neutral colors for an unbranded school', () =>
    withRollback(async () => {
      const plain = await createSchool({ name: 'AAA Plain University' });
      const school = (await listActiveSchools()).find((s) => s.id === plain.id);
      expect(school).toMatchObject({ shortName: 'AAA Plain University', theme: NEUTRAL_THEME });
    }));

  it('falls back to neutral colors when a stored theme is malformed', () =>
    withRollback(async () => {
      const bad = await createSchool({ theme: { primary: 'red' } as never });
      const school = (await listActiveSchools()).find((s) => s.id === bad.id);
      expect(school?.theme).toEqual(NEUTRAL_THEME);
    }));

  it('lists the sign-up schools with their sorted domains, skipping schools without any', () =>
    withRollback(async () => {
      await createSchool({ name: 'No Domains University' });
      const list = await listSignUpSchools();
      expect(list.map((school) => school.slug)).toEqual(
        expect.arrayContaining(['uw-madison', 'umich', 'ucla', 'sdsu', 'uiuc']),
      );
      expect(list.some((school) => school.name === 'No Domains University')).toBe(false);
      expect(list.find((school) => school.slug === 'ucla')?.domains).toEqual([
        'g.ucla.edu',
        'ucla.edu',
      ]);
      expect(list[0]?.slug).toBe('uw-madison');
    }));
});
