'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { SendHorizontal } from 'lucide-react';
import type { ActionResult } from '@/app/_lib/action-result';
import { MESSAGE_MAX_LENGTH } from '@/lib/messaging-options';
import { isPhone, startTyping, stopTyping, stopTypingAfterTap } from './typing-state';

type MessageComposerProps<T> = {
  onSubmit: (body: string) => Promise<ActionResult<T>>;
  onSent: (data: T) => void;
  onFocus?: () => void;
};

export function MessageComposer<T>({ onSubmit, onSent, onFocus }: MessageComposerProps<T>) {
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const refocus = useRef(false);
  const sending = useRef(false);

  // A disabled textarea drops focus, so restore it once enabled, unless focus has moved elsewhere.
  useEffect(() => {
    if (!pending) sending.current = false;
    if (!pending && refocus.current) {
      refocus.current = false;
      const active = document.activeElement;
      if (active === null || active === document.body) textareaRef.current?.focus();
    }
  }, [pending]);

  useEffect(() => stopTyping, []);

  function submit() {
    if (pending) return;
    setError(null);
    refocus.current = true;
    sending.current = true;
    startTransition(async () => {
      try {
        const result = await onSubmit(body);
        if (result.ok) {
          setBody('');
          // On a phone a sent message ends the typing view and closes the keyboard.
          if (isPhone()) {
            refocus.current = false;
            textareaRef.current?.blur();
            stopTyping();
          }
          onSent(result.data);
        } else {
          setError(result.error.fieldErrors?.body?.[0] ?? result.error.message);
        }
      } catch {
        setError('Could not send your message. Try again.');
      }
    });
  }

  return (
    <form
      className="border-t border-line px-3 pt-3 pb-3.5 sm:px-5 sm:pt-3.5 sm:pb-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {error && (
        <p role="alert" className="mb-2 text-sm text-bad">
          {error}
        </p>
      )}
      <div className="flex items-end gap-2.5">
        <label htmlFor="message-body" className="sr-only">
          Message
        </label>
        <textarea
          id="message-body"
          ref={textareaRef}
          value={body}
          rows={2}
          maxLength={MESSAGE_MAX_LENGTH}
          disabled={pending}
          onChange={(event) => setBody(event.target.value)}
          onFocus={() => {
            startTyping();
            onFocus?.();
          }}
          onBlur={() => {
            // Disabling the box mid-send blurs it; only a real blur ends the typing view.
            if (!sending.current) stopTypingAfterTap();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              submit();
            }
          }}
          placeholder="Write a message"
          className="max-h-40 min-h-12 min-w-0 flex-1 resize-none rounded-[5px] border-[1.5px] border-line-2 bg-white px-3 py-2.5 text-base text-ink placeholder:text-ink-3 md:text-[15px] hover:border-ink-3 focus-visible:border-school focus-visible:ring-3 focus-visible:ring-school/20 focus-visible:outline-none disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={pending}
          // On a phone, tapping Send keeps focus (and the keyboard) in the box.
          onMouseDown={(event) => {
            if (isPhone()) event.preventDefault();
          }}
          className="inline-flex h-12 shrink-0 items-center gap-2 rounded-[5px] bg-school px-4 text-[14.5px] font-bold text-on-school transition-colors hover:bg-school-deep disabled:opacity-60 sm:px-5"
        >
          <SendHorizontal aria-hidden="true" className="size-4" />
          Send
        </button>
      </div>
    </form>
  );
}
