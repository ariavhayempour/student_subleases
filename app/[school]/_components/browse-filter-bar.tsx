'use client';

import { useEffect, useRef, type ReactNode } from 'react';

// Publishes the sticky bar's live height so the sticky map can sit just below it.
export function BrowseFilterBar({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const bar = ref.current;
    if (!bar) return;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => {
      root.style.setProperty('--browse-bar-h', `${bar.offsetHeight}px`);
    });
    observer.observe(bar);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--browse-bar-h');
    };
  }, []);

  return (
    <div ref={ref} className="z-20 border-b border-line bg-white md:sticky md:top-0">
      {children}
    </div>
  );
}
