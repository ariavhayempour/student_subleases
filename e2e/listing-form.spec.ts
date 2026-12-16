import { expect, test } from '@playwright/test';
import { prepareHost, removeListings, seedListing } from './helpers/listings';
import { signInTestUser, testUserEmail } from './helpers/sign-in';

test('the listing form reveals each group in order and swaps amenities by property type', async ({
  page,
}) => {
  test.skip(!testUserEmail && !process.env.CI, 'E2E Clerk test user not configured');
  expect(testUserEmail, 'E2E_CLERK_USER_EMAIL must be set in CI').not.toBe('');

  const userId = await signInTestUser(page);
  try {
    await page.goto('/'); // lazily creates the users row
    await prepareHost(userId, 'uw-madison');
    await page.goto('/listings/new');

    const type = page.getByLabel('Is it an apartment or a house?');
    const bedrooms = page.getByLabel('Bedrooms (0 = studio)');
    const gender = page.getByLabel('Gender preference');
    const roomType = page.getByLabel('Room type');
    await expect(type).toBeVisible();
    await expect(bedrooms).toHaveCount(0);

    await type.selectOption('house');
    await expect(bedrooms).toBeVisible();
    await expect(gender).toHaveCount(0);

    await bedrooms.fill('3');
    await page.getByLabel('Bathrooms').fill('2');
    await page.getByLabel('Roommates').selectOption('0');
    await expect(page.getByLabel('Roommates').locator('option:checked')).toHaveText('No roommates');
    // A whole unit never asks about gender, so the room group follows straight away.
    await expect(gender).toHaveCount(0);
    await expect(roomType).toBeVisible();
    await expect(page.getByLabel('Private bathroom?')).toHaveCount(0);
    await expect(page.getByLabel('Garage')).toHaveCount(0);

    await roomType.selectOption('single');
    await expect(page.getByText('House amenities')).toBeVisible();
    await expect(page.getByLabel('Garage')).toBeVisible();
    await expect(page.getByLabel('Gym')).toHaveCount(0);

    await type.selectOption('apartment');
    await expect(page.getByText('Apartment and building amenities')).toBeVisible();
    await expect(page.getByLabel('Gym')).toBeVisible();
    await expect(page.getByLabel('Garage')).toHaveCount(0);

    await page.getByLabel('Roommates').selectOption('2');
    await expect(page.getByLabel('Private bathroom?')).toBeVisible();
    await expect(gender).toBeVisible();
  } finally {
    await removeListings(userId);
  }
});

test('a mouse drag moves a photo into first place as the cover', async ({ page }) => {
  test.skip(!testUserEmail && !process.env.CI, 'E2E Clerk test user not configured');
  const userId = await signInTestUser(page);
  try {
    await prepareHost(userId, 'uw-madison');
    const id = await seedListing(userId, 'uw-madison', 'Zebracorn drag photos', {
      withPhoto: true,
      extraPhotos: 1,
    });
    await page.goto(`/listings/${id}/edit`);

    const first = page.getByRole('button', { name: 'Photo 1. Drag to reorder.' });
    const second = page.getByRole('button', { name: 'Photo 2. Drag to reorder.' });
    const srcOf = (tile: typeof first) => tile.locator('img').getAttribute('src');
    const secondSrc = await srcOf(second);
    expect(secondSrc).not.toBe(await srcOf(first));

    await second.scrollIntoViewIfNeeded();
    const from = (await second.boundingBox())!;
    const to = (await first.boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2 - 10, from.y + from.height / 2, { steps: 3 });
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 10 });
    await page.mouse.up();

    await expect.poll(() => srcOf(first)).toBe(secondSrc);
  } finally {
    await removeListings(userId);
  }
});
