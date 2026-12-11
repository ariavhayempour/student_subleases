import { setupClerkTestingToken } from '@clerk/testing/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  deleteThrowawaysByEmail,
  getClerkUser,
  sweepThrowawayUsers,
  throwawayEmail,
} from './helpers/moderation';

test.skip(!process.env.CLERK_SECRET_KEY && !process.env.CI, 'needs Clerk keys');

const SLOW = { timeout: 30_000 };
const CODE = '424242'; // fixed for +clerk_test addresses
const PASSWORD = `Pw-${Math.random().toString(36).slice(2)}-Xq7!zK`;

let createdEmails: string[] = [];

test.beforeAll(async () => {
  if (process.env.CLERK_SECRET_KEY) await sweepThrowawayUsers();
});

test.afterEach(async () => {
  const emails = createdEmails;
  createdEmails = [];
  await deleteThrowawaysByEmail(emails);
});

async function fillDetails(page: Page, email: string): Promise<void> {
  await page.getByLabel('First name').fill('Sign');
  await page.getByLabel('Last name').fill('Upper');
  await page.getByLabel('School email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('checkbox', { name: /I agree to the/ }).check();
}

async function submitCode(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { name: 'Check your school email' })).toBeVisible(SLOW);
  await page.getByLabel('Code').fill(CODE);
  await page.getByRole('button', { name: 'Verify and continue' }).click();
}

// Registers the address for cleanup before anything can fail after the account exists.
function newSignUpEmail(): string {
  const email = throwawayEmail('signup', 'wisc.edu');
  createdEmails.push(email);
  return email;
}

test('signs up with a school email and lands on the home school', async ({ page }) => {
  await setupClerkTestingToken({ page });
  await page.goto('/sign-up');
  await fillDetails(page, newSignUpEmail());
  await expect(page.getByText('UW–Madison').first()).toBeVisible();
  await page.getByRole('button', { name: 'Create account' }).click();
  await submitCode(page);
  await expect(page).toHaveURL(/\/uw-madison\?welcome=1/, SLOW);
  await expect(page.getByText("You're in.")).toBeVisible(SLOW);
});

test('an unserved school blocks sign-up before any Clerk request', async ({ page }) => {
  const signUpRequests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/v1/client/sign_ups')) signUpRequests.push(request.url());
  });
  await setupClerkTestingToken({ page });
  await page.goto('/sign-up');
  await fillDetails(page, 'jane@gmail.com');
  await expect(page.getByText("Your school isn't on")).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create account' })).toBeDisabled();
  expect(signUpRequests).toEqual([]);
});

test('a different email from the code step replaces the first address', async ({ page }) => {
  const first = newSignUpEmail();
  const second = newSignUpEmail();
  await setupClerkTestingToken({ page });
  await page.goto('/sign-up');
  await fillDetails(page, first);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Check your school email' })).toBeVisible(SLOW);
  await page.getByRole('button', { name: 'Use a different email' }).click();
  await page.getByLabel('School email').fill(second);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('checkbox', { name: /I agree to the/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await submitCode(page);
  await expect(page).toHaveURL(/\/uw-madison\?welcome=1/, SLOW);
  const id = await page.evaluate(() => window.Clerk?.user?.id ?? '');
  const user = await getClerkUser(id);
  expect(user.email_addresses.map((e) => e.email_address)).toEqual([second]);
});
