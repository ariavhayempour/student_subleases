import * as Sentry from '@sentry/nextjs';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { BoardBand, BoardWork } from '@/app/_components/board-band';
import { cachedActiveSchools } from '@/app/_lib/cached-schools';
import { requireSignedIn } from '@/app/_lib/guards';
import { APP_NAME } from '@/lib/app-config';
import { safeReturnPath } from '@/lib/return-path';
import {
  findVerifiedSchoolEmail,
  isSchoolEmailKeyTaken,
  type SchoolEmailMatch,
} from '@/server/services/school-email';
import { getOnboardingState } from '@/server/services/users';
import { OnboardingForm } from './onboarding-form';
import { SchoolEmailContinue } from './school-email-continue';
import { SchoolEmailMissing, type SchoolEmailProblem } from './school-email-missing';

export const metadata: Metadata = {
  title: 'Welcome',
  robots: { index: false, follow: false },
};

export default async function OnboardingPage({ searchParams }: PageProps<'/onboarding'>) {
  const actor = await requireSignedIn();
  const returnPath = safeReturnPath((await searchParams).next);
  const state = await getOnboardingState(actor);
  if (!state.needsOnboarding && state.homeSchoolSlug) {
    redirect(returnPath ?? `/${state.homeSchoolSlug}`);
  }
  const schools = await cachedActiveSchools();

  if (state.mode === 'school-email') {
    let match: SchoolEmailMatch | null = null;
    let problem: SchoolEmailProblem = 'missing';
    try {
      match = await findVerifiedSchoolEmail(actor.userId);
      if (match && (await isSchoolEmailKeyTaken(match.key, actor.userId))) {
        match = null;
        problem = 'taken';
      }
    } catch (error) {
      Sentry.captureException(error);
      match = null;
      problem = 'lookup-failed';
    }
    const school = match && schools.find((s) => s.id === match.schoolId);
    return (
      <main className="flex flex-1 flex-col">
        <BoardBand
          title={`Welcome to ${APP_NAME}`}
          description="Confirm your school to get started."
        />
        <BoardWork>
          {match && school ? (
            <SchoolEmailContinue school={school} email={match.email} returnPath={returnPath} />
          ) : (
            <SchoolEmailMissing problem={problem} />
          )}
        </BoardWork>
      </main>
    );
  }

  return (
    <main className="flex flex-1 flex-col">
      <BoardBand
        title={`Welcome to ${APP_NAME}`}
        description={
          <>
            Pick your school to see subleases near campus. This is your home school: you&apos;ll see
            its listings and colors, and it can&apos;t be changed later.
          </>
        }
      />
      <BoardWork>
        <OnboardingForm schools={schools} returnPath={returnPath} />
      </BoardWork>
    </main>
  );
}
