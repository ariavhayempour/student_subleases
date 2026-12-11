import Link from 'next/link';
import { cn } from '@/lib/utils';

type SegmentedLinksProps = {
  label: string;
  options: { key: string; label: string; href: string }[];
  current: string | null; // null when no option applies, e.g. a custom date range
};

export function SegmentedLinks({ label, options, current }: SegmentedLinksProps) {
  return (
    <nav aria-label={label} className="inline-flex overflow-hidden rounded-md border border-line-2">
      {options.map((option) => {
        const active = option.key === current;
        return (
          <Link
            key={option.key}
            href={option.href}
            prefetch={false}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'border-line-2 bg-background px-3.5 py-2 text-[13px] font-semibold text-ink no-underline [&+a]:border-l',
              active ? 'bg-ink text-white' : 'hover:bg-surface-2',
            )}
          >
            {option.label}
          </Link>
        );
      })}
    </nav>
  );
}
