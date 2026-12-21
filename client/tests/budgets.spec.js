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
    displayName: 'Budget Analyst',
    workspaceName: 'Budget Browser WS',
    email: `budget-${randomUUID()}@example.com`,
    password: 'browser budget-only passphrase 123',
  });
}

test('create budget, verify spending, edit, trigger alert, mark read, inspect detail and archive', async ({
  page,
  context,
}) => {
  await register(context);
  const acct = await post(context, '/api/cloud-accounts', {
    accountName: 'AWS Budget CSV',
    provider: 'AWS',
    sourceType: 'CSV',
  });
  const today = new Date().toISOString().slice(0, 10);
  await post(context, '/api/billing/import/confirm', {
    cloudAccountId: acct.account.id,
    filename: 'budget-test.csv',
    contentType: 'text/csv',
    csvText: [
      'date,provider,service,region,cost,currency,project,environment,team',
      `${today},AWS,EC2,us-east-1,90.00,USD,core,prod,platform`,
    ].join('\n'),
  });

  // 1. Create a $100 budget -> observed $90 (90% WARNING) -> 50% & 80% alerts triggered.
  await page.goto('/budgets');
  await expect(
    page.getByRole('heading', { name: 'Budget management' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Create budget' }).first().click();
  await page.getByLabel('Budget name').fill('AWS Compute Guardrail');
  await page.getByLabel('Monthly limit (USD)').fill('100.00');
  await page.getByLabel('Provider', { exact: true }).selectOption('AWS');
  await page.getByLabel('Service', { exact: true }).fill('EC2');
  await page.getByRole('button', { name: 'Create monthly budget' }).click();

  await expect(
    page.getByRole('heading', { name: 'AWS Compute Guardrail' }),
  ).toBeVisible();
  await expect(page.getByLabel('Current period metrics')).toContainText(
    '$90.00',
  );
  await expect(page.getByLabel('Current period metrics')).toContainText(
    'Warning',
  );
  await expect(
    page.getByRole('link', { name: /Open in Cost Explorer/ }),
  ).toBeVisible();

  // Edit budget to $200 -> spend stays $90, status becomes On track, past alerts retained.
  await page.getByRole('link', { name: 'Edit', exact: true }).click();
  await page.getByLabel('Monthly limit (USD)').fill('200.00');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByLabel('Current period metrics')).toContainText(
    '$200.00',
  );
  await expect(page.getByLabel('Current period metrics')).toContainText(
    'On track',
  );

  // 2. Open alert center and mark notification as read.
  await page.getByRole('link', { name: /Alerts/ }).click();
  await expect(
    page.getByRole('heading', { name: /Budget alerts/ }),
  ).toBeVisible();
  await expect(page.getByLabel('Budget alert list')).toContainText(
    'AWS Compute Guardrail',
  );
  await page.getByRole('button', { name: 'Mark as read' }).first().click();
  await expect(
    page.getByRole('button', { name: 'Mark all as read' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Mark all as read' }).click();
  await expect(
    page.getByRole('button', { name: 'Mark all as read' }),
  ).toBeDisabled();

  // 3. View budget detail and archive.
  await page.getByRole('link', { name: 'View budget' }).first().click();
  await expect(
    page.getByRole('heading', { name: 'Historical monthly periods' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Archive', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Archive budget' })
    .click();
  await expect(
    page.getByText('Archived', { exact: true }).first(),
  ).toBeVisible();

  // Verify mobile layout has no horizontal overflow.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/budgets');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
});
