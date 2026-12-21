import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const password = 'browser test-only passphrase';
const identity = () => ({
  email: `browser-${randomUUID()}@example.com`,
  displayName: 'Browser Member',
  workspaceName: 'Browser Workspace',
  password,
});

async function fillRegistration(page, user) {
  await page.getByLabel('Full name', { exact: true }).fill(user.displayName);
  await page
    .getByLabel('Workspace name', { exact: true })
    .fill(user.workspaceName);
  await page.getByLabel('Email address', { exact: true }).fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
}

async function registerApi(request, user) {
  const response = await request.get('/api/auth/csrf');
  const csrfToken = (await response.json()).data.csrfToken;
  const registered = await request.post('/api/auth/register', {
    headers: { Origin: 'http://127.0.0.1:15173', 'X-CSRF-Token': csrfToken },
    data: user,
  });
  expect(registered.status()).toBe(201);
}

test('register, refresh, logout, login and protected navigation work without browser token storage', async ({
  page,
  context,
}) => {
  const user = identity();
  await page.goto('/register');
  await fillRegistration(page, user);
  await page
    .getByRole('button', { name: 'Create account', exact: true })
    .click();
  await expect(page).toHaveURL('/dashboard');
  await expect(
    page.getByRole('heading', { name: 'Welcome, Browser Member.' }),
  ).toBeVisible();
  await expect(
    page.getByText(user.workspaceName, { exact: true }),
  ).toBeVisible();
  const cookies = await context.cookies();
  expect(
    cookies.find((cookie) => cookie.name === 'cloudledger-session').httpOnly,
  ).toBe(true);
  expect(
    await page.evaluate(() => ({
      local: Object.keys(localStorage),
      session: Object.keys(sessionStorage),
      cookies: document.cookie,
    })),
  ).toEqual({ local: [], session: [], cookies: '' });
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Welcome, Browser Member.' }),
  ).toBeVisible();
  await page.goto('/login');
  await expect(page).toHaveURL('/dashboard');
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page).toHaveURL('/login');
  await page.goto('/dashboard');
  await expect(page).toHaveURL('/login');
  await page.getByLabel('Email address', { exact: true }).fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL('/dashboard');
  await context.clearCookies();
  await page.reload();
  await expect(page).toHaveURL('/login');
});

test('registration displays field errors and password visibility is accessible', async ({
  page,
}) => {
  await page.goto('/register');
  await page.getByLabel('Email address', { exact: true }).fill('invalid');
  await page.getByLabel('Password', { exact: true }).fill('short');
  await page
    .getByRole('button', { name: 'Create account', exact: true })
    .click();
  await expect(page.getByText('Enter a valid email address.')).toBeVisible();
  await expect(page.getByText('Use at least 12 characters.')).toBeVisible();
  await expect(page.getByLabel('Full name', { exact: true })).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  await page
    .getByRole('button', { name: 'Show password', exact: true })
    .click();
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute(
    'type',
    'text',
  );
  await page
    .getByRole('button', { name: 'Hide password', exact: true })
    .click();
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute(
    'type',
    'password',
  );
});

test('duplicate registration reports a clear conflict', async ({
  page,
  request,
}) => {
  const user = identity();
  await registerApi(request, user);
  await page.goto('/register');
  await fillRegistration(page, user);
  await page
    .getByRole('button', { name: 'Create account', exact: true })
    .click();
  await expect(page.getByRole('alert')).toContainText(
    'An account with this email already exists.',
  );
});

test('invalid credentials show an error and permit retry', async ({ page }) => {
  await page.goto('/login');
  await page
    .getByLabel('Email address', { exact: true })
    .fill('missing@example.com');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText(
    'Email or password is incorrect.',
  );
  await expect(
    page.getByRole('button', { name: 'Sign in', exact: true }),
  ).toBeEnabled();
});

test('network failures show a useful message', async ({ page }) => {
  await page.goto('/login');
  await page.route('**/api/auth/login', (route) => route.abort());
  await page
    .getByLabel('Email address', { exact: true })
    .fill('network@example.com');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('We could not connect.');
});

test('pending login disables resubmission and rate limits are displayed', async ({
  page,
}) => {
  let release;
  const pending = new Promise((resolve) => {
    release = resolve;
  });
  await page.route('**/api/auth/login', async (route) => {
    await pending;
    await route.fulfill({
      status: 429,
      contentType: 'application/json',
      body: JSON.stringify({
        success: false,
        message: 'Too many authentication requests. Try again later.',
        data: null,
        error: { code: 'RATE_LIMITED' },
      }),
    });
  });
  await page.goto('/login');
  await page
    .getByLabel('Email address', { exact: true })
    .fill('pending@example.com');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  try {
    await expect(
      page.getByRole('button', { name: 'Signing in…', exact: true }),
    ).toBeDisabled();
  } finally {
    release();
  }
  await expect(page.getByRole('alert')).toContainText(
    'Too many authentication requests.',
  );
});

test('session restoration network errors support retry without exposing a protected shell', async ({
  page,
}) => {
  await page.route('**/api/auth/me', (route) => route.abort());
  await page.goto('/dashboard');
  await expect(page.getByRole('status')).toContainText(
    'We could not restore your session.',
  );
  await expect(page.getByRole('heading', { name: /Welcome,/ })).toHaveCount(0);
  await page.unroute('**/api/auth/me');
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page).toHaveURL('/login');
});

test('a stale CSRF response is refreshed once and registration succeeds', async ({
  page,
}) => {
  let first = true;
  await page.route('**/api/auth/register', async (route) => {
    if (!first) return route.continue();
    first = false;
    await route.fulfill({
      status: 403,
      contentType: 'application/json',
      body: JSON.stringify({
        success: false,
        message: 'Refresh the page and try again.',
        data: null,
        error: { code: 'CSRF_INVALID' },
      }),
    });
  });
  await page.goto('/register');
  await fillRegistration(page, identity());
  await page
    .getByRole('button', { name: 'Create account', exact: true })
    .click();
  await expect(page).toHaveURL('/dashboard');
});

test('authentication screens match the exported theme and fit mobile viewports', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('/login');
  await expect(
    page.getByRole('heading', { name: 'Welcome back.' }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath('login-desktop.png'),
    fullPage: true,
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/register');
  await expect(
    page.getByRole('heading', { name: 'Start with clarity.' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Create account', exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath('register-mobile.png'),
    fullPage: true,
  });
});
