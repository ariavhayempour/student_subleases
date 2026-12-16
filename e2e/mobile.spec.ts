import { setupClerkTestingToken } from '@clerk/testing/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { MAX_PHOTOS } from '../lib/listing-options';
import { APP_NAME } from '../lib/app-config';
import { SAFETY_NOTICE } from '../lib/messaging-options';
import { BROWSE_BBOX, removeBrowseHost, seedBrowseListings } from './helpers/browse';
import { prepareHost, removeListings, seedListing } from './helpers/listings';
import { resetMessaging, setMessagingRestricted } from './helpers/messaging';
import { resetUserById } from './helpers/reset-user';
import { signInTestUser, testUserEmail } from './helpers/sign-in';

const PHONE_WIDTH = 375;

let userId = '';

test.afterEach(async () => {
  const owned = userId;
  userId = '';
  const results = await Promise.allSettled([
    owned ? removeListings(owned) : Promise.resolve(),
    owned ? resetMessaging([owned]) : Promise.resolve(),
    removeBrowseHost(),
  ]);
  const failures = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
  if (failures.length > 0) {
    const messages = failures.map((f) =>
      f.reason instanceof Error ? f.reason.message : String(f.reason),
    );
    throw new Error(`cleanup failed: ${messages.join('; ')}`);
  }
});

async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const { scrollWidth, innerWidth, path } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    path: location.pathname,
  }));
  expect(innerWidth, 'phone viewport width').toBe(PHONE_WIDTH);
  expect(scrollWidth, `${path} scrolls sideways`).toBeLessThanOrEqual(innerWidth);
}

async function expectTapArea(locator: Locator): Promise<void> {
  const box = await locator.boundingBox();
  expect(box, 'tap target is on screen').not.toBeNull();
  expect(box!.width, 'tap area width').toBeGreaterThanOrEqual(44);
  expect(box!.height, 'tap area height').toBeGreaterThanOrEqual(44);
}

