import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const origin = 'http://127.0.0.1:15173';
const FORBIDDEN_PLACEHOLDERS = [
  /Phase\s*0?\d/i,
  /Development foundation/i,
  /Foundation only/i,
  /Built for what comes next/i,
  /will arrive in later phases/i,
  /Platform connection/i,
];

test('unauthenticated root route opens sign-in without development placeholders', async ({
  page,
}) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page).toHaveURL('/login');
  await expect(
    page.getByRole('heading', { name: 'Welcome back.' }),
  ).toBeVisible();
  const bodyText = await page.locator('body').innerText();
  for (const pattern of FORBIDDEN_PLACEHOLDERS) {
    expect(bodyText).not.toMatch(pattern);
  }
  await page.getByRole('link', { name: 'Create an account' }).click();
  await expect(page).toHaveURL('/register');
  await expect(
    page.getByRole('heading', { name: 'Start with clarity.' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Sign in' }).click();
  await expect(page).toHaveURL('/login');
  expect(errors).toEqual([]);
});

test('authenticated root route redirects straight to the executive dashboard', async ({
  page,
  context,
}) => {
  const csrf = (await (await context.request.get('/api/auth/csrf')).json()).data
    .csrfToken;
  const reg = await context.request.post('/api/auth/register', {
    headers: { Origin: origin, 'X-CSRF-Token': csrf },
    data: {
      displayName: 'Routing User',
      workspaceName: 'Routing Workspace',
      email: `routing-${randomUUID()}@example.com`,
      password: 'browser routing-only passphrase 123',
    },
  });
  expect(reg.status()).toBe(201);
  await page.goto('/');
  await expect(page).toHaveURL('/dashboard');
  await expect(
    page.getByRole('heading', { name: 'Welcome, Routing User.' }),
  ).toBeVisible();
  const bodyText = await page.locator('body').innerText();
  for (const pattern of FORBIDDEN_PLACEHOLDERS) {
    expect(bodyText).not.toMatch(pattern);
  }
});

test('unknown frontend routes provide a clean return link without dev badges', async ({
  page,
}) => {
  await page.goto('/missing');
  await expect(
    page.getByRole('heading', { name: 'Page not found' }),
  ).toBeVisible();
  const bodyText = await page.locator('body').innerText();
  for (const pattern of FORBIDDEN_PLACEHOLDERS) {
    expect(bodyText).not.toMatch(pattern);
  }
  await page.getByRole('link', { name: 'Return to CloudLedger' }).click();
  await expect(page).toHaveURL('/login');
});

test('root route displays a recoverable error when session check fails', async ({
  page,
}) => {
  await page.route('**/api/auth/me', (route) => route.abort());
  await page.goto('/');
  await expect(page.getByRole('status')).toContainText(
    'We could not restore your session.',
  );
  await page.unroute('**/api/auth/me');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page).toHaveURL('/login');
});

test('sign-in and registration fit a mobile viewport cleanly', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await expect(page).toHaveURL('/login');
  await expect(
    page.getByRole('button', { name: 'Sign in', exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
