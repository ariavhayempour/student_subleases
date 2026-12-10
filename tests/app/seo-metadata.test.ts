import { describe, expect, it, vi } from 'vitest';
import { APP_NAME } from '@/lib/app-config';
import { BASE_OPEN_GRAPH, HOME_TITLE, homeDescription, schoolDescription } from '@/lib/seo';
import { listActiveSchools } from '@/server/services/schools';
import { withRollback } from '../helpers/db';
import { createSchool } from '../helpers/fixtures';

// Page modules import Clerk, next/font, and components that only run inside Next.
vi.mock('next/font/google', () => ({
  Bricolage_Grotesque: () => ({ variable: 'bricolage' }),
  Geist_Mono: () => ({ variable: 'geist-mono' }),
  Gochi_Hand: () => ({ variable: 'gochi-hand' }),
  Hanken_Grotesk: () => ({ variable: 'hanken' }),
}));
vi.mock('@clerk/nextjs', () => ({
  ClerkProvider: () => null,
  SignIn: () => null,
  SignUp: () => null,
}));
vi.mock('@clerk/ui/themes', () => ({ shadcn: {} }));
vi.mock('@/app/_components/messaging-provider', () => ({ MessagingProvider: () => null }));
vi.mock('@/app/_components/site-header', () => ({ SiteHeader: () => null }));
vi.mock('@/app/_components/site-footer', () => ({ SiteFooter: () => null }));
vi.mock('@/app/_components/school-theme', () => ({ SchoolThemeProvider: () => null }));
vi.mock('@/server/auth/get-actor', () => ({ getActor: vi.fn() }));
vi.mock('@/app/[school]/_components/browse-filters', () => ({ BrowseFilters: () => null }));
vi.mock('@/app/[school]/_components/browse-view', () => ({ BrowseView: () => null }));
vi.mock('@/app/contact/contact-form', () => ({ ContactForm: () => null }));

describe('noindex pages', () => {
  it.each([
    ['sign-in', () => import('@/app/sign-in/[[...sign-in]]/page'), 'Sign in'],
    ['sign-up', () => import('@/app/sign-up/[[...sign-up]]/page'), 'Sign up'],
    ['onboarding', () => import('@/app/onboarding/page'), 'Welcome'],
  ])('%s is noindex', async (_name, load, title) => {
    const { metadata } = await load();
    expect(metadata.title).toBe(title);
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });
});

describe('share metadata', () => {
  it('root layout sets the large card and base Open Graph', async () => {
    const { metadata } = await import('@/app/layout');
    expect(metadata.twitter).toEqual({ card: 'summary_large_image' });
    expect(metadata.openGraph).toMatchObject({ ...BASE_OPEN_GRAPH, title: APP_NAME });
  });

  it('home metadata lists the active schools', async () => {
    const { generateMetadata } = await import('@/app/page');
    const metadata = await generateMetadata();
    const names = (await listActiveSchools()).map((s) => s.shortName);
    expect(metadata.title).toEqual({ absolute: HOME_TITLE });
    expect(metadata.description).toBe(homeDescription(names));
    expect(metadata.openGraph).toMatchObject({
      ...BASE_OPEN_GRAPH,
      title: HOME_TITLE,
      description: homeDescription(names),
      url: '/',
    });
    expect(metadata.alternates?.canonical).toBe('/');
  });
});

describe('school page metadata', () => {
  it('describes the school and sets its Open Graph', async () => {
    await withRollback(async () => {
      const school = await createSchool({
        shortName: 'TS',
        city: 'Madison, WI',
        campusName: 'Bascom Hill',
      });
      const { generateMetadata } = await import('@/app/[school]/page');
      const metadata = await generateMetadata({
        params: Promise.resolve({ school: school.slug }),
        searchParams: Promise.resolve({}),
      });
      expect(metadata.description).toBe(schoolDescription(school));
      expect(metadata.openGraph).toEqual({
        ...BASE_OPEN_GRAPH,
        title: `Subleases near ${school.name}`,
        description: schoolDescription(school),
        url: `/${school.slug}`,
      });
    });
  });
});
