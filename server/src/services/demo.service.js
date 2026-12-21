import { CloudAccount } from '../models/cloud-account.model.js';
import { PROVIDERS } from '../utils/billing.js';
import { synchronize } from './synchronization.service.js';

export async function initializeDemo(workspaceId) {
  const results = [];
  for (const provider of PROVIDERS) {
    let account;
    try {
      account = await CloudAccount.findOneAndUpdate(
        { workspaceId, demoKey: provider },
        {
          $setOnInsert: {
            workspaceId,
            accountName: `${provider} Sandbox`,
            provider,
            sourceType: 'DEMO',
            demoKey: provider,
            demoSeed: `v1:${workspaceId}:${provider}`,
            status: 'READY',
          },
        },
        {
          upsert: true,
          returnDocument: 'after',
          runValidators: true,
          setDefaultsOnInsert: true,
        },
      );
    } catch (error) {
      if (error.code !== 11000) throw error;
      account = await CloudAccount.findOne({ workspaceId, demoKey: provider });
    }
    if (account.status === 'ARCHIVED') {
      results.push({
        cloudAccountId: account.id,
        provider,
        status: 'ARCHIVED',
        message: 'Existing demo account is archived; it was not restored.',
      });
      continue;
    }
    try {
      results.push({
        provider,
        ...(await synchronize({ workspaceId, accountId: account._id })),
      });
    } catch (error) {
      results.push({
        cloudAccountId: account.id,
        provider,
        status: 'FAILED',
        code: error.code || 'SYNC_FAILED',
        message:
          'Demo initialization did not complete for this account. Check its history and retry.',
      });
    }
  }
  return {
    results,
    recordsInserted: results.reduce(
      (sum, result) => sum + (result.recordsInserted || 0),
      0,
    ),
    complete: results.every((result) => result.status === 'SUCCEEDED'),
  };
}
