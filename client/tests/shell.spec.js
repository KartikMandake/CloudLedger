import { test, expect } from '@playwright/test';

test('shell communicates with the running backend and MongoDB', async ({
  page,
}) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Your cloud. In perspective.' }),
  ).toBeVisible();
  await expect(page.getByText('API connected', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('definition').filter({ hasText: /^connected$/ }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test('unknown frontend routes provide a working return link', async ({
  page,
}) => {
  await page.goto('/missing');
  await expect(
    page.getByRole('heading', { name: 'Page not found' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Return to overview' }).click();
  await expect(page.getByText('API connected', { exact: true })).toBeVisible();
});

test('shell displays a helpful error when the API cannot be reached', async ({
  page,
}) => {
  await page.route('**/api/health', (route) => route.abort());
  await page.goto('/');
  await expect(page.getByRole('status')).toContainText(
    'Unable to reach the API',
  );
});

test('shell fits a mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await expect(page.getByText('API connected', { exact: true })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
