import type { CSSProperties } from 'react';
import type { SchoolSummary } from '@/server/services/schools';

const ROTATIONS = [-4, 3, -2, 4.5, -3];
const REPEATS = 6;

// Decorative school tape stuck across the cork, one strip per school; the flyer pins on top.
export function AuthTapeStrips({ schools }: { schools: SchoolSummary[] }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      {schools.map((school, i) => {
        const style = {
          top: `${((i + 0.5) / schools.length) * 100}%`,
          '--rot': `${ROTATIONS[i % ROTATIONS.length]}deg`,
          '--i': i,
          '--seg': school.theme.primary,
          '--seg-mark': school.theme.secondary,
          '--seg-on': school.theme.onPrimary,
        } as CSSProperties;
        return (
          <div
            key={school.slug}
            data-testid="auth-tape-strip"
            style={style}
            className="absolute -left-[12%] w-[124%] -translate-y-1/2 rotate-(--rot)"
          >
            <div
              style={{ animationDelay: 'calc(var(--i) * 120ms + 100ms)' }}
              className="packing-tape tape-unroll flex h-14 items-center gap-7 bg-(--seg) px-7 font-display text-[19px] font-extrabold tracking-[0.04em] whitespace-nowrap text-(--seg-mark) uppercase"
            >
              {Array.from({ length: REPEATS }, (_, n) => (
                <span key={n} className="inline-flex shrink-0 items-center gap-3">
                  {school.shortName}
                  <span className="size-[7px] rounded-full bg-current opacity-90" />
                  <span className="font-sans text-[12.5px] font-bold tracking-[0.08em] text-(--seg-on)">
                    {school.city ?? school.name}
                  </span>
                </span>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
