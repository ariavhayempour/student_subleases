import { AppLink } from '@/app/_components/app-link';
import { schoolThemeStyle } from '@/lib/school-theme';
import { UNSERVED_SCHOOL_MESSAGE } from '@/lib/validation/sign-up';
import type { SignUpSchool } from '@/server/services/schools';

export function SchoolChip({ school }: { school: SignUpSchool }) {
  return (
    <span
      style={schoolThemeStyle(school.theme)}
      className="packing-tape inline-flex h-6 shrink-0 items-center rounded-[3px] bg-school px-2 font-display text-xs font-extrabold tracking-[0.06em] whitespace-nowrap text-school-secondary uppercase shadow-none"
    >
      {school.shortName}
    </span>
  );
}

// What the typed domain means: the home school it sets, or that the school isn't served yet.
export function SchoolMatch({ school }: { school: SignUpSchool | null }) {
  if (!school) {
    return (
      <div className="mt-2.5 rounded-[5px] border-[1.5px] border-bad/30 bg-bad-bg px-3 py-2.5 text-[13.5px] text-ink-2">
        <strong className="block text-sm text-bad">{UNSERVED_SCHOOL_MESSAGE}</strong>
        We add schools one at a time.{' '}
        <AppLink
          href="/contact?topic=add-school"
          className="font-bold text-ink underline underline-offset-3 hover:no-underline"
        >
          Tell us your school
        </AppLink>{' '}
        and we&apos;ll let you know when it&apos;s live.
      </div>
    );
  }
  return (
    <div className="mt-2 flex min-h-[26px] items-center gap-2.5 text-[13.5px] text-ink-2">
      <SchoolChip school={school} />
      <span>
        Your home school will be <b className="whitespace-nowrap text-ink">{school.shortName}</b>.
      </span>
    </div>
  );
}
