'use client';

import { useState, useTransition } from 'react';
import type { ActionResult } from '@/app/_lib/action-result';
import { Button } from '@/components/ui/button';
import { liftRestrictionAction } from '../users/actions';

type RestrictionControlsProps = { userId: string; displayName: string };

export function RestrictionControls({ userId, displayName }: RestrictionControlsProps) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function lift(): void {
    const message = `Lift the messaging restriction on ${displayName}? Reports filed before now will no longer count.`;
    if (!window.confirm(message)) return;
    startTransition(async () => {
      const result: ActionResult<void> = await liftRestrictionAction(userId);
      // The action's revalidatePath re-renders this page without the restriction.
      setError(result.ok ? null : result.error.message);
    });
  }

  return (
    <div className="space-y-2">
      <Button variant="outline" disabled={pending} onClick={lift}>
        Lift restriction
      </Button>
      {error && (
        <p role="alert" className="text-sm text-bad">
          {error}
        </p>
      )}
    </div>
  );
}
