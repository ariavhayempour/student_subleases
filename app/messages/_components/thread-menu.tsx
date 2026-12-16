'use client';

import { actionErrorMessage, GENERIC_FAILURE } from '@/app/_lib/action-message';
import { Ban, Flag, MoreHorizontal, UserCheck } from 'lucide-react';
import { useRef, useState, useTransition } from 'react';
import { ReportDialog } from '@/app/_components/report-dialog';
import { blockUserAction, unblockUserAction } from '../actions';
import { useRefreshAfter } from './use-refresh-after';

type ThreadMenuProps = {
  otherUserId: string;
  otherName: string;
  blocked: boolean;
};

export function ThreadMenu({ otherUserId, otherName, blocked }: ThreadMenuProps) {
  const refreshAfter = useRefreshAfter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const menu = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);

  function run() {
    setError(null);
    startTransition(async () => {
      const action = blocked ? unblockUserAction : blockUserAction;
      const result = await refreshAfter(() => action(otherUserId)).catch(() => null);
      if (result?.ok) menu.current?.removeAttribute('open');
      else setError(actionErrorMessage(result, GENERIC_FAILURE));
    });
  }

  return (
    <>
      <details ref={menu} className="relative">
        <summary
          ref={summary}
          className="group grid size-9 cursor-pointer list-none place-items-center rounded-[5px] max-md:-m-1 max-md:size-11 [&::-webkit-details-marker]:hidden"
        >
          <span className="sr-only">Conversation options</span>
          <span className="grid size-9 place-items-center rounded-[5px] border-[1.5px] border-line-2 bg-white text-ink group-hover:border-ink-3 group-hover:bg-surface-2">
            <MoreHorizontal aria-hidden="true" className="size-5" />
          </span>
        </summary>
        <div className="absolute right-0 z-20 mt-1.5 w-52 rounded-[5px] border border-line bg-white p-1.5 shadow-[0_10px_30px_-8px_rgb(40_20_5/0.35)]">
          <button
            type="button"
            onClick={run}
            disabled={pending}
            className="flex w-full items-center gap-2.5 rounded px-2.5 py-2 text-left text-sm text-bad hover:bg-surface-2 disabled:opacity-60"
          >
            {blocked ? (
              <UserCheck aria-hidden="true" className="size-4" />
            ) : (
              <Ban aria-hidden="true" className="size-4" />
            )}
            {blocked ? 'Unblock' : 'Block user'}
          </button>
          <button
            type="button"
            onClick={() => {
              menu.current?.removeAttribute('open');
              setReporting(true);
            }}
            className="flex w-full items-center gap-2.5 rounded px-2.5 py-2 text-left text-sm text-ink hover:bg-surface-2"
          >
            <Flag aria-hidden="true" className="size-4" />
            Report user
          </button>
          {error && (
            <p role="alert" className="px-2.5 py-1 text-xs text-bad">
              {error}
            </p>
          )}
        </div>
      </details>
      <ReportDialog
        open={reporting}
        onClose={() => {
          setReporting(false);
          summary.current?.focus();
        }}
        targetType="user"
        targetId={otherUserId}
        title={`Report ${otherName}`}
      />
    </>
  );
}
