'use client';

import { actionErrorMessage, GENERIC_FAILURE } from '@/app/_lib/action-message';
import { Check, KeyRound } from 'lucide-react';
import { useEffect, useRef, useState, useTransition } from 'react';
import { setUnitSharedAction } from '../actions';
import { useRefreshAfter } from './use-refresh-after';

type UnitShareControlProps = {
  conversationId: string;
  otherName: string;
  shared: boolean;
};

export function UnitShareControl({ conversationId, otherName, shared }: UnitShareControlProps) {
  const refreshAfter = useRefreshAfter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const button = useRef<HTMLButtonElement>(null);
  const expected = useRef<boolean | null>(null);

  // The toggle swaps one button for another, so focus the new one once it is enabled.
  useEffect(() => {
    if (pending || expected.current !== shared) return;
    expected.current = null;
    button.current?.focus();
    setAnnouncement(
      shared
        ? `Unit number shared with ${otherName}`
        : `Unit number no longer shared with ${otherName}`,
    );
  }, [pending, shared, otherName]);

  function toggle() {
    setError(null);
    startTransition(async () => {
      const result = await refreshAfter(() => setUnitSharedAction(conversationId, !shared)).catch(
        () => null,
      );
      if (result?.ok) expected.current = !shared;
      else setError(actionErrorMessage(result, GENERIC_FAILURE));
    });
  }

  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
      {shared ? (
        <>
          <span className="inline-flex min-h-6 items-center gap-1.5 rounded-full bg-ok-bg px-2.5 py-0.5 text-[12.5px] leading-snug font-bold text-ok">
            <Check aria-hidden="true" className="size-3.5 shrink-0" />
            Unit number shared with {otherName}
          </span>
          <button
            ref={button}
            type="button"
            onClick={toggle}
            disabled={pending}
            aria-label={`Stop sharing unit number with ${otherName}`}
            className="rounded px-1 py-0.5 text-[12.5px] font-semibold whitespace-nowrap text-ink-2 underline decoration-line-2 underline-offset-[3px] hover:text-ink hover:decoration-ink-3 focus-visible:ring-3 focus-visible:ring-school/20 focus-visible:outline-none disabled:opacity-60"
          >
            Stop sharing
          </button>
        </>
      ) : (
        <>
          <button
            ref={button}
            type="button"
            onClick={toggle}
            disabled={pending}
            className="inline-flex min-h-[30px] items-center gap-1.5 rounded-[5px] border-[1.5px] border-school-link bg-white px-[11px] py-1 text-left text-[13px] leading-snug font-bold text-school-link transition-colors hover:border-school hover:bg-school hover:text-on-school focus-visible:ring-3 focus-visible:ring-school/20 focus-visible:outline-none disabled:opacity-60"
          >
            <KeyRound aria-hidden="true" className="size-3.5 shrink-0" />
            Share unit number with {otherName}
          </button>
          <span className="text-xs text-ink-3">Only you can see the unit now.</span>
        </>
      )}
      <span role="status" className="sr-only">
        {announcement}
      </span>
      {error && (
        <p role="alert" className="w-full text-xs text-bad">
          {error}
        </p>
      )}
    </div>
  );
}
