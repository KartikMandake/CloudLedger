import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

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
    displayName: 'Optimization Lead',
    workspaceName: 'Optimization Browser WS',
    email: `opt-${randomUUID()}@example.com`,
    password: 'browser optimization passphrase 123',
  });
}

test('initialize demo resources, inspect recommendations without double-counting, update lifecycle, and navigate FinOps Advisor', async ({
  page,
  context,
}) => {
  await register(context);
  await post(context, '/api/demo/initialize', {});

  // 1. Initialize demo resources & inspect inventory.
  await page.goto('/resources');
  await expect(
    page.getByRole('heading', { name: 'Resource inventory' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Initialize demo resources' }).click();
  await expect(page.getByRole('status')).toContainText(
    '18 simulated resources',
  );
  await expect(page.getByRole('table')).toContainText('AWS API Node 01');

  // 2. View recommendations & verify non-overlapping savings summary.
  await page.goto('/recommendations');
  await expect(
    page.getByRole('heading', { name: 'Optimization recommendations' }),
  ).toBeVisible();
  const summary = await (
    await context.request.get('/api/recommendations/summary')
  ).json();
  expect(summary.data.alternativesExcludedCount).toBeGreaterThanOrEqual(3);
  await expect(page.getByLabel('Optimization summary')).toContainText(
    'Alternatives excluded',
  );

  // 3. Open detail, accept, apply, and dismiss flows.
  await page.getByRole('link', { name: 'Investigate' }).first().click();
  await expect(
    page.getByRole('heading', { name: 'Evidence & rationale' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Accept' }).click();
  await expect(page.getByRole('status')).toContainText('ACCEPTED');
  await page.getByRole('button', { name: 'Mark as applied' }).click();
  await expect(page.getByRole('status')).toContainText('APPLIED');
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await expect(page.getByRole('status')).toContainText('DISMISSED');

  // 4. Open Unified FinOps Advisor and follow an action link.
  await page.goto('/advisor');
  await expect(
    page.getByRole('heading', { name: 'FinOps Advisor' }),
  ).toBeVisible();
  await expect(page.getByLabel('Separated monetary impacts')).toContainText(
    'Est. monthly savings',
  );
  await page.getByRole('link', { name: /Open/ }).first().click();
  await expect(page).toHaveURL(
    /\/(budgets|anomalies|recommendations|analytics)/,
  );

  // Verify mobile layout has no horizontal overflow.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/recommendations');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
});
