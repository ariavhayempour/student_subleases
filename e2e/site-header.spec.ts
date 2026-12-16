import { setupClerkTestingToken } from '@clerk/testing/playwright';
import { expect, test, type Page } from '@playwright/test';
import { prepareHost } from './helpers/listings';
import { adminUserEmail, signInTestUser } from './helpers/sign-in';

const LINKS = ['Post a listing', 'Saved', 'My listings', 'Settings'];

test.beforeEach(async ({ page }) => {
  await setupClerkTestingToken({ page });
});

test('signed-in header fits a phone and collapses links into a menu', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await signInTestUser(page);
  await page.goto('/');

  const header = page.getByRole('banner');
  await expect(header.getByRole('link', { name: /^Messages/ })).toBeVisible();
  await expect(header.getByRole('button', { name: 'Account menu' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

  await header.locator('summary').click();
  for (const name of LINKS) {
    await expect(header.getByRole('link', { name, exact: true })).toBeVisible();
  }

  await header.getByRole('link', { name: 'Saved', exact: true }).click();
  await expect(page).toHaveURL(/\/me\/favorites$/);
  await expect(header.getByRole('link', { name: 'Settings', exact: true })).toBeHidden();
  await expect(header.locator('details')).not.toHaveAttribute('open', /.*/);
});

test('signed-in header shows links inline on desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signInTestUser(page);
  await page.goto('/');

  const header = page.getByRole('banner');
  for (const name of LINKS) {
    await expect(header.getByRole('link', { name, exact: true })).toBeVisible();
  }
  await expect(header.locator('summary')).toBeHidden();
});

test('signed-out header between sm and md repeats nothing', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 900 });
  await page.goto('/about');

  const header = page.getByRole('banner');
  await expect(header.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await expect(header.getByRole('link', { name: 'FAQ', exact: true })).toBeVisible();

  await header.locator('summary').click();
  const panel = header.locator('details > div');
  for (const name of ['Home', 'Browse schools', 'How it works']) {
    await expect(panel.getByRole('link', { name, exact: true })).toBeVisible();
  }
  await expect(panel.getByRole('link', { name: 'FAQ', exact: true })).toBeHidden();
  await expect(panel.getByRole('button', { name: 'Sign in' })).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(700);
});

test('signed-out header shows every link inline on desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/about');

  const header = page.getByRole('banner');
  await expect(header.locator('summary')).toBeHidden();
  for (const name of ['Home', 'Browse schools', 'How it works', 'FAQ']) {
    await expect(header.getByRole('link', { name, exact: true })).toBeVisible();
  }
  await expect(header.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await expect(header.getByRole('button', { name: 'Create free account' })).toBeVisible();
});

// The wordmark must fit inside its link and end before the nav starts.
async function expectHeaderFits(page: Page): Promise<void> {
  const layout = await page.evaluate(() => {
    const header = document.querySelector('[data-site-header]')!;
    const brand = header.querySelector('a')!;
    const nav = header.querySelector('nav')!;
    return {
      overflow: brand.scrollWidth - brand.clientWidth,
      gap: nav.getBoundingClientRect().left - brand.getBoundingClientRect().right,
    };
  });
  expect(layout.overflow, 'wordmark spills out of its link').toBeLessThanOrEqual(0);
  expect(layout.gap, 'brand runs into the nav').toBeGreaterThanOrEqual(0);
}

for (const width of [768, 900]) {
  test(`signed-out header fits at ${width}px with the rest in the menu`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/about');
    const header = page.getByRole('banner');
    await expectHeaderFits(page);
    await expect(header.getByRole('button', { name: 'Sign in' })).toBeVisible();
    await expect(header.getByRole('link', { name: 'Home', exact: true })).toBeHidden();

    await header.locator('summary').click();
    const panel = header.locator('details > div');
    for (const name of ['Home', 'Browse schools', 'How it works']) {
      await expect(panel.getByRole('link', { name, exact: true })).toBeVisible();
    }
    await expect(panel.getByRole('link', { name: 'FAQ', exact: true })).toBeHidden();
    await expect(panel.getByRole('button', { name: 'Sign in' })).toBeHidden();
  });

  test(`signed-in header fits at ${width}px with the rest in the menu`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await signInTestUser(page);
    await page.goto('/about');
    const header = page.getByRole('banner');
    await expectHeaderFits(page);
    // The closed menu's links are hidden, so this is the inline button.
    await expect(header.getByRole('link', { name: 'Post a listing', exact: true })).toBeVisible();

    await header.locator('summary').click();
    const panel = header.locator('details > div');
    for (const name of LINKS.filter((name) => name !== 'Post a listing')) {
      await expect(panel.getByRole('link', { name, exact: true })).toBeVisible();
    }
    await expect(panel.getByRole('link', { name: 'Post a listing', exact: true })).toBeHidden();
  });
}

test('the admin header fits at 1024px and shows the school tag from 1280px', async ({ page }) => {
  test.skip(!adminUserEmail && !process.env.CI, 'E2E_CLERK_ADMIN_EMAIL not set');
  const id = await signInTestUser(page, adminUserEmail);
  await prepareHost(id, 'uw-madison');
  const tag = page.getByRole('banner').getByText(/^UW.Madison$/);

  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto('/about');
  await expect(page.getByRole('banner').getByRole('link', { name: 'Admin' })).toBeVisible();
  await expectHeaderFits(page);
  await expect(tag).toBeHidden();

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(tag).toBeVisible();
  await expectHeaderFits(page);
});
