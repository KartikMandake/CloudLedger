import { successResponse } from '../utils/api-response.js';
import {
  createAccount,
  listAccounts,
  getAccount,
  changeAccount,
} from '../services/cloud-account.service.js';
import {
  listBillingRecords,
  listSyncLogs,
  previewImport,
} from '../services/billing.service.js';
import { synchronize } from '../services/synchronization.service.js';
import { initializeDemo } from '../services/demo.service.js';
import {
  accountQuerySchema,
  recordsQuerySchema,
  logQuerySchema,
  readQuery,
  templateQuerySchema,
} from '../validators/billing.validator.js';
import { CSV_COLUMNS } from '../services/providers/csv.adapter.js';
import { safeCsvCell, utcToday } from '../utils/billing.js';

const workspace = (req) => req.workspace._id;
export const billingController = {
  listAccounts: async (req, res) =>
    res.json(
      successResponse(
        await listAccounts(workspace(req), readQuery(accountQuerySchema, req)),
      ),
    ),
  createAccount: async (req, res) =>
    res
      .status(201)
      .json(
        successResponse(
          { account: await createAccount(workspace(req), req.validatedBody) },
          'Cloud account created',
        ),
      ),
  getAccount: async (req, res) =>
    res.json(
      successResponse({
        account: await getAccount(workspace(req), req.params.id),
      }),
    ),
  patchAccount: async (req, res) =>
    res.json(
      successResponse({
        account: await changeAccount(
          workspace(req),
          req.params.id,
          req.validatedBody,
        ),
      }),
    ),
  archiveAccount: async (req, res) =>
    res.json(
      successResponse(
        {
          account: await changeAccount(workspace(req), req.params.id, {
            status: 'ARCHIVED',
          }),
        },
        'Account archived; billing history retained',
      ),
    ),
  syncAccount: async (req, res) =>
    res.json(
      successResponse({
        log: await synchronize({
          workspaceId: workspace(req),
          accountId: req.params.id,
        }),
      }),
    ),
  initializeDemo: async (req, res) =>
    res.json(
      successResponse(
        await initializeDemo(workspace(req)),
        'Demo initialization finished; check individual outcomes',
      ),
    ),
  preview: async (req, res) =>
    res.json(
      successResponse(await previewImport(workspace(req), req.validatedBody)),
    ),
  confirm: async (req, res) =>
    res.json(
      successResponse(
        {
          log: await synchronize({
            workspaceId: workspace(req),
            accountId: req.validatedBody.cloudAccountId,
            syncType: 'CSV_IMPORT',
            upload: req.validatedBody,
          }),
        },
        'CSV import completed',
      ),
    ),
  records: async (req, res) =>
    res.json(
      successResponse(
        await listBillingRecords(
          workspace(req),
          readQuery(recordsQuerySchema, req),
        ),
      ),
    ),
  logs: async (req, res) => {
    const query = readQuery(logQuerySchema, req);
    if (req.params.id) query.cloudAccountId = req.params.id;
    res.json(successResponse(await listSyncLogs(workspace(req), query)));
  },
  template: (req, res) => {
    const query = readQuery(templateQuerySchema, req);
    const sample = query.sample === 'true';
    const provider = query.provider;
    const service = {
      AWS: 'EC2',
      AZURE: 'Virtual Machines',
      GCP: 'Compute Engine',
    }[provider];
    const rows = [CSV_COLUMNS];
    if (sample)
      rows.push(
        [
          utcToday(),
          provider,
          service,
          { AWS: 'us-east-1', AZURE: 'eastus', GCP: 'us-central1' }[provider],
          'sample-resource-01',
          '12.34',
          'USD',
          'atlas',
          'production',
          'platform',
        ],
        [
          utcToday(),
          provider,
          service,
          { AWS: 'eu-west-1', AZURE: 'westeurope', GCP: 'europe-west1' }[
            provider
          ],
          'sample-resource-02',
          '0.10',
          'USD',
          'orion',
          'staging',
          'data',
        ],
      );
    res
      .attachment(
        sample ? 'cloudledger-sample.csv' : 'cloudledger-template.csv',
      )
      .type('text/csv')
      .send(
        rows.map((row) => row.map(safeCsvCell).join(',')).join('\r\n') + '\r\n',
      );
  },
};
