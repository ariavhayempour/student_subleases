import { z } from 'zod';
import { APP_NAME } from '@/lib/app-config';
import { emailDomain, hasPlusTag, isClerkTestKey, matchSchoolDomain } from '@/lib/school-email';

export const UNSERVED_SCHOOL_MESSAGE = `Your school isn't on ${APP_NAME} yet.`;
export const PLUS_TAG_MESSAGE = 'Use your school email without a +tag';

const NAME_MAX_LENGTH = 100;
const WHOLE_DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

export type EmailSchoolState<S> =
  { state: 'incomplete' } | { state: 'match'; school: S } | { state: 'unserved' };

// Live check as the student types; "unserved" waits until the domain has a dot-separated suffix.
export function emailSchoolState<S extends { domains: readonly string[] }>(
  email: string,
  schools: readonly S[],
): EmailSchoolState<S> {
  const domain = emailDomain(email);
  if (!domain || !WHOLE_DOMAIN.test(domain)) return { state: 'incomplete' };
  const hit = matchSchoolDomain(
    email,
    schools.flatMap((school) => school.domains),
  );
  const school = hit ? schools.find((s) => s.domains.includes(hit)) : undefined;
  return school ? { state: 'match', school } : { state: 'unserved' };
}

export function signUpDetailsSchema(
  domains: readonly string[],
  allowClerkTestTag: boolean = isClerkTestKey(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY),
) {
  return z.object({
    firstName: z
      .string()
      .trim()
      .min(1, 'Enter your first name')
      .max(NAME_MAX_LENGTH, 'Names can be up to 100 characters'),
    lastName: z
      .string()
      .trim()
      .min(1, 'Enter your last name')
      .max(NAME_MAX_LENGTH, 'Names can be up to 100 characters'),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .pipe(z.email('Enter a valid email address').max(254))
      .superRefine((email, ctx) => {
        if (!matchSchoolDomain(email, domains)) {
          ctx.addIssue({ code: 'custom', message: UNSERVED_SCHOOL_MESSAGE });
        } else if (hasPlusTag(email, allowClerkTestTag)) {
          ctx.addIssue({ code: 'custom', message: PLUS_TAG_MESSAGE });
        }
      }),
    password: z.string().min(1, 'Enter a password'),
    // A boolean in (the checkbox starts unticked), only true out.
    legalAccepted: z
      .boolean()
      .pipe(z.literal(true, { error: 'Agree to the Terms of Use and Privacy Policy to continue' })),
  });
}

export type SignUpDetailsInput = z.input<ReturnType<typeof signUpDetailsSchema>>;
export type SignUpDetails = z.output<ReturnType<typeof signUpDetailsSchema>>;
