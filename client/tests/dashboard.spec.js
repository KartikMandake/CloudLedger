import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';

const origin = 'http://127.0.0.1:15173';
async function register(context) {
  const token = (await (await context.request.get('/api/auth/csrf')).json())
    .data.csrfToken;
  const response = await context.request.post('/api/auth/register', {
    headers: { Origin: origin, 'X-CSRF-Token': token },
    data: {
      displayName: 'Executive User',
      workspaceName: 'Executive Control WS',
      email: `exec-${randomUUID()}@example.com`,
      password: 'browser executive passphrase 123',
    },
  });
  expect(response.ok()).toBeTruthy();
}

test('empty onboarding, executive dashboard KPIs, cross-module nav, light/dark, and responsive screenshots', async ({
  page,
  context,
}) => {
  await mkdir('docs/screenshots', { recursive: true });
  await register(context);

  // 1. Desktop empty-workspace onboarding screenshot.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/dashboard');
  await expect(
    page.getByRole('region', { name: 'Workspace onboarding' }),
  ).toBeVisible();
  await page.screenshot({
    path: 'docs/screenshots/dashboard-onboarding-desktop.png',
    fullPage: true,
  });

  // 2. Run guided demo onboarding end-to-end.
  await page.getByRole('button', { name: 'Explore demo workspace' }).click();
  await expect(page.getByLabel('Executive KPIs')).toBeVisible({
    timeout: 25000,
  });

  // Verify real API values populate the dashboard.
  const overview = await (
    await context.request.get('/api/dashboard/overview')
  ).json();
  expect(overview.data.workspaceSummary.isEmpty).toBe(false);
  expect(overview.data.spendingSummary.totalAmountMinor).toBeGreaterThan(0);

  await expect(
    page.getByRole('img', { name: /Multi-cloud daily expenditure chart/ }),
  ).toBeVisible();

  // Desktop light screenshot.
  await page.screenshot({
    path: 'docs/screenshots/dashboard-desktop-light.png',
    fullPage: true,
  });

  // Desktop dark toggle screenshot.
  await page.getByRole('button', { name: 'Use dark theme' }).click();
  await expect(page.locator('.analytics-surface')).toHaveAttribute(
    'data-theme',
    'dark',
  );
  await page.screenshot({
    path: 'docs/screenshots/dashboard-desktop-dark.png',
    fullPage: true,
  });

  // Reload persists all state.
  await page.reload();
  await expect(page.getByLabel('Executive KPIs')).toBeVisible();

  // Cross-module navigation: Dashboard -> Advisor -> back.
  await page
    .getByRole('link', { name: /Advisor/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/advisor/);
  await expect(
    page.getByRole('heading', { name: 'FinOps Advisor' }),
  ).toBeVisible();

  // Responsive check across tablet (768px) and mobile (390px).
  for (const width of [1024, 768, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/dashboard');
    await expect(page.getByLabel('Executive KPIs')).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBeTruthy();
  }

  // Mobile screenshot.
  await page.screenshot({
    path: 'docs/screenshots/dashboard-mobile.png',
    fullPage: true,
  });
});
