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
    displayName: 'Anomaly Analyst',
    workspaceName: 'Anomaly Browser WS',
    email: `anomaly-${randomUUID()}@example.com`,
    password: 'browser anomaly-only passphrase 123',
  });
}

test('view real detected anomaly, inspect chart and explanation, acknowledge, resolve, filter and open Cost Explorer', async ({
  page,
  context,
}) => {
  await register(context);
  await post(context, '/api/demo/initialize', {});

  await page.goto('/anomalies');
  await expect(
    page.getByRole('heading', { name: 'Anomaly detection' }),
  ).toBeVisible();
  await expect(page.getByLabel('Anomaly summary')).toContainText(
    'Open anomalies',
  );
  await expect(
    page.getByRole('link', { name: 'Investigate' }).first(),
  ).toBeVisible();

  // Open investigation page.
  await page.getByRole('link', { name: 'Investigate' }).first().click();
  await expect(
    page.getByRole('heading', { name: /Evidence & explanation/ }),
  ).toBeVisible();
  await expect(
    page.getByRole('img', {
      name: /Daily actual expenditure compared with rolling median baseline/,
    }),
  ).toBeVisible();

  // Acknowledge then resolve with note.
  await page
    .getByLabel('Investigation note')
    .fill('Reviewed synthetic demo spike');
  await page.getByRole('button', { name: 'Acknowledge' }).click();
  await expect(page.getByRole('status')).toContainText('ACKNOWLEDGED');

  await page.getByRole('button', { name: 'Resolve' }).click();
  await expect(page.getByRole('status')).toContainText('RESOLVED');

  // Navigate to Cost Explorer with compatible scope.
  await page.getByRole('link', { name: /Open in Cost Explorer/ }).click();
  await expect(page).toHaveURL(/\/analytics\/investigate\?/);

  // Back to anomalies & filter by Resolved status.
  await page.goto('/anomalies');
  await page.getByLabel('Status', { exact: true }).selectOption('RESOLVED');
  await expect(
    page.getByRole('link', { name: 'Investigate' }).first(),
  ).toBeVisible();

  // Verify mobile layout has no horizontal overflow.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/anomalies');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
});
