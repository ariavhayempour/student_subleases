import { describe, expect, it } from 'vitest';
import {
  emailDomain,
  hasPlusTag,
  isClerkTestKey,
  matchSchoolDomain,
  schoolEmailKey,
} from '@/lib/school-email';

const DOMAINS = ['wisc.edu', 'ucla.edu', 'g.ucla.edu'];

describe('emailDomain', () => {
  it('lowercases and trims', () => {
    expect(emailDomain(' Jane@WISC.EDU ')).toBe('wisc.edu');
  });

  it('is null without a local part or domain', () => {
    expect(emailDomain('jane')).toBeNull();
    expect(emailDomain('@wisc.edu')).toBeNull();
    expect(emailDomain('jane@')).toBeNull();
  });

  it('uses the part after the last @', () => {
    expect(emailDomain('a@b@wisc.edu')).toBe('wisc.edu');
  });
});

describe('matchSchoolDomain', () => {
  it('matches exact domains and subdomains', () => {
    expect(matchSchoolDomain('jane@wisc.edu', DOMAINS)).toBe('wisc.edu');
    expect(matchSchoolDomain('jane@cs.wisc.edu', DOMAINS)).toBe('wisc.edu');
    expect(matchSchoolDomain('JANE@UCLA.EDU', DOMAINS)).toBe('ucla.edu');
  });

  it('rejects lookalike domains', () => {
    expect(matchSchoolDomain('jane@notwisc.edu', DOMAINS)).toBeNull();
    expect(matchSchoolDomain('jane@wisc.edu.evil.com', DOMAINS)).toBeNull();
  });

  it('prefers the longest match', () => {
    expect(matchSchoolDomain('jane@g.ucla.edu', DOMAINS)).toBe('g.ucla.edu');
  });
});

describe('schoolEmailKey', () => {
  it('lowercases and strips the plus tag', () => {
    expect(schoolEmailKey('Jane+1@Wisc.edu')).toBe('jane@wisc.edu');
    expect(schoolEmailKey('jane+a+b@wisc.edu')).toBe('jane@wisc.edu');
  });

  it('folds aliased domains onto one mailbox, exact match only', () => {
    expect(schoolEmailKey('Jane+1@G.UCLA.edu')).toBe('jane@ucla.edu');
    expect(schoolEmailKey('jane@ucla.edu')).toBe('jane@ucla.edu');
    expect(schoolEmailKey('jane@cs.wisc.edu')).toBe('jane@cs.wisc.edu');
  });
});

describe('hasPlusTag', () => {
  it('flags plus tags', () => {
    expect(hasPlusTag('jane+1@wisc.edu', false)).toBe(true);
    expect(hasPlusTag('jane@wisc.edu', false)).toBe(false);
  });

  it('allows a trailing +clerk_test only when enabled', () => {
    expect(hasPlusTag('e2e-x+clerk_test@wisc.edu', true)).toBe(false);
    expect(hasPlusTag('e2e-x+clerk_test@wisc.edu', false)).toBe(true);
  });
});

describe('isClerkTestKey', () => {
  it('detects test publishable keys', () => {
    expect(isClerkTestKey('pk_test_abc')).toBe(true);
    expect(isClerkTestKey('pk_live_abc')).toBe(false);
    expect(isClerkTestKey(undefined)).toBe(false);
  });
});
