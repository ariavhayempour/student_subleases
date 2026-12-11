import type { Metadata } from 'next';
import { AuthShell } from '@/app/_components/auth-shell';
import { cachedActiveSchools } from '@/app/_lib/cached-schools';
import { safeReturnPath } from '@/lib/return-path';
import { listSignUpSchools } from '@/server/services/schools';
import { SignUpForm } from './sign-up-form';

export const metadata: Metadata = {
  title: 'Sign up',
  robots: { index: false, follow: false },
};

export default async function SignUpPage({ searchParams }: PageProps<'/sign-up/[[...sign-up]]'>) {
  // Clerk's redirect_url (set by sign-up buttons) is where a new student lands once verified.
  const returnPath = safeReturnPath((await searchParams).redirect_url);
  const [activeSchools, signUpSchools] = await Promise.all([
    cachedActiveSchools(),
    listSignUpSchools(),
  ]);
  return (
    <AuthShell heading="Find your next place." schools={activeSchools}>
      <SignUpForm schools={signUpSchools} returnPath={returnPath} />
    </AuthShell>
  );
}
