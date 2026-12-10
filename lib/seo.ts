import { APP_NAME } from '@/lib/app-config';

export type SeoSchool = {
  name: string;
  shortName: string | null;
  city: string | null;
  campusName: string | null;
};

export type JsonLd = { [key: string]: unknown };

export const HOME_TITLE = `${APP_NAME}: find or post a sublet near campus`;

export const BASE_OPEN_GRAPH = {
  siteName: APP_NAME,
  type: 'website',
  locale: 'en_US',
} as const;

export function schoolDescription(school: SeoSchool): string {
  const label = school.shortName ?? school.name;
  const place = `${school.campusName ?? 'campus'}${school.city ? ` in ${school.city}` : ''}`;
  return `Student subleases near ${label}: apartments, houses, and rooms near ${place}, posted by ${label} students. Free to browse and post.`;
}

function listNames(names: readonly string[]): string {
  if (names.length === 0) return 'campus';
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  if (names.length <= 4) return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
  return `${names.slice(0, 3).join(', ')}, and more`;
}

export function homeDescription(shortNames: readonly string[]): string {
  return `Student subleases near ${listNames(shortNames)}. Students sublease their own apartments, houses, and rooms to other students. Always free.`;
}

// Escape < so a value can never close the surrounding script tag.
export function serializeJsonLd(data: JsonLd): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

export function homeJsonLd(origin: string): JsonLd {
  const home = `${origin}/`;
  const organizationId = `${origin}/#organization`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': organizationId,
        name: APP_NAME,
        url: home,
        logo: `${origin}/apple-icon.png`,
      },
      {
        '@type': 'WebSite',
        '@id': `${origin}/#website`,
        name: APP_NAME,
        url: home,
        publisher: { '@id': organizationId },
      },
    ],
  };
}

export function breadcrumbJsonLd(origin: string, school: { slug: string; name: string }): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
      { '@type': 'ListItem', position: 2, name: 'Schools', item: `${origin}/schools` },
      { '@type': 'ListItem', position: 3, name: school.name, item: `${origin}/${school.slug}` },
    ],
  };
}
