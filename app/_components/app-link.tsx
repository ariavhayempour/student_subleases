import Link from 'next/link';
import type { ComponentProps } from 'react';

// Never prefetches: each prefetch is a billed function and proxy run; see docs/architecture.md (Links).
export function AppLink(props: Omit<ComponentProps<typeof Link>, 'prefetch'>) {
  return <Link {...props} prefetch={false} />;
}
