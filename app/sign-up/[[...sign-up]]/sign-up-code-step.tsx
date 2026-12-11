'use client';

import { Check, CircleAlert, LoaderCircle } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { SignUpSchool } from '@/server/services/schools';
import { SchoolChip } from './school-match';

export type StepError = { field: 'code' | 'root'; message: string };

const RESEND_COOLDOWN_SECONDS = 30;
const CODE_LENGTH = 6;
const ERROR = 'mt-2 flex items-start gap-1.5 text-[13.5px] font-medium text-bad';
const QUIET_BUTTON =
  'text-sm font-bold text-ink underline underline-offset-3 hover:no-underline disabled:cursor-default disabled:text-ink-3 disabled:no-underline';

export function SignUpCodeStep({
  email,
  school,
  focusHeading,
  onVerify,
  onResend,
  onChangeEmail,
}: {
  email: string;
  school: SignUpSchool;
  focusHeading: boolean;
  onVerify: (code: string) => Promise<StepError | null>;
  onResend: () => Promise<StepError | null>;
  onChangeEmail: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const codeInput = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<StepError | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [resent, setResent] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (focusHeading) heading.current?.focus();
  }, [focusHeading]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (verifying) return;
    if (code.length !== CODE_LENGTH) {
      setError({ field: 'code', message: 'Enter the 6-digit code from the email.' });
      return;
    }
    setVerifying(true);
    setError(null);
    setResent(false);
    const failure = await onVerify(code);
    // On success the page navigates away, so the button stays busy.
    if (failure) {
      setError(failure);
      setVerifying(false);
    }
  }

  async function resend() {
    // The resend button disables itself, so keep focus where the new code goes.
    codeInput.current?.focus();
    setError(null);
    setResent(false);
    setCooldown(RESEND_COOLDOWN_SECONDS);
    const failure = await onResend();
    if (failure) {
      setError(failure);
      setCooldown(0);
    } else {
      setResent(true);
    }
  }

  const codeError = error?.field === 'code' ? error.message : null;
  const rootError = error?.field === 'root' ? error.message : null;

  return (
    <form onSubmit={verify} className="w-full max-w-[30rem]" noValidate>
      <h2
        ref={heading}
        tabIndex={-1}
        className="font-display text-[1.75rem] leading-[1.05] font-extrabold tracking-[-0.02em] text-ink outline-none sm:text-[2.1rem]"
      >
        Check your school email
      </h2>
      <p className="mt-2 mb-1 text-base text-ink-2">We sent a 6-digit code to</p>
      <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[14.5px] font-bold break-all text-ink">
        <SchoolChip school={school} />
        <span>{email}</span>
      </p>

      <div className="mt-4">
        <label htmlFor="sign-up-code" className="block text-sm font-bold text-ink">
          Code
        </label>
        <Input
          ref={codeInput}
          id="sign-up-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={CODE_LENGTH}
          placeholder="000000"
          value={code}
          onChange={(event) => {
            setCode(event.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH));
            if (codeError) setError(null);
          }}
          aria-invalid={Boolean(codeError)}
          aria-describedby="sign-up-code-status"
          className="mt-1.5 h-[62px] max-w-[17rem] pl-[18px] font-display text-[28px] leading-none font-bold tracking-[0.42em] tabular-nums placeholder:tracking-[0.42em] placeholder:text-line-2 md:text-[28px]"
        />
        <div id="sign-up-code-status" aria-live="polite">
          {codeError ? (
            <p className={ERROR}>
              <CircleAlert aria-hidden="true" className="mt-0.5 size-[15px] shrink-0" />
              <span>{codeError}</span>
            </p>
          ) : resent ? (
            <p className="mt-2 flex items-start gap-1.5 text-[13.5px] font-semibold text-ok">
              <Check aria-hidden="true" className="mt-0.5 size-[15px] shrink-0" strokeWidth={2.6} />
              <span>New code sent. Earlier codes no longer work.</span>
            </p>
          ) : null}
        </div>
      </div>

      {rootError && (
        <p role="alert" className={`${ERROR} mt-4`}>
          <CircleAlert aria-hidden="true" className="mt-0.5 size-[15px] shrink-0" />
          <span>{rootError}</span>
        </p>
      )}

      <Button
        type="submit"
        variant="ink"
        disabled={verifying}
        className="mt-[22px] h-[50px] w-full text-[15px]"
      >
        {verifying && <LoaderCircle aria-hidden="true" className="animate-spin" />}
        {verifying ? 'Verifying…' : 'Verify and continue'}
      </Button>
      <div className="mt-4 flex flex-wrap gap-x-[22px] gap-y-2">
        <button
          type="button"
          onClick={resend}
          disabled={cooldown > 0 || verifying}
          className={QUIET_BUTTON}
        >
          {cooldown > 0 ? `Resend code in 0:${String(cooldown).padStart(2, '0')}` : 'Resend code'}
        </button>
        <button type="button" onClick={onChangeEmail} disabled={verifying} className={QUIET_BUTTON}>
          Use a different email
        </button>
      </div>
      <p className="mt-5 border-t border-line pt-4 text-[14.5px] text-ink-2">
        It can take a minute to arrive. Check spam if you don&apos;t see it.
      </p>
    </form>
  );
}
