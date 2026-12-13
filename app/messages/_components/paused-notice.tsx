import { CirclePause } from 'lucide-react';
import { AppLink } from '@/app/_components/app-link';
import { MESSAGING_PAUSED } from '@/lib/messaging-options';

export function PausedNotice() {
  return (
    <div className="flex gap-3 border-t border-line bg-surface-2 px-5 py-4 text-sm">
      <CirclePause aria-hidden="true" className="mt-0.5 size-[18px] shrink-0 text-warn" />
      <div>
        <p className="text-ink">{MESSAGING_PAUSED}</p>
        <p className="mt-0.5 text-ink-2">
          Think this is a mistake?{' '}
          <AppLink
            href="/contact"
            className="font-semibold text-ink underline decoration-line-2 hover:decoration-ink"
          >
            Contact us
          </AppLink>
        </p>
      </div>
    </div>
  );
}
