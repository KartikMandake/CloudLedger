import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { money } from '../src/utils/analytics.js';

const origin = 'http://127.0.0.1:15173';
async function post(context, path, data) {
  const token = (await (await context.request.get('/api/auth/csrf')).json())
    .data.csrfToken;
  const response = await context.request.post(path, {
    headers: { Origin: origin, 'X-CSRF-Token': token },
    data,
  });
  expect(response.ok()).toBeTruthy();
  return (await response.json()).data;
}
async function register(context) {
  await post(context, '/api/auth/register', {
    displayName: 'Analytics analyst',
    workspaceName: 'Analytics browser',
    email: `analytics-${randomUUID()}@example.com`,
    password: 'browser analytics-only passphrase',
  });
}

test('real demo analytics render, share filters, drill down, export and forecast responsively', async ({
  page,
  context,
}, testInfo) => {
  await register(context);
  await post(context, '/api/demo/initialize', {});
  await page.goto('/analytics');
  await expect(
    page.getByRole('heading', { name: 'Cost explorer', exact: false }).first(),
  ).toBeVisible();
  const result = await (
    await context.request.get('/api/analytics/explorer')
  ).json();
  await expect(page.getByLabel('Expenditure summary')).toContainText(
    money(result.data.summary.totalAmountMinor),
  );
  await expect(
    page.getByRole('img', { name: /Stacked expenditure/ }),
  ).toBeVisible();
  await expect(
    page.getByRole('img', { name: /Allocation treemap/ }),
  ).toBeVisible();
  await page
    .getByRole('form', { name: 'Analytics filters' })
    .getByLabel('Provider', { exact: true })
    .selectOption('AWS');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(page).toHaveURL(/provider=AWS/);
  const filtered = await (
    await context.request.get('/api/analytics/summary?provider=AWS')
  ).json();
  await expect(page.getByLabel('Expenditure summary')).toContainText(
    money(filtered.data.summary.totalAmountMinor),
  );
  await page.getByLabel('Granularity', { exact: true }).selectOption('weekly');
  await expect(
    page.getByRole('heading', {
      name: 'weekly multi-cloud spend (UTC)',
      exact: true,
    }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'EC2', exact: true }).first().click();
  await expect(page).toHaveURL(/\/analytics\/investigate\?.*service=EC2/);
  await expect(
    page.getByRole('heading', { name: 'Slice summary', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Project drilldown', exact: true }),
  ).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await page
    .getByRole('button', { name: 'Export breakdown', exact: true })
    .click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('cloudledger-breakdown.csv');
  await page.getByRole('button', { name: 'Use dark theme' }).click();
  await expect(page.locator('.analytics-surface')).toHaveAttribute(
    'data-theme',
    'dark',
  );
  await page.screenshot({
    path: testInfo.outputPath('analytics-investigation-dark.png'),
    fullPage: true,
  });
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Slice summary', exact: true }),
  ).toBeVisible();
  await page.goto('/forecast?provider=AWS');
  await expect(page.getByLabel('Forecast summary')).toContainText(
    'Projected end-of-month estimate',
  );
  await expect(
    page.getByText('Estimate available', { exact: true }),
  ).toBeVisible();
  const forecast = await (
    await context.request.get('/api/analytics/forecast?provider=AWS')
  ).json();
  await expect(page.getByLabel('Forecast summary')).toContainText(
    money(forecast.data.forecast.forecastAmountMinor),
  );
  await expect(
    page.getByRole('img', { name: /Actual cumulative expenditure/ }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath('forecast.png'),
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/analytics');
  await expect(
    page.getByRole('img', { name: /Stacked expenditure/ }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
  await page.getByRole('button', { name: 'Toggle navigation' }).click();
  await expect(
    page.getByRole('link', { name: 'Forecast', exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath('analytics-mobile.png'),
    fullPage: true,
  });
});

test('empty, insufficient-data, invalid-range and network-error analytics have recoverable states', async ({
  page,
  context,
}) => {
  await register(context);
  await page.goto('/analytics');
  await expect(
    page.getByRole('heading', {
      name: 'No billing observations match this view',
    }),
  ).toBeVisible();
  await expect(page.getByLabel('Expenditure summary')).toContainText('—');
  await page.goto('/forecast');
  await expect(
    page.getByRole('heading', {
      name: 'Forecast unavailable — insufficient coverage',
    }),
  ).toBeVisible();
  await page.goto('/analytics?preset=custom&from=2024-02-30&to=2024-03-01');
  await expect(page.getByRole('alert')).toContainText('valid UTC');
  await page.route('**/api/analytics/explorer*', (route) => route.abort());
  await page.goto('/analytics');
  await expect(page.getByRole('alert')).toContainText('Unable to connect');
  await page.unroute('**/api/analytics/explorer*');
  await page.getByRole('button', { name: 'Retry analytics' }).click();
  await expect(
    page.getByRole('heading', {
      name: 'No billing observations match this view',
    }),
  ).toBeVisible();
});
