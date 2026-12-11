'use client';

import { useSignUp } from '@clerk/nextjs';
import { isClerkAPIResponseError } from '@clerk/nextjs/errors';
import { zodResolver } from '@hookform/resolvers/zod';
import { unstable_rethrow, useRouter } from 'next/navigation';
import { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useForm } from 'react-hook-form';
import { completeOnboardingAction } from '@/app/onboarding/actions';
import { hashReturnPath, onboardingUrl } from '@/lib/return-path';
import {
  emailSchoolState,
  signUpDetailsSchema,
  type SignUpDetails,
  type SignUpDetailsInput,
} from '@/lib/validation/sign-up';
import type { SignUpSchool } from '@/server/services/schools';
import { SignUpCodeStep, type StepError } from './sign-up-code-step';
import { EMAIL_TAKEN_ERROR, SignUpDetailsStep } from './sign-up-details-step';

const GENERIC_ERROR = 'Something went wrong. Try again.';
const GENERIC: StepError = { field: 'root', message: GENERIC_ERROR };

type ClerkIssue = { code: string; message: string; paramName: string | null };

function clerkIssues(error: unknown): ClerkIssue[] {
  if (!isClerkAPIResponseError(error)) return [];
  return error.errors.map((issue) => ({
    code: issue.code,
    message: issue.longMessage ?? issue.message,
    paramName: typeof issue.meta?.paramName === 'string' ? issue.meta.paramName : null,
  }));
}

// The action's redirect rejects its promise with Next's navigation error; the router has it in hand.
function isNextNavigation(error: unknown): boolean {
  try {
    unstable_rethrow(error);
    return false;
  } catch {
    return true;
  }
}

const subscribeToNothing = () => () => {};

function codeIssue(error: unknown): StepError {
  const issue = clerkIssues(error).find(
    (i) =>
      i.paramName === 'code' ||
      i.code === 'form_code_incorrect' ||
      i.code.startsWith('verification_'),
  );
  return issue ? { field: 'code', message: issue.message } : GENERIC;
}

// Two steps on Clerk's sign-up API: details, then the emailed code; the server then sets the school.
export function SignUpForm({
  schools,
  returnPath: queryReturnPath,
}: {
  schools: SignUpSchool[];
  returnPath: string | null;
}) {
  const { signUp } = useSignUp();
  const router = useRouter();
  const finalized = useRef(false);
  const hash = useSyncExternalStore(
    subscribeToNothing,
    () => window.location.hash,
    () => '',
  );
  const returnPath = queryReturnPath ?? hashReturnPath(hash);
  const schema = useMemo(
    () => signUpDetailsSchema(schools.flatMap((school) => school.domains)),
    [schools],
  );
  const form = useForm<SignUpDetailsInput, unknown, SignUpDetails>({
    resolver: zodResolver(schema),
    defaultValues: { firstName: '', lastName: '', email: '', password: '', legalAccepted: false },
  });
  const [sent, setSent] = useState<{ email: string; school: SignUpSchool } | null>(null);
  const [stepChanged, setStepChanged] = useState(false);
  const signInHref = returnPath
    ? `/sign-in?redirect_url=${encodeURIComponent(returnPath)}`
    : '/sign-in';

  async function createAccount(values: SignUpDetails) {
    const match = emailSchoolState(values.email, schools);
    if (match.state !== 'match') return;
    const { error } = await signUp.password({
      emailAddress: values.email,
      password: values.password,
      firstName: values.firstName,
      lastName: values.lastName,
      legalAccepted: true,
    });
    if (error) {
      const issues = clerkIssues(error);
      const password = issues.find((i) => i.paramName === 'password');
      if (issues.some((i) => i.code === 'form_identifier_exists')) {
        form.setError('email', {
          type: EMAIL_TAKEN_ERROR,
          message: 'That email already has an account.',
        });
      } else if (password) {
        form.setError('password', { message: password.message });
      } else {
        form.setError('root', { message: GENERIC_ERROR });
      }
      return;
    }
    const sendResult = await signUp.verifications.sendEmailCode();
    if (sendResult.error) {
      form.setError('root', { message: GENERIC_ERROR });
      return;
    }
    setSent({ email: values.email, school: match.school });
    setStepChanged(true);
  }

  // Returns null while navigating away, so the code step stays busy and can't re-submit.
  async function verify(code: string): Promise<StepError | null> {
    if (!finalized.current) {
      const { error } = await signUp.verifications.verifyEmailCode({ code });
      if (error) return codeIssue(error);
      if (signUp.status !== 'complete') return GENERIC;
      const result = await signUp.finalize();
      if (result.error) return GENERIC;
      finalized.current = true;
    }
    const onboarded = await completeOnboardingAction(returnPath, true).then(
      (result) => result.ok,
      (error: unknown) => isNextNavigation(error),
    );
    // Signed in by now, so a failed onboarding recovers on the onboarding page, not here.
    if (!onboarded) router.replace(onboardingUrl(returnPath));
    return null;
  }

  async function resend(): Promise<StepError | null> {
    const { error } = await signUp.verifications.sendEmailCode();
    return error ? GENERIC : null;
  }

  if (sent) {
    return (
      <SignUpCodeStep
        email={sent.email}
        school={sent.school}
        focusHeading={stepChanged}
        onVerify={verify}
        onResend={resend}
        onChangeEmail={() => setSent(null)}
      />
    );
  }
  return (
    <SignUpDetailsStep
      form={form}
      schools={schools}
      signInHref={signInHref}
      focusHeading={stepChanged}
      onSubmit={createAccount}
    />
  );
}
