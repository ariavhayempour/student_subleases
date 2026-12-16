import { Show, SignInButton, SignUpButton } from '@clerk/nextjs';
import { Plus } from 'lucide-react';
import { AppLink } from '@/app/_components/app-link';
import { AccountMenu } from '@/app/_components/account-menu';
import { AdminNavLink } from '@/app/_components/admin-nav-link';
import { HeaderBrand } from '@/app/_components/header-brand';
import { HEADER_LINK, HeaderNavLinks } from '@/app/_components/header-nav';
import { MessagesNavLink } from '@/app/_components/messages-nav-link';
import { SiteHeaderMenu } from '@/app/_components/site-header-menu';
import { Button } from '@/components/ui/button';

const signedOutLink =
  'flex h-10 items-center rounded-[5px] px-2.5 text-[14.5px] font-semibold text-ink no-underline hover:bg-white/35 hover:underline';

// The board's aluminum frame: brand left, navigation and account right.
export function SiteHeader() {
  return (
    <header
      data-site-header
      className="alu relative z-30 border-b border-alu-edge shadow-[0_6px_10px_-6px_rgb(40_20_5/0.45)]"
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:gap-5 sm:px-6 lg:px-8">
        <HeaderBrand />
        <Show when="signed-out">
          <nav className="flex items-center gap-1 sm:gap-2" aria-label="Account">
            <AppLink href="/" className={`${signedOutLink} hidden lg:flex`}>
              Home
            </AppLink>
            <AppLink href="/schools" className={`${signedOutLink} hidden lg:flex`}>
              Browse schools
            </AppLink>
            <AppLink href="/about" className={`${signedOutLink} hidden lg:flex`}>
              How it works
            </AppLink>
            <AppLink href="/#faq" className={`${signedOutLink} hidden sm:flex`}>
              FAQ
            </AppLink>
            <SignInButton>
              <button type="button" className={`${signedOutLink} hidden cursor-pointer sm:flex`}>
                Sign in
              </button>
            </SignInButton>
            <SiteHeaderMenu className="lg:hidden">
              <AppLink href="/">Home</AppLink>
              <AppLink href="/schools">Browse schools</AppLink>
              <AppLink href="/about">How it works</AppLink>
              <AppLink href="/#faq" className="sm:hidden">
                FAQ
              </AppLink>
              <hr className="my-1 border-line sm:hidden" />
              <SignInButton>
                <button type="button" className="sm:hidden">
                  Sign in
                </button>
              </SignInButton>
            </SiteHeaderMenu>
            <SignUpButton>
              <Button variant="ink" className="ml-1 h-10 px-3.5 sm:h-[42px] sm:px-4">
                <span className="sm:hidden">Sign up</span>
                <span className="max-sm:hidden">Create free account</span>
              </Button>
            </SignUpButton>
          </nav>
        </Show>
        <Show when="signed-in">
          <nav className="flex h-full items-stretch gap-0.5" aria-label="Main">
            <div className="hidden items-stretch lg:flex">
              <HeaderNavLinks />
              <AdminNavLink className={HEADER_LINK} />
            </div>
            <MessagesNavLink className={HEADER_LINK} />
            <div className="ml-1 flex items-center gap-2.5 sm:ml-2.5 sm:gap-3">
              <Button asChild variant="ink" className="hidden h-10 md:inline-flex">
                <AppLink href="/listings/new">
                  <Plus aria-hidden="true" />
                  Post a listing
                </AppLink>
              </Button>
              <SiteHeaderMenu className="lg:hidden">
                <AppLink href="/listings/new" className="md:hidden">
                  Post a listing
                </AppLink>
                <HeaderNavLinks variant="menu" />
                <AdminNavLink className="flex items-center gap-1.5 text-ink" />
              </SiteHeaderMenu>
              <AccountMenu />
            </div>
          </nav>
        </Show>
      </div>
    </header>
  );
}
