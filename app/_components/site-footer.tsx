'use client';

import { AppLink } from '@/app/_components/app-link';
import { usePathname } from 'next/navigation';

const FOOTER_LINKS = [
  { href: '/schools', label: 'Schools' },
  { href: '/about', label: 'About' },
  { href: '/terms', label: 'Terms' },
  { href: '/privacy', label: 'Privacy' },
  { href: '/contact', label: 'Contact' },
] as const;

// The bottom of the board's aluminum frame.
export function SiteFooter() {
  // The messages screen fills the viewport below the header; a footer would make it scroll.
  const pathname = usePathname();
  if (pathname === '/messages' || pathname.startsWith('/messages/')) return null;
  return (
    <footer className="alu mt-auto border-t border-alu-edge">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-6 text-sm text-ink sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-6 lg:px-8">
        <p>Not affiliated with any university.</p>
        <nav aria-label="Footer">
          <ul className="flex flex-wrap gap-x-5 gap-y-1 font-semibold sm:justify-end">
            {FOOTER_LINKS.map((link) => (
              <li key={link.href}>
                <AppLink href={link.href} className="text-ink no-underline hover:underline">
                  {link.label}
                </AppLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  );
}