async function expectFieldsAtLeast16px(page: Page): Promise<void> {
  const small = await page.evaluate(() => {
    const fields = document.querySelectorAll<HTMLElement>(
      'input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file]), select, textarea',
    );
    return [...fields]
      .filter(
        (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden',
      )
      .map((el) => ({
        name:
          el.id ||
          el.getAttribute('name') ||
          el.getAttribute('placeholder') ||
          el.getAttribute('aria-label') ||
          el.outerHTML.slice(0, 80),
        size: parseFloat(getComputedStyle(el).fontSize),
      }))
      .filter((field) => field.size < 16)
      .map((field) => `${field.name} (${field.size}px)`);
  });
  expect(small, `fields under 16px on ${new URL(page.url()).pathname}`).toEqual([]);
}

async function sweep(page: Page, routes: string[]): Promise<void> {
  for (const route of routes) {
    await page.goto(route);
    await page.waitForLoadState('load');
    await expect.soft(async () => expectNoSidewaysScroll(page)).toPass({ timeout: 5_000 });
  }
}

test('public pages never scroll sideways', async ({ page }) => {
  const [listingId] = await seedBrowseListings([
    { title: 'Zebracorn phone studio', rentCents: 90_000 },
  ]);
  await sweep(page, [
    '/',
    '/schools',
    '/uw-madison',
    '/contact',
    '/about',
    '/terms',
    '/privacy',
    '/sign-in',
    '/sign-up',
    `/uw-madison/listings/${listingId}`,
  ]);
});

test('signed-in pages never scroll sideways', async ({ page }) => {
  test.skip(!testUserEmail && !process.env.CI, 'E2E Clerk user not set');
  await setupClerkTestingToken({ page });
  userId = await signInTestUser(page, testUserEmail);
  await prepareHost(userId, 'uw-madison');
  const [browseId] = await seedBrowseListings([
    { title: 'Zebracorn phone message studio', rentCents: 90_000 },
  ]);
  const ownId = await seedListing(userId, 'uw-madison', 'Zebracorn phone edit', {
    withPhoto: true,
  });
  await sweep(page, [
    '/listings/new',
    `/listings/${ownId}/edit`,
    '/messages',
    `/messages/new?listing=${browseId}`,
    '/me/favorites',
    '/me/listings',
    '/settings',
  ]);
  await resetUserById(userId);
  try {
    await sweep(page, ['/onboarding']);
  } finally {
    await prepareHost(userId, 'uw-madison');
  }
});

test('signed-out visitors reach every link from the phone menu', async ({ page }) => {
  await page.goto('/about');
  const header = page.getByRole('banner');
  await expect(header.getByRole('link', { name: `${APP_NAME} home` })).toBeVisible();
  await expect(header.locator('summary')).toBeVisible();
  await expect(header.getByRole('button', { name: 'Sign up' })).toBeVisible();
  const panel = header.locator('details > div');
  await expect(panel).toBeHidden();
  for (const name of ['Sign in', 'FAQ', 'Browse schools', 'How it works']) {
    await expect(header.getByText(name, { exact: true }).filter({ visible: true })).toHaveCount(0);
  }
  await expectNoSidewaysScroll(page);

  await header.locator('summary').click();
  for (const name of ['Home', 'Browse schools', 'How it works', 'FAQ']) {
    await expect(panel.getByRole('link', { name, exact: true })).toBeVisible();
  }
  await expect(panel.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await expectNoSidewaysScroll(page);

  await panel.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/sign-in/);
});

test('photo tiles let the page scroll and keep a 44px Remove', async ({ page }) => {
  test.skip(!testUserEmail && !process.env.CI, 'E2E Clerk user not set');
  await setupClerkTestingToken({ page });
  userId = await signInTestUser(page, testUserEmail);
  await prepareHost(userId, 'uw-madison');
  const ownId = await seedListing(userId, 'uw-madison', 'Zebracorn phone photos', {
    withPhoto: true,
  });
  await page.goto(`/listings/${ownId}/edit`);

  const tile = page.getByRole('button', { name: 'Photo 1. Drag to reorder.' });
  await expect(tile).toBeVisible();
  expect(await tile.evaluate((el) => getComputedStyle(el).touchAction)).not.toBe('none');
  await expectTapArea(page.getByRole('button', { name: 'Remove', exact: true }));
  await expect(
    page.getByText(
      `Up to ${MAX_PHOTOS} JPEG, PNG, or WebP photos, 10 MB each. Drag to reorder (on a phone, press and hold a photo first); the first photo is the cover.`,
      { exact: true },
    ),
  ).toBeVisible();
});

test('the page lets Android shrink for the keyboard', async ({ page }) => {
  await page.goto('/about');
  const content = await page.locator('meta[name="viewport"]').getAttribute('content');
  expect(content).toContain('width=device-width');
  expect(content).toContain('interactive-widget=resizes-content');
});

test.describe('typing in a conversation on a phone', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(!testUserEmail && !process.env.CI, 'E2E Clerk user not set');
    await setupClerkTestingToken({ page });
    userId = await signInTestUser(page, testUserEmail);
    await prepareHost(userId, 'uw-madison');
    const [listingId] = await seedBrowseListings([
      { title: 'Zebracorn phone typing studio', rentCents: 90_000 },
    ]);
    await page.goto(`/messages/new?listing=${listingId}`);
  });

  const box = (page: Page) => page.getByRole('textbox', { name: 'Message' });
  const siteHeader = (page: Page) => page.locator('[data-site-header]');
  const typing = (page: Page) =>
    page.evaluate(() => document.documentElement.hasAttribute('data-typing'));
  const boxFocused = (page: Page) =>
    page.evaluate(() => document.activeElement?.id === 'message-body');

  async function sendFirstMessage(page: Page): Promise<void> {
    await box(page).fill('Is this still available?');
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page).toHaveURL(/\/messages\/[0-9a-f-]{36}$/);
  }

  test('typing hides the site header and sending ends it', async ({ page }) => {
    await box(page).focus();
    expect(await typing(page)).toBe(true);
    await expect(siteHeader(page)).toBeHidden();

    await sendFirstMessage(page);
    await expect.poll(() => typing(page)).toBe(false);
    await expect(siteHeader(page)).toBeVisible();
    expect(await boxFocused(page)).toBe(false);

    await box(page).focus();
    await expect(siteHeader(page)).toBeHidden();
    await expect(page.getByRole('link', { name: 'Back to messages' })).toBeVisible();
    await expect(
      page.getByText('Erin H.', { exact: true }).filter({ visible: true }),
    ).toBeVisible();
    await box(page).blur();
    await expect(siteHeader(page)).toBeVisible();
    await expectNoSidewaysScroll(page);
    await expectTapArea(page.locator('summary').filter({ hasText: 'Conversation options' }));
  });

  test('leaving while typing brings the header back', async ({ page }) => {
    await sendFirstMessage(page);
    await box(page).focus();
    await expect(siteHeader(page)).toBeHidden();
    await page.getByRole('link', { name: 'Back to messages' }).click();
    await expect(page).toHaveURL(/\/messages$/);
    await expect(siteHeader(page)).toBeVisible();
    expect(await typing(page)).toBe(false);
  });

  test('the newest message stays in view when the visible area shrinks', async ({ page }) => {
    await box(page).fill(`Long question about the lease. ${'Is the room still open? '.repeat(40)}`);
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page).toHaveURL(/\/messages\/[0-9a-f-]{36}$/);
    const log = page.getByRole('log', { name: 'Messages' });
    const gapBelow = () =>
      log.evaluate((el) => Math.round(el.scrollHeight - el.scrollTop - el.clientHeight));
    await expect.poll(gapBelow).toBeLessThanOrEqual(1);
    expect(await log.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);

    await page.setViewportSize({ width: 375, height: 480 });
    await expect.poll(gapBelow).toBeLessThanOrEqual(1);
  });

  test('the safety note shows until the first tap, then stays away for that visit', async ({
    page,
  }) => {
    const note = page.getByText(SAFETY_NOTICE);
    await expect(note).toBeVisible();
    await box(page).focus();
    await expect(note).toBeHidden();
    await page.getByText('Say hi to the host').click();
    await expect(note).toBeHidden();

    await sendFirstMessage(page);
    await expect(note).toBeVisible();
    await box(page).focus();
    await expect(note).toBeHidden();
    await box(page).blur();
    await expect(note).toBeHidden();

    await page.getByRole('link', { name: 'Back to messages' }).click();
    await expect(page).toHaveURL(/\/messages$/);
    await page.getByRole('navigation', { name: 'Conversations' }).getByRole('link').first().click();
    await expect(page).toHaveURL(/\/messages\/[0-9a-f-]{36}$/);
    await expect(note).toBeVisible();
  });

  test('a paused user on a phone keeps the pinned note', async ({ page }) => {
    await sendFirstMessage(page);
    await setMessagingRestricted(userId, true);
    try {
      await page.reload();
      await expect(page.getByText(SAFETY_NOTICE)).toBeVisible();
      await expect(box(page)).toHaveCount(0);
      expect(await typing(page)).toBe(false);
      await expect(siteHeader(page)).toBeVisible();
    } finally {
      await setMessagingRestricted(userId, false);
    }
  });

  test('a reply sent in a thread ends typing and closes the keyboard', async ({ page }) => {
    await sendFirstMessage(page);
    await box(page).focus();
    await box(page).fill('Saturday works for a tour?');
    await box(page).press('Enter');
    await expect(page.getByText('Saturday works for a tour?')).toBeVisible();
    await expect.poll(() => typing(page)).toBe(false);
    await expect(siteHeader(page)).toBeVisible();
    expect(await boxFocused(page)).toBe(false);
  });

  test('a slow failed send never brings the header back', async ({ page }) => {
    await page.route('**/messages/new**', async (route) => {
      // Longer than the blur fallback, as on a real network.
      if (route.request().method() === 'POST') await new Promise((r) => setTimeout(r, 800));
      await route.continue();
    });
    await setMessagingRestricted(userId, true);
    try {
      await box(page).fill('Is this still available?');
      await box(page).focus();
      await page.evaluate(() => {
        const root = document.documentElement;
        root.dataset.typingDropped = 'no';
        new MutationObserver(() => {
          if (!('typing' in root.dataset)) root.dataset.typingDropped = 'yes';
        }).observe(root, { attributes: true, attributeFilter: ['data-typing'] });
      });
      await page.getByRole('button', { name: 'Send' }).click();
      await expect(box(page)).toHaveValue('Is this still available?');
      await expect(page.getByRole('alert').filter({ hasText: /\w/ }).first()).toBeVisible();
      await expect.poll(() => boxFocused(page)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.dataset.typingDropped)).toBe('no');
    } finally {
      await setMessagingRestricted(userId, false);
    }
  });

  test('crossing to desktop width ends typing', async ({ page }) => {
    await box(page).focus();
    await expect(siteHeader(page)).toBeHidden();
    await page.setViewportSize({ width: 1024, height: 800 });
    await expect(siteHeader(page)).toBeVisible();
    expect(await typing(page)).toBe(false);
  });

  test('a failed send keeps the box focused', async ({ page }) => {
    await setMessagingRestricted(userId, true);
    try {
      await box(page).fill('Is this still available?');
      await box(page).press('Enter');
      await expect(page.getByRole('alert')).toBeVisible();
      await expect(box(page)).toHaveValue('Is this still available?');
      await expect.poll(() => boxFocused(page)).toBe(true);
      expect(await typing(page)).toBe(true);
      await expect(siteHeader(page)).toBeHidden();
    } finally {
      await setMessagingRestricted(userId, false);
    }
  });
});

