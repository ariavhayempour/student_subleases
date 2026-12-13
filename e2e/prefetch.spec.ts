import { expect, test, type Page, type Request } from '@playwright/test';

// CI serves `pnpm start`; local runs use `pnpm dev`, where Next never prefetches.
test.skip(!process.env.CI, 'Link prefetching runs only in production builds');

const isRsc = (request: Request): boolean => request.headers()['rsc'] === '1';

async function loadHome(page: Page): Promise<Request[]> {
  const rscRequests: Request[] = [];
  page.on('request', (request) => {
    if (isRsc(request)) rscRequests.push(request);
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  // Bring every footer link into view so a viewport prefetch would have fired.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForLoadState('networkidle');
  return rscRequests;
}

const footerLink = (page: Page, name: string) =>
  page.getByRole('contentinfo').getByRole('link', { name });

test('a page load makes no prefetch requests', async ({ page }) => {
  const rscRequests = await loadHome(page);
  expect(rscRequests.map((request) => request.url())).toEqual([]);
});

test('hovering or focusing a link makes no prefetch request', async ({ page }) => {
  const rscRequests = await loadHome(page);
  await footerLink(page, 'About').hover();
  await footerLink(page, 'Terms').focus();
  // A negative check needs a window: intent prefetches fire within milliseconds of the event.
  await page.waitForTimeout(1_000);
  expect(rscRequests.map((request) => request.url())).toEqual([]);
});

test('clicking a link still navigates', async ({ page }) => {
  await loadHome(page);
  await footerLink(page, 'About').click();
  await expect(page).toHaveURL('/about');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});
