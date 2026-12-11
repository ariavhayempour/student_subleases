import { createHash } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { countActiveSchools } from './helpers/browse';

// SHA-256 of the Next.js starter favicon.ico that the pin icon replaced.
const STARTER_FAVICON_SHA256 = '2b8ad2d33455a8f736fc3a8ebf8f0bdea8848ad4c0db48a2833bd0f9cd775932';

test('a visitor lands on the home page and browses a school', async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); // Holds the school tape still.
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Sublet near campus.' })).toBeVisible();
  const ld = await page.locator('script[type="application/ld+json"]').allTextContents();
  expect(ld.join()).toContain('"@type":"Organization"');
  expect(ld.join()).toContain('"@type":"WebSite"');
  await expect(page.locator('link[rel="icon"][type="image/svg+xml"]')).toHaveCount(1);
  const favicon = await request.get('/favicon.ico');
  expect(favicon.status()).toBe(200);
  const faviconBody = await favicon.body();
  expect([...faviconBody.subarray(0, 4)]).toEqual([0, 0, 1, 0]); // ICO magic bytes.
  expect(createHash('sha256').update(faviconBody).digest('hex')).not.toBe(STARTER_FAVICON_SHA256);
  await expect(
    page.getByText(/^Student subleases near campus, posted by the students who live there/),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Create your free account' }).first(),
  ).toHaveAttribute('href', '/sign-up');
  await page
    .getByRole('navigation', { name: 'Schools on Student Subleases' })
    .getByRole('link', { name: /University of Michigan/ })
    .click();
  await expect(page).toHaveURL('/umich');
  await expect(
    page.getByRole('heading', { name: 'Subleases near University of Michigan' }),
  ).toBeVisible();
});

test('the landing search opens a school filtered to the chosen term', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page
    .getByRole('combobox', { name: 'School', exact: true })
    .selectOption({ label: 'Michigan' });
  const when = page.getByRole('combobox', { name: 'When', exact: true });
  const termKey = await when.locator('option').nth(1).getAttribute('value');
  await when.selectOption(termKey ?? '');
  await page.getByRole('button', { name: 'Post or find a place' }).click();
  await expect(page).toHaveURL(/\/umich\?from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}$/);

  await page.goto('/');
  await page
    .getByRole('combobox', { name: 'School', exact: true })
    .selectOption({ label: 'Michigan' });
  await page
    .getByRole('combobox', { name: 'When', exact: true })
    .selectOption({ label: 'Any dates' });
  await page.getByRole('button', { name: 'Post or find a place' }).click();
  await expect(page).toHaveURL('/umich');
});

test('the landing term chart is one color with no school buttons', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const chart = page.locator('figure').filter({ hasText: 'Same months' });
  await expect(
    chart.getByRole('heading', { level: 3, name: 'How the dates line up' }),
  ).toBeVisible();
  await expect(chart.getByRole('button')).toHaveCount(0);
  await expect(page.getByText('See it in your school’s colors')).toHaveCount(0);
  const host = chart.locator('.term-bar-host');
  expect(await host.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
    'rgb(31, 122, 69)',
  );
  // Reduced motion skips the reveal, so the chart must already be drawn in full.
  expect(await host.evaluate((el) => getComputedStyle(el).transform)).toBe('none');
  const mark = chart.getByText('Same months');
  await expect(mark).toBeVisible();
  expect(await mark.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
    'rgb(31, 122, 69)',
  );
});

test('unknown school slugs 404', async ({ page }) => {
  const response = await page.goto('/not-a-school');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});

test('a school page with a query string canonicalizes to the bare school URL', async ({
  page,
  baseURL,
}) => {
  await page.goto('/umich?q=test');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    `${new URL(baseURL ?? 'http://localhost:3000').origin}/umich`,
  );
});

test('a school page carries its breadcrumb and share metadata', async ({ page, baseURL }) => {
  await page.goto('/umich');
  await expect(page.getByText('Student subleases in Ann Arbor, MI.')).toBeVisible();
  const ld = (await page.locator('script[type="application/ld+json"]').allTextContents()).join();
  expect(ld).toContain('"@type":"BreadcrumbList"');
  expect(ld).toContain(`${new URL(baseURL ?? 'http://localhost:3000').origin}/umich`);
  expect(await page.locator('meta[name="description"]').getAttribute('content')).toMatch(
    /^Student subleases near Michigan:/,
  );
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
    'content',
    'Subleases near University of Michigan',
  );
});

test('a school page points its share image at the generated card', async ({ page }) => {
  await page.goto('/umich');
  expect(await page.locator('meta[property="og:image"]').getAttribute('content')).toContain(
    '/umich/opengraph-image',
  );
});

test('the home page share image is served with its alt text', async ({ page, request }) => {
  await page.goto('/');
  const url = await page.locator('meta[property="og:image"]').getAttribute('content');
  expect(url).toBeTruthy();
  const { pathname, search } = new URL(url ?? '');
  const res = await request.get(pathname + search);
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toMatch(/^image\/(png|jpeg)$/);
  await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute('content', /.+/);
});

test('school share images render for active schools and 404 otherwise', async ({ request }) => {
  const card = await request.get('/ucla/opengraph-image');
  expect(card.status()).toBe(200);
  expect(card.headers()['content-type']).toBe('image/png');
  expect((await request.get('/not-a-school/opengraph-image')).status()).toBe(404);
});

test('the sign-in board tapes one hidden strip per active school', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/sign-in');
  const strips = page.getByTestId('auth-tape-strip');
  await expect(strips).toHaveCount(await countActiveSchools());
  await expect(strips.first()).toContainText('UW–Madison');
  await expect(
    page.locator('[aria-hidden="true"]:has([data-testid="auth-tape-strip"])'),
  ).toHaveCount(1);
});
