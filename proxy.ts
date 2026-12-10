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
    // Skip only real static assets: a missing /x.png still renders the 404 inside the layout, which needs Clerk.
    '/((?!_next/|_vercel/|landing/|favicon\\.ico|icon\\.svg|opengraph-image\\.jpg|apple-icon).*)',
    '/(api|trpc)(.*)',
    '/__clerk/:path*',
  ],
};
