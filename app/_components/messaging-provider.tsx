'use client';

import { useAuth } from '@clerk/nextjs';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { getUnreadCountAction } from '@/app/messages/actions';
import { subscribeToUserChannel } from '@/app/_lib/realtime-client';
import { withUnreadPrefix } from '@/lib/messages';
import type { RealtimeEvent } from '@/lib/messaging-options';

type Messaging = {
  unreadCount: number;
  refreshUnread: () => Promise<void>;
  onEvent: (listener: (event: RealtimeEvent) => void) => () => void;
  onResync: (listener: () => void) => () => void;
};

const MessagingContext = createContext<Messaging | null>(null);

const FOCUS_RESYNC_INTERVAL_MS = 60_000;

export function useMessaging(): Messaging {
  const value = useContext(MessagingContext);
  if (!value) throw new Error('useMessaging must be used inside MessagingProvider');
  return value;
}

function useListeners<T extends unknown[]>() {
  const set = useRef(new Set<(...args: T) => void>());
  const add = useCallback((listener: (...args: T) => void) => {
    set.current.add(listener);
    return () => {
      set.current.delete(listener);
    };
  }, []);
  const emit = useCallback((...args: T) => {
    set.current.forEach((listener) => listener(...args));
  }, []);
  return { add, emit };
}

export function MessagingProvider({ children }: { children: ReactNode }) {
  const { userId, getToken } = useAuth();
  const [counts, setCounts] = useState<{ userId: string | null; value: number }>({
    userId: null,
    value: 0,
  });
  const { add: addEventListener, emit: emitEvent } = useListeners<[RealtimeEvent]>();
  const { add: addResyncListener, emit: emitResync } = useListeners<[]>();
  const getTokenRef = useRef(getToken);
  useEffect(() => {
    getTokenRef.current = getToken;
  });

  const unreadCount = userId && counts.userId === userId ? counts.value : 0;

  const refreshUnread = useCallback(async () => {
    if (!userId) return;
    const value = await getUnreadCountAction().catch(() => null);
    if (value !== null) setCounts({ userId, value });
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    void Promise.resolve().then(refreshUnread);
    let lastResync = 0;
    let missedWhileHidden = false;
    const resync = () => {
      lastResync = Date.now();
      missedWhileHidden = false;
      void refreshUnread();
      emitResync();
    };
    const onFocus = () => {
      const sinceLast = Date.now() - lastResync;
      // focus and visibilitychange fire together on tab return; run one resync.
      if (sinceLast < 1000) return;
      // Live events and rejoins keep the tab current, so a quick return only resyncs if one was missed.
      if (!missedWhileHidden && sinceLast < FOCUS_RESYNC_INTERVAL_MS) return;
      resync();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') onFocus();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisible);
    const unsubscribe = subscribeToUserChannel({
      userId,
      getToken: () => getTokenRef.current(),
      onEvent: (event) => {
        if (document.visibilityState === 'hidden') missedWhileHidden = true;
        emitEvent(event);
        void refreshUnread();
      },
      // Every join, the first included, catches up on events missed before it completed.
      onSubscribed: resync,
    });
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
      unsubscribe?.();
    };
  }, [userId, refreshUnread, emitEvent, emitResync]);

  // Next rewrites <title> on navigation, so re-apply the prefix whenever it changes.
  useEffect(() => {
    const apply = () => {
      const next = withUnreadPrefix(document.title, unreadCount);
      if (next !== document.title) document.title = next;
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [unreadCount]);

  const value = useMemo<Messaging>(
    () => ({ unreadCount, refreshUnread, onEvent: addEventListener, onResync: addResyncListener }),
    [unreadCount, refreshUnread, addEventListener, addResyncListener],
  );
  return <MessagingContext.Provider value={value}>{children}</MessagingContext.Provider>;
}
