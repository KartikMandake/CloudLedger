import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { usd } from '../src/utils/billing.js';

const origin = 'http://127.0.0.1:15173';
const today = new Date().toISOString().slice(0, 10);
const header =
  'date,provider,service,region,resourceId,cost,currency,project,environment,team';
const row = `${today},AWS,EC2,us-east-1,browser-resource-01,12.34,USD,atlas,production,platform`;

async function post(context, path, body) {
  const token = (await (await context.request.get('/api/auth/csrf')).json())
    .data.csrfToken;
  return context.request.post(path, {
    headers: { Origin: origin, 'X-CSRF-Token': token },
    data: body,
  });
}
test.beforeEach(async ({ context }) => {
  const registered = await post(context, '/api/auth/register', {
    displayName: 'Source Operator',
    workspaceName: 'Phase 3 Workspace',
    email: `billing-${randomUUID()}@example.com`,
    password: 'browser billing-only passphrase',
  });
  expect(registered.status()).toBe(201);
});
async function csvAccount(context) {
  const response = await post(context, '/api/cloud-accounts', {
    accountName: 'Browser CSV',
    provider: 'AWS',
    sourceType: 'CSV',
  });
  expect(response.status()).toBe(201);
  return (await response.json()).data.account;
}
async function selectFile(page, text) {
  await page.getByLabel('Billing CSV file', { exact: true }).setInputFiles({
    name: 'browser-billing.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(text),
  });
  await expect(page.getByText('Selected: browser-billing.csv')).toBeVisible();
}

