import type { Metadata } from 'next';
import { SignIn } from '@clerk/nextjs';
import { AuthShell } from '@/app/_components/auth-shell';
import { cachedActiveSchools } from '@/app/_lib/cached-schools';

export const metadata: Metadata = {
  title: 'Sign in',
  robots: { index: false, follow: false },
};

export default async function SignInPage() {
  return (
    <AuthShell heading="Welcome back." schools={await cachedActiveSchools()}>
      <SignIn />
    </AuthShell>
  );
}
