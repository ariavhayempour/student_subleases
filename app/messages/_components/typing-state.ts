'use client';

import { useEffect } from 'react';

export const PHONE_QUERY = '(max-width: 47.99rem)';

export function isPhone(): boolean {
  return window.matchMedia(PHONE_QUERY).matches;
}

let cancelPendingStop: (() => void) | null = null;

function clearPendingStop(): void {
  cancelPendingStop?.();
  cancelPendingStop = null;
}

export function startTyping(): void {
  clearPendingStop();
  if (isPhone()) document.documentElement.dataset.typing = '';
}

export function stopTyping(): void {
  clearPendingStop();
  const root = document.documentElement;
  delete root.dataset.typing;
  root.style.removeProperty('--typing-h');
}

// Waits for the tap that blurred the box to land, so the returning header can't move its target.
export function stopTypingAfterTap(): void {
  if (!('typing' in document.documentElement.dataset)) return;
  clearPendingStop();
  const timer = window.setTimeout(stopTyping, 300);
  window.addEventListener('click', stopTyping, { once: true });
  cancelPendingStop = () => {
    window.clearTimeout(timer);
    window.removeEventListener('click', stopTyping);
  };
}

// While typing on a phone, sizes the shell to the area above the keyboard (see docs/messaging.md).
export function useTypingViewport(): void {
  useEffect(() => {
    const root = document.documentElement;
    const viewport = window.visualViewport;
    const phone = window.matchMedia(PHONE_QUERY);

    const sync = () => {
      if (!('typing' in root.dataset) || !viewport) return;
      root.style.setProperty('--typing-h', `${viewport.height}px`);
      window.scrollTo(0, 0);
    };
    const onPhoneChange = () => {
      if (!phone.matches) stopTyping();
    };

    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['data-typing'] });
    viewport?.addEventListener('resize', sync);
    viewport?.addEventListener('scroll', sync);
    phone.addEventListener('change', onPhoneChange);
    return () => {
      observer.disconnect();
      viewport?.removeEventListener('resize', sync);
      viewport?.removeEventListener('scroll', sync);
      phone.removeEventListener('change', onPhoneChange);
      stopTyping();
    };
  }, []);
}
