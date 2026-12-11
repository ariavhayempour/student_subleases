import { describe, expect, it } from 'vitest';
import { APP_NAME } from '@/lib/app-config';
import { emailSchoolState, signUpDetailsSchema } from '@/lib/validation/sign-up';

const DOMAINS = ['wisc.edu', 'umich.edu', 'ucla.edu', 'g.ucla.edu', 'sdsu.edu', 'illinois.edu'];

const VALID = {
  firstName: 'Jane',
  lastName: 'Rivera',
  email: 'jane@wisc.edu',
  password: 'correct-horse-battery',
  legalAccepted: true,
};

function emailErrors(email: string, allowClerkTestTag = false): string[] {
  const result = signUpDetailsSchema(DOMAINS, allowClerkTestTag).safeParse({ ...VALID, email });
  if (result.success) return [];
  return result.error.issues.filter((i) => i.path[0] === 'email').map((i) => i.message);
}

describe('signUpDetailsSchema', () => {
  it('accepts a school email with names, a password, and consent', () => {
    const result = signUpDetailsSchema(DOMAINS, false).safeParse(VALID);
    expect(result.success).toBe(true);
    expect(result.data?.email).toBe('jane@wisc.edu');
  });

  it('normalizes the email before matching', () => {
    const result = signUpDetailsSchema(DOMAINS, false).safeParse({
      ...VALID,
      email: ' Jane@CS.WISC.EDU ',
    });
    expect(result.data?.email).toBe('jane@cs.wisc.edu');
  });

  it('refuses a domain no school uses', () => {
    expect(emailErrors('jane@gmail.com')).toEqual([`Your school isn't on ${APP_NAME} yet.`]);
  });

  it('refuses a +tag on a school email', () => {
    expect(emailErrors('jane+1@wisc.edu')).toEqual(['Use your school email without a +tag']);
  });

  it('allows the Clerk test tag only with a test key', () => {
    expect(emailErrors('e2e-a+clerk_test@wisc.edu', true)).toEqual([]);
    expect(emailErrors('e2e-a+clerk_test@wisc.edu', false)).toEqual([
      'Use your school email without a +tag',
    ]);
  });

  it('refuses a sign-up without consent', () => {
    const result = signUpDetailsSchema(DOMAINS, false).safeParse({
      ...VALID,
      legalAccepted: false,
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path[0])).toEqual(['legalAccepted']);
  });

  it('requires both names and a password', () => {
    const result = signUpDetailsSchema(DOMAINS, false).safeParse({
      ...VALID,
      firstName: ' ',
      lastName: '',
      password: '',
    });
    expect(result.error?.issues.map((i) => i.path[0]).sort()).toEqual([
      'firstName',
      'lastName',
      'password',
    ]);
  });
});

describe('emailSchoolState', () => {
  const schools = [
    { slug: 'uw-madison', domains: ['wisc.edu'] },
    { slug: 'ucla', domains: ['g.ucla.edu', 'ucla.edu'] },
  ];

  it('waits until a whole domain is typed', () => {
    expect(emailSchoolState('jane', schools)).toEqual({ state: 'incomplete' });
    expect(emailSchoolState('jane@wisc', schools)).toEqual({ state: 'incomplete' });
  });

  it('matches the school that owns the domain', () => {
    expect(emailSchoolState('jane@wisc.edu', schools)).toEqual({
      state: 'match',
      school: schools[0],
    });
    expect(emailSchoolState('bruin@g.ucla.edu', schools)).toEqual({
      state: 'match',
      school: schools[1],
    });
  });

  it('flags a whole domain no school uses', () => {
    expect(emailSchoolState('jane@gmail.com', schools)).toEqual({ state: 'unserved' });
  });
});
