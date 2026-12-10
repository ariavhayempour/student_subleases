import { clerkMiddleware } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { PATHNAME_HEADER } from '@/lib/request-headers';

export default clerkMiddleware(
  (_auth, req) => {
    const headers = new Headers(req.headers);
    headers.set(PATHNAME_HEADER, req.nextUrl.pathname);
    return NextResponse.next({ request: { headers } });
  },
  { signInUrl: '/sign-in', signUpUrl: '/sign-up' },
);

export const config = {
  matcher: [
    // Skip static assets and routes that never read auth; a missing /x.png still needs Clerk for the 404.
    '/((?!_next/|_vercel/|landing/|favicon\\.ico|icon\\.svg|opengraph-image\\.jpg|apple-icon|robots\\.txt$|sitemap\\.xml$|api/cron/|api/webhooks/).*)',
    '/(api(?!/cron/|/webhooks/)|trpc)(.*)',
    '/__clerk/:path*',
  ],
};
