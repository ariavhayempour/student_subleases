import { House, SearchX } from 'lucide-react';
import type { Metadata } from 'next';
import { AppLink } from '@/app/_components/app-link';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { BoardBand, BoardWork } from '@/app/_components/board-band';
import { JsonLd } from '@/app/_components/json-ld';
import { cachedActiveSchoolBySlug, cachedActiveSchools } from '@/app/_lib/cached-schools';
import { orNotFound } from '@/app/_lib/guards';
import { buttonVariants } from '@/components/ui/button';
import { BASE_OPEN_GRAPH, breadcrumbJsonLd, schoolDescription } from '@/lib/seo';
import { siteUrl } from '@/lib/site-url';
import { todayIso } from '@/lib/term-timeline';
import {
  hasActiveFilters,
  parseSearchParams,
  toSearchParams,
  type RawSearchParams,
} from '@/lib/validation/search';
import { getActor } from '@/server/auth/get-actor';
import { schoolBrand } from '@/server/services/schools';
import { searchListings, searchMapPins } from '@/server/services/search';
import { getOnboardingState, getSchoolEmail } from '@/server/services/users';
import { ActiveFilters } from './_components/active-filters';
import { BrowseFilterBar } from './_components/browse-filter-bar';
import { BrowseFilters } from './_components/browse-filters';
import { BrowseView } from './_components/browse-view';
import { SchoolSwitcher } from './_components/school-switcher';

type SchoolPageProps = {
  params: Promise<{ school: string }>;
  searchParams: Promise<RawSearchParams>;
};

export async function generateMetadata({ params }: SchoolPageProps): Promise<Metadata> {
  const school = await orNotFound(cachedActiveSchoolBySlug((await params).school));
  const description = schoolDescription(school);
  return {
    title: `Subleases near ${school.name}`,
    description,
    alternates: { canonical: `/${school.slug}` },
    openGraph: {
      ...BASE_OPEN_GRAPH,
      title: `Subleases near ${school.name}`,
      description,
      url: `/${school.slug}`,
    },
  };
}

export default async function SchoolPage({ params, searchParams }: SchoolPageProps) {
  const [school, raw, actor] = await Promise.all([
    params.then(({ school: slug }) => orNotFound(cachedActiveSchoolBySlug(slug))),
    searchParams,
    getActor(),
  ]);
  // Students are locked to their home school; only admins browse the others.
  if (actor.kind === 'user' && !actor.isAdmin) {
    const { homeSchoolSlug } = await getOnboardingState(actor);
    if (homeSchoolSlug && homeSchoolSlug !== school.slug) redirect(`/${homeSchoolSlug}`);
  }
  const schoolEmail = raw.welcome && actor.kind === 'user' ? await getSchoolEmail(actor) : null;
  const switchable = actor.kind === 'user' && actor.isAdmin ? await cachedActiveSchools() : null;
  const filters = parseSearchParams(raw);
  const query = toSearchParams(filters).toString();
  const [results, pins] = await Promise.all([
    searchListings(actor, { schoolId: school.id, filters }),
    searchMapPins(actor, { schoolId: school.id, filters }),
  ]);

  const brand = schoolBrand(school);
  const empty = hasActiveFilters(filters) ? (
    <EmptyState
      icon={<SearchX aria-hidden="true" className="size-6" />}
      title="No listings match these filters."
      body="Try a wider price range, different dates, or fewer amenities."
      action={
        <AppLink href={`/${school.slug}`} className={buttonVariants({ variant: 'outline' })}>
          Clear filters
        </AppLink>
      }
    />
  ) : (
    <EmptyState
      icon={<House aria-hidden="true" className="size-6" />}
      title={`No listings near ${school.name} yet.`}
      body={`Leaving ${brand.campusName} for a semester or the summer? Yours could be the first.`}
      action={
        <AppLink href="/listings/new" className={buttonVariants()}>
          Post a listing
        </AppLink>
      }
    />
  );

  return (
    <main className="flex w-full flex-1 flex-col">
      <JsonLd data={breadcrumbJsonLd(siteUrl(), school)} />
      <BoardBand
        title={`Places near ${brand.campusName}`}
        accessibleTitle={`Subleases near ${school.name}`}
        description={
          brand.city
            ? `Student subleases in ${brand.city}.`
            : `Student subleases near ${brand.campusName}.`
        }
        // Students are locked to one school; visitors can pick another.
        back={actor.kind !== 'user' ? { href: '/schools', label: 'All schools' } : undefined}
        school={brand}
      >
        {schoolEmail && (
          <p className="mt-2 text-[15.5px] font-semibold text-ink">
            You&apos;re in. This is your home school, set from {schoolEmail}.
          </p>
        )}
      </BoardBand>
      <BoardWork bare>
        <BrowseFilterBar>
          <div className="mx-auto w-full max-w-7xl px-4 py-3 sm:px-6 sm:py-4 lg:px-8">
            {switchable && (
              <div className="mb-3 flex justify-end">
                <SchoolSwitcher current={school.slug} schools={switchable} />
              </div>
            )}
            <BrowseFilters key={query} schoolSlug={school.slug} filters={filters} />
          </div>
        </BrowseFilterBar>
        <div className="mx-auto w-full max-w-7xl px-4 pt-5 pb-12 sm:px-6 sm:pt-6 lg:px-8">
          <ActiveFilters schoolSlug={school.slug} filters={filters} />
          <p
            className="mt-4 font-display text-[20px] font-extrabold tracking-[-0.01em] text-ink first:mt-0 sm:text-[22px]"
            aria-live="polite"
          >
            <span>
              {results.total} listing{results.total === 1 ? '' : 's'}
            </span>{' '}
            <span className="font-sans text-[15px] font-medium tracking-normal text-ink-2">
              near {brand.campusName}
            </span>
          </p>
          <BrowseView
            school={{
              id: school.id,
              slug: school.slug,
              campus: school.campusLocation,
              campusName: brand.campusName,
              timelineStart: todayIso(),
              zoom: school.defaultMapZoom,
            }}
            filters={filters}
            query={query}
            results={results}
            pins={pins}
            signedIn={actor.kind === 'user'}
            empty={empty}
          />
        </div>
      </BoardWork>
    </main>
  );
}

type EmptyStateProps = { icon: ReactNode; title: string; body: string; action: ReactNode };

function EmptyState({ icon, title, body, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center rounded-md border border-line bg-surface-2 px-6 py-14 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-school-tint text-school">
        {icon}
      </span>
      <p className="board-display mt-4 text-[1.5rem] text-balance">{title}</p>
      <p className="mt-2 max-w-sm text-sm text-ink-2">{body}</p>
      <div className="mt-5">{action}</div>
    </div>
  );
}
