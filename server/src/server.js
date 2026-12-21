import { createApp } from './app.js';
import { loadConfig } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { User } from './models/user.model.js';
import { Workspace } from './models/workspace.model.js';
import { AuthSession } from './models/auth-session.model.js';
import { CloudAccount } from './models/cloud-account.model.js';
import { CostRecord } from './models/cost-record.model.js';
import { SyncLog } from './models/sync-log.model.js';
import { Budget } from './models/budget.model.js';
import { BudgetPeriod } from './models/budget-period.model.js';
import { BudgetAlert } from './models/budget-alert.model.js';
import { Anomaly } from './models/anomaly.model.js';
import { CloudResource } from './models/cloud-resource.model.js';
import { ResourceUtilization } from './models/resource-utilization.model.js';
import { OptimizationRecommendation } from './models/optimization-recommendation.model.js';
import { startDemoScheduler } from './jobs/demo-sync.job.js';

async function start() {
  const config = loadConfig();
  await connectDatabase(config.mongoUri);
  try {
    await Promise.all([
      User.init(),
      Workspace.init(),
      AuthSession.init(),
      CloudAccount.init(),
      CostRecord.init(),
      SyncLog.init(),
      Budget.init(),
      BudgetPeriod.init(),
      BudgetAlert.init(),
      Anomaly.init(),
      CloudResource.init(),
      ResourceUtilization.init(),
      OptimizationRecommendation.init(),
    ]);
  } catch {
    throw new Error(
      'MongoDB model initialization failed. Check database indexes and permissions.',
    );
  }
  const app = createApp(config);
  const server = app.listen(config.port, () => {
    console.info(`CloudLedger API listening on port ${config.port}`);
  });
  const scheduler = startDemoScheduler(config);
  let stopping = false;
  const shutdown = () => {
    if (stopping) return;
    stopping = true;
    scheduler?.destroy();
    const timeout = setTimeout(() => process.exit(1), 10000);
    timeout.unref();
    server.close(async () => {
      try {
        await disconnectDatabase();
        process.exitCode = 0;
      } catch {
        process.exitCode = 1;
      } finally {
        clearTimeout(timeout);
      }
    });
  };
  server.on('error', async () => {
    scheduler?.destroy();
    console.error('HTTP server failed to start. Check PORT availability.');
    try {
      await disconnectDatabase();
    } catch {
      console.error('MongoDB cleanup failed after the HTTP startup error.');
    } finally {
      process.exitCode = 1;
    }
  });
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch(async (error) => {
  console.error(error.message);
  try {
    await disconnectDatabase();
  } catch {
    console.error('MongoDB cleanup failed during startup.');
  } finally {
    process.exitCode = 1;
  }
});