test('browse switches between list and map on a phone', async ({ page }) => {
  await seedBrowseListings([{ title: 'Zebracorn phone toggle studio', rentCents: 90_000 }]);
  await page.goto('/uw-madison?q=zebracorn');
  const card = page.getByRole('article').filter({ hasText: 'Zebracorn phone toggle studio' });
  // CI has no Mapbox token, so the pane is either the map or its fallback.
  const mapPane = page.locator('.mapboxgl-map').or(page.getByText('Map unavailable'));
  await expect(card).toBeVisible();

  await page.getByRole('button', { name: 'Show map' }).click();
  await expect(mapPane).toBeVisible();
  await expect(card).toBeHidden();
  await page.getByRole('button', { name: 'Show list' }).click();
  await expect(card).toBeVisible();

  const more = page.getByRole('button', { name: /More filters/ });
  await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  await expectNoSidewaysScroll(page);
});

test('no public field is below 16px on a phone', async ({ page }) => {
  await page.goto('/uw-madison');
  await page.getByRole('button', { name: /More filters/ }).click();
  await expectFieldsAtLeast16px(page);
  for (const route of ['/sign-in', '/sign-up', '/contact']) {
    await page.goto(route);
    await expect(page.locator('input, textarea').filter({ visible: true }).first()).toBeVisible();
    await expectFieldsAtLeast16px(page);
  }
});

