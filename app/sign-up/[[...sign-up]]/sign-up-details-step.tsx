'use client';

import { CircleAlert, LoaderCircle } from 'lucide-react';
import { AppLink } from '@/app/_components/app-link';
import { useEffect, useRef } from 'react';
import { useWatch, type UseFormReturn } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { APP_NAME } from '@/lib/app-config';
import {
  emailSchoolState,
  type SignUpDetails,
  type SignUpDetailsInput,
} from '@/lib/validation/sign-up';
import type { SignUpSchool } from '@/server/services/schools';
import { SchoolMatch } from './school-match';

export const EMAIL_TAKEN_ERROR = 'email-taken';

const LABEL = 'block text-sm font-bold text-ink';
const INPUT = 'mt-1.5 h-[46px] font-medium md:text-base';
const ERROR = 'mt-2 flex items-start gap-1.5 text-[13.5px] font-medium text-bad';

export function SignUpDetailsStep({
  form,
  schools,
  signInHref,
  focusHeading,
  onSubmit,
}: {
  form: UseFormReturn<SignUpDetailsInput, unknown, SignUpDetails>;
  schools: SignUpSchool[];
  signInHref: string;
  focusHeading: boolean;
  onSubmit: (values: SignUpDetails) => Promise<void>;
}) {
  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = form;
  const heading = useRef<HTMLHeadingElement>(null);
  const match = emailSchoolState(useWatch({ control, name: 'email' }) ?? '', schools);
  const unserved = match.state === 'unserved';

  useEffect(() => {
    if (focusHeading) heading.current?.focus();
  }, [focusHeading]);

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="w-full max-w-[30rem]" noValidate>
      <h2
        ref={heading}
        tabIndex={-1}
        className="font-display text-[1.75rem] leading-[1.05] font-extrabold tracking-[-0.02em] text-ink outline-none sm:text-[2.1rem]"
      >
        Create your account
      </h2>
      <p className="mt-2 mb-1 text-base text-ink-2">Sign up with your school email.</p>

      <div className="grid grid-cols-2 gap-3">
        <div className="mt-4">
          <label htmlFor="sign-up-first-name" className={LABEL}>
            First name
          </label>
          <Input
            id="sign-up-first-name"
            autoComplete="given-name"
            aria-invalid={Boolean(errors.firstName)}
            aria-describedby={errors.firstName ? 'sign-up-first-name-error' : undefined}
            className={INPUT}
            {...register('firstName')}
          />
          {errors.firstName && (
            <p id="sign-up-first-name-error" className={ERROR}>
              {errors.firstName.message}
            </p>
          )}
        </div>
        <div className="mt-4">
          <label htmlFor="sign-up-last-name" className={LABEL}>
            Last name
          </label>
          <Input
            id="sign-up-last-name"
            autoComplete="family-name"
            aria-invalid={Boolean(errors.lastName)}
            aria-describedby={errors.lastName ? 'sign-up-last-name-error' : undefined}
            className={INPUT}
            {...register('lastName')}
          />
          {errors.lastName && (
            <p id="sign-up-last-name-error" className={ERROR}>
              {errors.lastName.message}
            </p>
          )}
        </div>
      </div>

      <div className="mt-4">
        <label htmlFor="sign-up-email" className={LABEL}>
          School email
        </label>
        <p id="sign-up-email-hint" className="mt-px text-[13px] text-ink-2">
          It sets your home school. Only {APP_NAME} sees it.
        </p>
        <Input
          id="sign-up-email"
          type="email"
          inputMode="email"
          autoComplete="email"
          spellCheck={false}
          placeholder="netid@wisc.edu"
          aria-invalid={unserved || Boolean(errors.email)}
          aria-describedby="sign-up-email-hint sign-up-email-status"
          className={INPUT}
          {...register('email')}
        />
        <div id="sign-up-email-status" aria-live="polite">
          {unserved ? (
            <SchoolMatch school={null} />
          ) : errors.email ? (
            <p className={ERROR}>
              <CircleAlert aria-hidden="true" className="mt-0.5 size-[15px] shrink-0" />
              {errors.email.type === EMAIL_TAKEN_ERROR ? (
                <span>
                  {errors.email.message}{' '}
                  <AppLink href={signInHref} className="font-bold underline underline-offset-3">
                    Sign in instead
                  </AppLink>
                  .
                </span>
              ) : (
                <span>{errors.email.message}</span>
              )}
            </p>
          ) : match.state === 'match' ? (
            <SchoolMatch school={match.school} />
          ) : null}
        </div>
      </div>

      <div className="mt-4">
        <label htmlFor="sign-up-password" className={LABEL}>
          Password
        </label>
        <Input
          id="sign-up-password"
          type="password"
          autoComplete="new-password"
          aria-invalid={Boolean(errors.password)}
          aria-describedby="sign-up-password-status"
          className={INPUT}
          {...register('password')}
        />
        <div id="sign-up-password-status" aria-live="polite">
          {errors.password && (
            <p className={ERROR}>
              <CircleAlert aria-hidden="true" className="mt-0.5 size-[15px] shrink-0" />
              <span>{errors.password.message}</span>
            </p>
          )}
        </div>
      </div>

      <label className="mt-4 flex items-start gap-2.5 text-sm text-ink-2">
        <input
          type="checkbox"
          aria-invalid={Boolean(errors.legalAccepted)}
          aria-describedby={errors.legalAccepted ? 'sign-up-legal-error' : undefined}
          className="mt-px size-[18px] shrink-0 accent-ink"
          {...register('legalAccepted')}
        />
        <span>
          I agree to the{' '}
          <AppLink
            href="/terms"
            target="_blank"
            className="font-bold text-ink underline underline-offset-3 hover:no-underline"
          >
            Terms of Use
          </AppLink>{' '}
          and{' '}
          <AppLink
            href="/privacy"
            target="_blank"
            className="font-bold text-ink underline underline-offset-3 hover:no-underline"
          >
            Privacy Policy
          </AppLink>
        </span>
      </label>
      {errors.legalAccepted && (
        <p id="sign-up-legal-error" className={ERROR}>
          {errors.legalAccepted.message}
        </p>
      )}

      <div id="clerk-captcha" className="mt-4 empty:hidden" />

      {errors.root && (
        <p role="alert" className={`${ERROR} mt-4`}>
          <CircleAlert aria-hidden="true" className="mt-0.5 size-[15px] shrink-0" />
          <span>{errors.root.message}</span>
        </p>
      )}

      <Button
        type="submit"
        variant="ink"
        disabled={unserved || isSubmitting}
        className="mt-[22px] h-[50px] w-full text-[15px]"
      >
        {isSubmitting && <LoaderCircle aria-hidden="true" className="animate-spin" />}
        {isSubmitting ? 'Creating account…' : 'Create account'}
      </Button>
      <p className="mt-5 border-t border-line pt-4 text-[14.5px] text-ink-2">
        Already have an account?{' '}
        <AppLink
          href={signInHref}
          className="font-bold text-ink underline underline-offset-3 hover:no-underline"
        >
          Sign in
        </AppLink>
      </p>
    </form>
  );
}
