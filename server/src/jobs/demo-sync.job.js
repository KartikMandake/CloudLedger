import cron from 'node-cron';
import { CloudAccount } from '../models/cloud-account.model.js';
import { synchronize } from '../services/synchronization.service.js';
import { detectWorkspaceAnomaliesSafe } from '../services/anomaly-detection.service.js';
import { utcToday } from '../utils/billing.js';
import { addDays } from '../utils/analytics-dates.js';

export async function synchronizeEligibleDemoAccounts() {
  const results = { succeeded: 0, failed: 0, busy: 0 };
  const touchedWorkspaces = new Map();
  for await (const account of CloudAccount.find({
    sourceType: 'DEMO',
    status: { $ne: 'ARCHIVED' },
  })
    .select('_id workspaceId')
    .cursor()) {
    touchedWorkspaces.set(String(account.workspaceId), account.workspaceId);
    try {
      await synchronize({
        workspaceId: account.workspaceId,
        accountId: account._id,
        syncType: 'DEMO_SCHEDULED',
      });
      results.succeeded += 1;
    } catch (error) {
      if (error.code === 'SYNC_BUSY') results.busy += 1;
      else results.failed += 1;
    }
  }
  const yesterday = utcToday(
    addDays(new Date(`${utcToday()}T00:00:00.000Z`), -1),
  );
  for (const workspaceId of touchedWorkspaces.values()) {
    await detectWorkspaceAnomaliesSafe(workspaceId, {
      reason: 'DEMO_SCHEDULED_ROLLOVER',
      from: yesterday,
      to: yesterday,
    });
  }
  console.info(
    JSON.stringify({ event: 'demo.schedule.completed', ...results }),
  );
  return results;
}

export function startDemoScheduler(config) {
  if (config.nodeEnv === 'test' || !config.demoSyncEnabled) return null;
  return cron.schedule(
    config.demoSyncCron,
    async () => {
      try {
        await synchronizeEligibleDemoAccounts();
      } catch {
        console.error(
          JSON.stringify({
            event: 'demo.schedule.failed',
            code: 'SCHEDULER_FAILED',
          }),
        );
      }
    },
    { timezone: 'UTC', noOverlap: true },
  );
}
