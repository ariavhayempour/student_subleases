'use client';

import { useClerk } from '@clerk/nextjs';
import { AppLink } from '@/app/_components/app-link';
import { Button, buttonVariants } from '@/components/ui/button';

export type SchoolEmailProblem = 'missing' | 'taken' | 'lookup-failed';

const COPY: Record<SchoolEmailProblem, { title: string; body: string }> = {
  missing: {
    title: 'This account needs a school email',
    body: 'Every account is checked against a school email, and this one has none we can use. Sign out and sign up again with your school email, or contact us if you think this is a mistake.',
  },
  taken: {
    title: 'That school email is already on another account.',
    body: 'Each school email can hold one account. Sign out and sign in to that account instead, or contact us if you think this is a mistake.',
  },
  'lookup-failed': {
    title: "We couldn't check your school email",
    body: 'Something went wrong on our side. Try again in a moment.',
  },
};

// Dead end for accounts with no usable school email; a lookup error offers a retry instead.
export function SchoolEmailMissing({ problem }: { problem: SchoolEmailProblem }) {
  const { signOut } = useClerk();
  const lookupFailed = problem === 'lookup-failed';
  return (
    <div className="mt-2 max-w-136">
      <h2 className="font-display text-[22px] leading-tight font-extrabold tracking-[-0.01em] text-ink">
        {COPY[problem].title}
      </h2>
      <p className="mt-1.5 max-w-[60ch] text-ink-2">{COPY[problem].body}</p>
      <div className="mt-6 flex flex-wrap items-center gap-4">
        {lookupFailed && (
          <AppLink href="/onboarding" className={buttonVariants({ variant: 'ink', size: 'lg' })}>
            Try again
          </AppLink>
        )}
        <Button
          type="button"
          variant={lookupFailed ? 'outline' : 'ink'}
          size="lg"
          onClick={() => void signOut({ redirectUrl: '/' })}
        >
          Sign out
        </Button>
        <AppLink
          href="/contact"
          className="text-sm font-bold text-ink underline underline-offset-3"
        >
          Contact us
        </AppLink>
      </div>
    </div>
  );
}