test('no signed-in field is below 16px on a phone', async ({ page }) => {
  test.skip(!testUserEmail && !process.env.CI, 'E2E Clerk user not set');
  await setupClerkTestingToken({ page });
  userId = await signInTestUser(page, testUserEmail);
  await prepareHost(userId, 'uw-madison');
  const [listingId] = await seedBrowseListings([
    { title: 'Zebracorn phone fields studio', rentCents: 90_000 },
  ]);
  for (const route of ['/listings/new', '/settings', `/messages/new?listing=${listingId}`]) {
    await page.goto(route);
    await expect(
      page.locator('input, select, textarea').filter({ visible: true }).first(),
    ).toBeVisible();
    await expectFieldsAtLeast16px(page);
  }
  await page.goto(`/uw-madison/listings/${listingId}`);
  await page.getByRole('button', { name: 'Report listing' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expectFieldsAtLeast16px(page);
});

test('small browse controls have 44px tap areas on a phone', async ({ page }) => {
  await seedBrowseListings([{ title: 'Zebracorn phone tap studio', rentCents: 90_000 }]);
  await page.goto(`/uw-madison?q=zebracorn&type=apartment&rentMax=1000&bbox=${BROWSE_BBOX}`);
  const chips = page.getByRole('list', { name: 'Active filters' }).getByRole('link');
  await expect(chips).not.toHaveCount(0);
  for (const chip of await chips.all()) await expectTapArea(chip);
  await expectTapArea(page.getByRole('button', { name: 'Clear area' }));

  await page.getByRole('button', { name: 'Show list' }).click();
  await expectTapArea(page.getByRole('button', { name: 'Save “Zebracorn phone tap studio”' }));

  const more = page.getByRole('button', { name: /More filters/ });
  // Detail filters in the URL open the panel on load.
  if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  for (const name of ['Furnished', 'Private bathroom', 'In-unit laundry']) {
    await expectTapArea(page.locator('label').filter({ hasText: name }).first());
  }
  await expectNoSidewaysScroll(page);
});
