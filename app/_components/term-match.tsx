import { Check } from 'lucide-react';
import { APP_NAME } from '@/lib/app-config';

const TERMS = ['Jan–Apr', 'May–Aug', 'Sep–Dec'];

const ROWS = [
  { who: 'You’re away for an internship', bar: 'term-bar-host' },
  { who: 'A student needs a place for the summer', bar: 'term-bar-guest' },
];

// Illustrative chart pinned to the board: a host away May–Aug and a student who needs those months.
export function TermMatch() {
  return (
    <figure
      data-reveal=""
      className="paper mt-12 max-w-[66rem] px-5 pt-9 pb-6 [--r:0.4deg] sm:px-11 sm:pt-10 sm:pb-8 max-sm:[--r:0deg]"
    >
      <span aria-hidden="true" className="pin pin-red top-3 left-4" />
      <span aria-hidden="true" className="pin pin-blue top-3 right-4" />
      <h3 className="mb-7 font-display text-[19px] font-extrabold sm:text-[22px]">
        How the dates line up
      </h3>
      <div aria-hidden="true" className="grid grid-cols-3 gap-[5px]">
        {TERMS.map((term) => (
          <span
            key={term}
            className="font-display text-[12px] font-extrabold tracking-[0.06em] text-ink-2 uppercase sm:text-[14px]"
          >
            {term}
          </span>
        ))}
      </div>
      <div className="mt-1 grid gap-4">
        {ROWS.map((row) => (
          <div key={row.who} className="mt-2.5">
            <div aria-hidden="true" className="grid grid-cols-3 gap-[5px]">
              <span className="h-8 rounded-[3px] bg-ink/8 sm:h-10" />
              <span className="relative h-8 overflow-hidden rounded-[3px] bg-ink/8 sm:h-10">
                <span className={`term-bar ${row.bar}`} />
              </span>
              <span className="h-8 rounded-[3px] bg-ink/8 sm:h-10" />
            </div>
            <p className="mt-2 text-[14px] text-ink-2 sm:text-[15.5px]">
              <span className="font-semibold text-ink">{row.who}</span>, May through August
            </p>
          </div>
        ))}
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-x-[18px] gap-y-2.5">
        <span className="term-matched inline-flex h-8 items-center gap-[7px] rounded-[3px] bg-term-chart px-3 pb-px font-display text-[16px] font-extrabold tracking-[0.05em] text-white uppercase">
          <Check aria-hidden="true" className="size-4" strokeWidth={3} />
          Same months
        </span>
        <figcaption className="text-[14px] text-ink-2 sm:text-[14.5px]">
          Example. Every listing on {APP_NAME} draws its dates on this same term calendar.
        </figcaption>
      </div>
    </figure>
  );
}
