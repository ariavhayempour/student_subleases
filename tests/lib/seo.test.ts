import { describe, expect, it } from 'vitest';
import { APP_NAME } from '@/lib/app-config';
import {
  BASE_OPEN_GRAPH,
  HOME_TITLE,
  breadcrumbJsonLd,
  homeDescription,
  homeJsonLd,
  schoolDescription,
  serializeJsonLd,
} from '@/lib/seo';

const ucla = {
  name: 'University of California, Los Angeles',
  shortName: 'UCLA',
  city: 'Los Angeles, CA',
  campusName: 'Royce Quad',
};

describe('seo', () => {
  it('exposes the home title and base open graph', () => {
    expect(HOME_TITLE).toBe(`${APP_NAME}: find or post a sublet near campus`);
    expect(BASE_OPEN_GRAPH).toEqual({ siteName: APP_NAME, type: 'website', locale: 'en_US' });
  });

  it('builds the school description', () => {
    expect(schoolDescription(ucla)).toBe(
      'Student subleases near UCLA: apartments, houses, and rooms near Royce Quad in Los Angeles, CA, posted by UCLA students. Free to browse and post.',
    );
    expect(schoolDescription({ ...ucla, shortName: null, city: null })).toBe(
      'Student subleases near University of California, Los Angeles: apartments, houses, and rooms near Royce Quad, posted by University of California, Los Angeles students. Free to browse and post.',
    );
  });

  it('falls back to near campus without a campus name', () => {
    expect(schoolDescription({ ...ucla, campusName: null })).toContain('near campus');
  });

  it.each([
    [[], 'Student subleases near campus.'],
    [['UCLA'], 'Student subleases near UCLA.'],
    [['UCLA', 'SDSU'], 'Student subleases near UCLA and SDSU.'],
    [['UW–Madison', 'Michigan', 'UCLA'], 'Student subleases near UW–Madison, Michigan, and UCLA.'],
    [
      ['UW–Madison', 'Michigan', 'UCLA', 'SDSU'],
      'Student subleases near UW–Madison, Michigan, UCLA, and SDSU.',
    ],
    [['A', 'B', 'C', 'D', 'E'], 'Student subleases near A, B, C, and more.'],
  ])('home description for %j', (names, opening) => {
    expect(homeDescription(names)).toBe(
      `${opening} Students sublease their own apartments, houses, and rooms to other students. Always free.`,
    );
  });

  it('escapes < so a name cannot close the script tag, and round-trips', () => {
    const data = { name: 'Evil </script><script>alert(1)</script> & "U"' };
    const out = serializeJsonLd(data);
    expect(out).not.toContain('<');
    expect(JSON.parse(out)).toEqual(data);
  });

  it('builds the home graph', () => {
    const graph = homeJsonLd('https://example.com');
    expect(graph['@context']).toBe('https://schema.org');
    expect(graph['@graph']).toEqual([
      {
        '@type': 'Organization',
        '@id': 'https://example.com/#organization',
        name: APP_NAME,
        url: 'https://example.com/',
        logo: 'https://example.com/apple-icon.png',
      },
      {
        '@type': 'WebSite',
        '@id': 'https://example.com/#website',
        name: APP_NAME,
        url: 'https://example.com/',
        publisher: { '@id': 'https://example.com/#organization' },
      },
    ]);
  });

  it('builds the school breadcrumb', () => {
    expect(
      breadcrumbJsonLd('https://example.com', {
        slug: 'ucla',
        name: 'University of California, Los Angeles',
      }),
    ).toEqual({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://example.com/' },
        { '@type': 'ListItem', position: 2, name: 'Schools', item: 'https://example.com/schools' },
        {
          '@type': 'ListItem',
          position: 3,
          name: 'University of California, Los Angeles',
          item: 'https://example.com/ucla',
        },
      ],
    });
  });
});
