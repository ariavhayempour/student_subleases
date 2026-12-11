// Splits at the last @ so `a@b@wisc.edu` resolves to its real domain.
function splitEmail(email: string): { local: string; domain: string } | null {
  const value = email.trim().toLowerCase();
  const at = value.lastIndexOf('@');
  if (at <= 0 || at === value.length - 1) return null;
  return { local: value.slice(0, at), domain: value.slice(at + 1) };
}

export function emailDomain(email: string): string | null {
  return splitEmail(email)?.domain ?? null;
}

// Returns the longest school domain the email's domain equals or is a subdomain of.
export function matchSchoolDomain(email: string, domains: readonly string[]): string | null {
  const domain = emailDomain(email);
  if (!domain) return null;
  let best: string | null = null;
  for (const candidate of domains) {
    const d = candidate.toLowerCase();
    if (domain === d || domain.endsWith(`.${d}`)) {
      if (!best || d.length > best.length) best = d;
    }
  }
  return best;
}

// Aliased domains deliver to the same mailbox as their target, so they share one key.
export const SCHOOL_EMAIL_DOMAIN_ALIASES: Readonly<Record<string, string>> = {
  'g.ucla.edu': 'ucla.edu',
};

export function schoolEmailKey(email: string): string {
  const parts = splitEmail(email);
  if (!parts) return email.trim().toLowerCase();
  const domain = Object.hasOwn(SCHOOL_EMAIL_DOMAIN_ALIASES, parts.domain)
    ? SCHOOL_EMAIL_DOMAIN_ALIASES[parts.domain]
    : parts.domain;
  return `${parts.local.split('+')[0]}@${domain}`;
}

const CLERK_TEST_TAG = '+clerk_test';

export function hasPlusTag(email: string, allowClerkTestTag: boolean): boolean {
  const parts = splitEmail(email);
  if (!parts) return false;
  let local = parts.local;
  if (allowClerkTestTag && local.endsWith(CLERK_TEST_TAG)) {
    local = local.slice(0, -CLERK_TEST_TAG.length);
  }
  return local.includes('+');
}

export function isClerkTestKey(publishableKey: string | undefined): boolean {
  return publishableKey?.startsWith('pk_test_') ?? false;
}
