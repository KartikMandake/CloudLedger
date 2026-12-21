import { performance } from 'node:perf_hooks';
import { writeFile, mkdir } from 'node:fs/promises';
import os from 'node:os';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { CloudAccount } from '../server/src/models/cloud-account.model.js';
import { CostRecord } from '../server/src/models/cost-record.model.js';
import { Budget } from '../server/src/models/budget.model.js';
import { BudgetPeriod } from '../server/src/models/budget-period.model.js';
import { BudgetAlert } from '../server/src/models/budget-alert.model.js';
import { Anomaly } from '../server/src/models/anomaly.model.js';
import { CloudResource } from '../server/src/models/cloud-resource.model.js';
import { ResourceUtilization } from '../server/src/models/resource-utilization.model.js';
import { OptimizationRecommendation } from '../server/src/models/optimization-recommendation.model.js';
import { generateDemoRecords } from '../server/src/services/providers/demo.adapter.js';
import { generateDemoResourcesForAccount } from '../server/src/services/providers/resource-demo.adapter.js';
import { detectAnomalies } from '../server/src/services/anomaly-detection.service.js';
import { evaluateWorkspaceOptimizations } from '../server/src/services/optimization.service.js';
import {
  createSampleOnboardingBudget,
  getDashboardOverview,
} from '../server/src/services/dashboard.service.js';

const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
await mongoose.connect(replSet.getUri(), {
  dbName: 'cloudledger_dashboard_benchmark',
});
await Promise.all([
  CloudAccount.init(),
  CostRecord.init(),
  Budget.init(),
  BudgetPeriod.init(),
  BudgetAlert.init(),
  Anomaly.init(),
  CloudResource.init(),
  ResourceUtilization.init(),
  OptimizationRecommendation.init(),
]);

try {
  const workspaceId = new mongoose.Types.ObjectId();
  const userId = new mongoose.Types.ObjectId();
  const now = new Date();
  for (const provider of ['AWS', 'AZURE', 'GCP']) {
    const account = await CloudAccount.create({
      workspaceId,
      accountName: `${provider} Bench`,
      provider,
      sourceType: 'DEMO',
      demoSeed: `dash-b:${provider}`,
      status: 'READY',
    });
    const records = generateDemoRecords(account, now).map((r) => ({
      ...r,
      workspaceId,
      cloudAccountId: account._id,
    }));
    await CostRecord.insertMany(records, { ordered: false });
    const items = generateDemoResourcesForAccount(account, now);
    for (const item of items) {
      const { utilization, ...fields } = item;
      const doc = await CloudResource.create({
        workspaceId,
        cloudAccountId: account._id,
        provider,
        ...fields,
        observedAt: now,
      });
      if (utilization.length) {
        await ResourceUtilization.insertMany(
          utilization.map((u) => ({
            workspaceId,
            cloudResourceId: doc._id,
            ...u,
          })),
        );
      }
    }
  }
  await detectAnomalies(workspaceId, { now });
  await evaluateWorkspaceOptimizations(workspaceId, { now });
  await createSampleOnboardingBudget(workspaceId, userId, now);

  await getDashboardOverview(workspaceId, now); // warmup
  const samplesMs = [];
  for (let i = 0; i < 5; i += 1) {
    const t0 = performance.now();
    await getDashboardOverview(workspaceId, now);
    samplesMs.push(Number((performance.now() - t0).toFixed(2)));
  }
  const sorted = [...samplesMs].sort((a, b) => a - b);
  const report = {
    generatedAt: new Date().toISOString(),
    environment: {
      node: process.version,
      mongodb: (await mongoose.connection.db.admin().serverInfo()).version,
      platform: os.platform(),
      release: os.release(),
      cpu: os.cpus()[0]?.model,
      logicalCpus: os.cpus().length,
    },
    dataset: {
      accounts: 3,
      costRecords: 2520,
      resources: 18,
      budgets: 1,
    },
    method:
      'Isolated ephemeral MongoDB; single GET /api/dashboard/overview service call replacing 6+ separate module requests, 1 warmup + 5 serial calls.',
    samplesMs,
    medianMs: sorted[2],
    p95Ms: sorted[sorted.length - 1],
  };
  await mkdir('.cache', { recursive: true });
  await writeFile(
    '.cache/dashboard-benchmark.json',
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report, null, 2));
} finally {
  await mongoose.disconnect();
  await replSet.stop();
}
