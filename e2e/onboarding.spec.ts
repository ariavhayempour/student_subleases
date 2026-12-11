import { expect, test } from '@playwright/test';
import { homeSchoolIdOf, resetUserById } from './helpers/reset-user';
import { createThrowawayUser, deleteThrowawayUser, throwawayEmail } from './helpers/moderation';
import { signInTestUser, testUserEmail } from './helpers/sign-in';

test('a new user is sent to onboarding, then to their home school', async ({ page }) => {
  test.skip(!testUserEmail && !process.env.CI, 'E2E Clerk test user not configured');
  expect(testUserEmail, 'E2E_CLERK_USER_EMAIL must be set in CI').not.toBe('');

  const userId = await signInTestUser(page);
  await resetUserById(userId);

  await page.goto('/');
  await expect(page).toHaveURL('/onboarding');

  await page.getByRole('button', { name: 'Continue' }).click();
  const homeSchool = page.getByRole('radiogroup', { name: 'Home school' });
  await expect(homeSchool).toHaveAttribute('aria-invalid', 'true');

  await homeSchool.getByRole('radio', { name: /University of Wisconsin–Madison/ }).check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL('/uw-madison');

  await page.goto('/');
  await expect(page).toHaveURL('/uw-madison');
});

test('onboarding returns a new user to the page they signed up from', async ({ page }) => {
  test.skip(!testUserEmail && !process.env.CI, 'E2E Clerk test user not configured');
  expect(testUserEmail, 'E2E_CLERK_USER_EMAIL must be set in CI').not.toBe('');

  const userId = await signInTestUser(page);
  await resetUserById(userId);

  const returnPath = '/uw-madison?q=zebracorn';
  await page.goto(`/onboarding?next=${encodeURIComponent(returnPath)}`);
  await page
    .getByRole('radiogroup', { name: 'Home school' })
    .getByRole('radio', { name: /University of Wisconsin–Madison/ })
    .check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(returnPath);

  // Once onboarded, a stale onboarding link with an off-site target falls back to the home school.
  await page.goto(`/onboarding?next=${encodeURIComponent('//evil.example')}`);
  await expect(page).toHaveURL('/uw-madison');
});

test('a verified school email continues in one click to the home school', async ({ page }) => {
  const email = throwawayEmail('cont', 'wisc.edu');
  const user = await createThrowawayUser({ email, homeSchool: null, exempt: false });
  try {
    await signInTestUser(page, email, { exempt: false });
    await page.goto('/onboarding');
    await expect(
      page.getByRole('button', { name: `Continue with ${email} (UW–Madison)` }),
    ).toBeVisible();
    // Rendering the card must not assign the school; only the click does.
    expect(await homeSchoolIdOf(user.id)).toBeNull();
    await page.getByRole('button', { name: /^Continue with / }).click();
    await expect(page).toHaveURL(/\/uw-madison\?welcome=1$/);
    await expect(
      page.getByText(`You're in. This is your home school, set from ${email}.`),
    ).toBeVisible();
  } finally {
    await deleteThrowawayUser(user.id);
  }
});

test('an account without a school email hits the dead end', async ({ page }) => {
  const email = throwawayEmail('dead');
  const user = await createThrowawayUser({ email, homeSchool: null, exempt: false });
  try {
    await signInTestUser(page, email, { exempt: false });
    await page.goto('/onboarding');
    await expect(page.getByText('This account needs a school email')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Contact us' })).toHaveAttribute(
      'href',
      '/contact',
    );
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  } finally {
    await deleteThrowawayUser(user.id);
  }
});