test('account management creates, renames and archives while retaining its detail view', async ({
  page,
}) => {
  await page.goto('/cloud-accounts');
  await expect(
    page.getByText('No matching cloud accounts.', { exact: false }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Add account', exact: true }).click();
  await page
    .getByRole('button', { name: 'Create account', exact: true })
    .click();
  await expect(
    page.getByText('Use between 2 and 80 characters.'),
  ).toBeVisible();
  await page.getByLabel('2. Account name', { exact: true }).fill('UI source');
  await page.getByRole('button', { name: 'Choose AZURE', exact: true }).click();
  await page.getByRole('radio', { name: /CSV Import/ }).check();
  await page
    .getByRole('button', { name: 'Create account', exact: true })
    .click();
  await expect(page).toHaveURL('/cloud-accounts');
  await expect(
    page.getByRole('link', { name: 'UI source', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByLabel('Account name', { exact: true })
    .fill('Renamed CSV');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(
    page.getByRole('link', { name: 'Renamed CSV', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Archive', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Archive', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Archive', exact: true }).click();
  await page
    .getByRole('button', { name: 'Archive account', exact: true })
    .click();
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'Historical billing records have been retained.' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Renamed CSV', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Renamed CSV', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Archived account.', { exact: false }),
  ).toBeVisible();
});

test('demo initialization renders actual backend totals, detail records and idempotent synchronization', async ({
  page,
  context,
}, testInfo) => {
  await page.goto('/cloud-accounts');
  await page
    .getByRole('button', { name: 'Initialize demo', exact: true })
    .click();
  await page
    .getByRole('button', { name: 'Initialize demo data', exact: true })
    .click();
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: '2,520 demo records inserted.' }),
  ).toBeVisible({ timeout: 15000 });
  const response = await context.request.get('/api/cloud-accounts');
  const accounts = (await response.json()).data.items;
  expect(accounts.length).toBe(3);
  const aws = accounts.find((account) => account.provider === 'AWS');
  const tableRow = page.getByRole('row').filter({
    has: page.getByRole('link', { name: 'AWS Sandbox', exact: true }),
  });
  await expect(tableRow).toContainText(usd(aws.monthlyCostAmountMinor));
  await page.screenshot({
    path: testInfo.outputPath('cloud-accounts.png'),
    fullPage: true,
  });
  await page
    .getByRole('button', { name: 'Sync AWS Sandbox', exact: true })
    .click();
  await expect(
    page.getByRole('status').filter({ hasText: '0 inserted, 1080 unchanged.' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'AWS Sandbox', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Billing records', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('1,080 results', { exact: false })).toBeVisible();
  const records = await context.request.get('/api/billing/records');
  expect((await records.json()).data.pagination.total).toBe(2520);
});

test('CSV upload previews, confirms and skips repeat imports with exact backend amounts', async ({
  page,
  context,
}, testInfo) => {
  const account = await csvAccount(context);
  await page.goto(`/billing/import?account=${account.id}`);
  await expect(page.getByLabel('Target account', { exact: true })).toHaveValue(
    account.id,
  );
  await selectFile(
    page,
    `${header}\n${row}\n${row}\n${row.replace('browser-resource-01,12.34', 'browser-resource-02,0.10')}`,
  );
  await page
    .getByRole('button', { name: 'Preview billing data', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Row validation preview', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('table').first()).toContainText('$12.34');
  await page.screenshot({
    path: testInfo.outputPath('billing-import.png'),
    fullPage: true,
  });
  await page
    .getByRole('button', { name: 'Confirm import', exact: true })
    .click();
  await page
    .getByRole('button', { name: 'Import validated rows', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Import completed', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('3 processed · 2 inserted · 1 unchanged · 0 updated'),
  ).toBeVisible();
  let records = await context.request.get(
    `/api/billing/records?cloudAccountId=${account.id}`,
  );
  expect((await records.json()).data.totalCostAmountMinor).toBe(1244);
  await page
    .getByRole('button', { name: 'Preview billing data', exact: true })
    .click();
  await page
    .getByRole('button', { name: 'Confirm import', exact: true })
    .click();
  await page
    .getByRole('button', { name: 'Import validated rows', exact: true })
    .click();
  await expect(
    page.getByText('3 processed · 0 inserted · 3 unchanged · 0 updated'),
  ).toBeVisible();
  records = await context.request.get(
    `/api/billing/records?cloudAccountId=${account.id}`,
  );
  expect((await records.json()).data.pagination.total).toBe(2);
  await page
    .getByRole('link', { name: 'View synchronization history', exact: true })
    .click();
  await expect(page.getByRole('table')).toContainText('CSV_IMPORT');
  await page.getByLabel('Source', { exact: true }).selectOption('CSV');
  await expect(page.getByRole('table')).toContainText('Browser CSV');
});

test('invalid CSV rows block confirmation and malformed files report safe errors', async ({
  page,
  context,
}) => {
  const account = await csvAccount(context);
  await page.goto(`/billing/import?account=${account.id}`);
  await selectFile(
    page,
    `${header}\n2025-02-30,GCP,Compute,us-central1,r,-2,EUR,p,e,t`,
  );
  await page
    .getByRole('button', { name: 'Preview billing data', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Invalid row report', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Row 2 · currency: Only USD is supported.'),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Confirm import', exact: true }),
  ).toBeDisabled();
  await selectFile(page, `${header}\n"unclosed`);
  await page
    .getByRole('button', { name: 'Preview billing data', exact: true })
    .click();
  await expect(page.getByRole('alert')).toContainText('Malformed CSV');
  const response = await context.request.get(
    `/api/billing/records?cloudAccountId=${account.id}`,
  );
  expect((await response.json()).data.pagination.total).toBe(0);
});

test('upload limits, template downloads and account network failures have accessible feedback', async ({
  page,
  context,
}) => {
  const account = await csvAccount(context);
  await page.goto(`/billing/import?account=${account.id}`);
  await page.getByLabel('Billing CSV file', { exact: true }).setInputFiles({
    name: 'too-large.csv',
    mimeType: 'text/csv',
    buffer: Buffer.alloc(256 * 1024 + 1, 65),
  });
  await expect(page.getByRole('alert')).toContainText('at most 256 KiB');
  const download = page.waitForEvent('download');
  await page
    .getByRole('link', { name: 'Download template', exact: true })
    .click();
  expect((await download).suggestedFilename()).toBe('cloudledger-template.csv');
  await page.route('**/api/cloud-accounts?**', (route) => route.abort());
  await page.goto('/cloud-accounts');
  await expect(page.getByRole('alert')).toContainText('Unable to connect.');
  await page.unroute('**/api/cloud-accounts?**');
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(
    page.getByRole('link', { name: 'Browser CSV', exact: true }),
  ).toBeVisible();
});

test('control room navigation and import remain usable on mobile', async ({
  page,
  context,
}, testInfo) => {
  const account = await csvAccount(context);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/cloud-accounts');
  await page
    .getByRole('button', { name: 'Toggle navigation', exact: true })
    .click();
  await page.getByRole('link', { name: 'Billing import', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Billing import', exact: true }),
  ).toBeVisible();
  await page
    .getByLabel('Target account', { exact: true })
    .selectOption(account.id);
  await selectFile(page, `${header}\n${row}`);
  await page
    .getByRole('button', { name: 'Preview billing data', exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: 'Confirm import', exact: true }),
  ).toBeEnabled();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath('billing-mobile.png'),
    fullPage: true,
  });
});
