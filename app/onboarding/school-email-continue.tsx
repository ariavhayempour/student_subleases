'use client';

import { Check } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { schoolThemeStyle } from '@/lib/school-theme';
import type { SchoolSummary } from '@/server/services/schools';
import { completeOnboardingAction } from './actions';

type Props = { school: SchoolSummary; email: string; returnPath: string | null };

// One click turns the verified school email into the home school; failures stay visible here.
export function SchoolEmailContinue({ school, email, returnPath }: Props) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onContinue() {
    setPending(true);
    setError(null);
    const result = await completeOnboardingAction(returnPath, true);
    // Success redirects, so only a failed result returns here.
    if (!result.ok) {
      setError(result.error.message);
      setPending(false);
    }
  }

  return (
    <div className="mt-2 max-w-136">
      <h2 className="font-display text-[22px] leading-tight font-extrabold tracking-[-0.01em] text-ink">
        You&apos;re already verified
      </h2>
      <p className="mt-1.5 max-w-[60ch] text-ink-2">
        You signed up with a school email, so there&apos;s nothing to confirm.
      </p>
      <div
        style={schoolThemeStyle(school.theme)}
        className="mt-4 max-w-104 overflow-hidden rounded-md border-[1.5px] border-line-2 bg-white"
      >
        <span
          aria-hidden="true"
          className="packing-tape flex h-13 items-center bg-school px-5 font-display text-[21px] font-extrabold tracking-[0.04em] whitespace-nowrap text-school-secondary uppercase"
        >
          {school.shortName}
        </span>
        <div className="grid gap-0.5 px-5 pt-3.5 pb-4">
          <span className="font-bold text-ink">{school.name}</span>
          {(school.city || school.campusName) && (
            <span className="text-sm text-ink-2">
              {[school.city, `Near ${school.campusName}`].filter(Boolean).join(' · ')}
            </span>
          )}
          <span className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-ok">
            <Check aria-hidden="true" className="size-4" strokeWidth={2.6} />
            {email}, verified
          </span>
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm font-medium text-bad">
          {error}
        </p>
      )}
      <div className="mt-6">
        <Button type="button" variant="ink" size="lg" disabled={pending} onClick={onContinue}>
          Continue with {email} ({school.shortName})
        </Button>
      </div>
    </div>
  );
}
