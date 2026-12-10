import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { describe, expect, it } from 'vitest';
import { config } from '@/proxy';

const runsProxy = (url: string) => unstable_doesMiddlewareMatch({ config, url });

describe('proxy matcher', () => {
  // Every path that can render a page (including the 404) needs Clerk's context, or <Show>/auth() throws a 500.
  it('runs on pages and on missing file-like paths that fall through to the 404', () => {
    for (const url of [
      '/',
      '/uw-madison',
      '/uw-madison/listings/abc',
      '/ucla/opengraph-image',
      '/apple-touch-icon.png',
      '/apple-touch-icon-precomposed.png',
      '/logo.png',
      '/iconic-u',
      '/foo.css',
      '/x.png/listings/abc',
      '/robots.txt/x',
      '/sitemap.xml.gz',
      '/api/other',
      '/__clerk/v1/client',
    ]) {
      expect(runsProxy(url), url).toBe(true);
    }
  });

  it('skips real static assets and routes that never read auth', () => {
    for (const url of [
      '/_next/static/chunks/main.js',
      '/_next/image?url=%2Flanding%2Ftile-studio.webp&w=640&q=75',
      '/_vercel/insights/script.js',
      '/landing/tile-studio.webp',
      '/favicon.ico',
      '/apple-icon.png',
      '/icon.svg',
      '/opengraph-image.jpg',
      '/robots.txt',
      '/sitemap.xml',
      '/api/cron/cleanup',
      '/api/webhooks/clerk',
    ]) {
      expect(runsProxy(url), url).toBe(false);
    }
  });
});
