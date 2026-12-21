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
import { evaluateBudgets } from '../server/src/services/budget-evaluation.service.js';
import { generateDemoRecords } from '../server/src/services/providers/demo.adapter.js';
import { currentMonthKey } from '../server/src/utils/budget.js';

const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
await mongoose.connect(replSet.getUri(), {
  dbName: 'cloudledger_budget_benchmark',
});
await Promise.all([
  CloudAccount.init(),
  CostRecord.init(),
  Budget.init(),
  BudgetPeriod.init(),
  BudgetAlert.init(),
]);

async function measure(accountMultiplier, budgetCount) {
  const workspaceId = new mongoose.Types.ObjectId();
  const userId = new mongoose.Types.ObjectId();
  const accounts = [];
  const allRecords = [];
  for (let m = 0; m < accountMultiplier; m += 1) {
    for (const provider of ['AWS', 'AZURE', 'GCP']) {
      const account = await CloudAccount.create({
        workspaceId,
        accountName: `${provider} Bench ${m}`,
        provider,
        sourceType: 'DEMO',
        demoSeed: `bench-b:${m}:${provider}`,
        status: 'READY',
      });
      accounts.push(account);
      const records = generateDemoRecords(account).map((r) => ({
        ...r,
        workspaceId,
        cloudAccountId: account._id,
      }));
      allRecords.push(...records);
    }
  }
  await CostRecord.insertMany(allRecords, { ordered: false });

  const startMonth = currentMonthKey();
  const budgets = Array.from({ length: budgetCount }, (_, i) => ({
    workspaceId,
    createdBy: userId,
    name: `Budget ${i + 1}`,
    amountMinor: 500000 + i * 1000,
    currency: 'USD',
    periodType: 'monthly',
    scope:
      i % 4 === 0
        ? {}
        : i % 4 === 1
          ? { provider: 'AWS' }
          : i % 4 === 2
            ? { provider: 'AZURE' }
            : { provider: 'GCP' },
    thresholdsBps: [5000, 8000, 10000],
    startMonth,
  }));
  await Budget.insertMany(budgets);

  await evaluateBudgets(workspaceId); // warmup
  const samplesMs = [];
  for (let s = 0; s < 5; s += 1) {
    const t0 = performance.now();
    await evaluateBudgets(workspaceId);
    samplesMs.push(Number((performance.now() - t0).toFixed(2)));
  }
  const sorted = [...samplesMs].sort((a, b) => a - b);
  return {
    records: allRecords.length,
    accounts: accounts.length,
    budgets: budgetCount,
    samplesMs,
    medianMs: sorted[2],
    p95Ms: sorted[sorted.length - 1],
  };
}

try {
  const results = [await measure(1, 10), await measure(10, 25)];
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
    method:
      'Isolated ephemeral MongoDB; batched evaluateBudgets (20 budgets per $facet batch), 1 warmup + 5 serial calls; nearest-rank p95 max of 5.',
    results,
  };
  await mkdir('.cache', { recursive: true });
  await writeFile(
    '.cache/budget-benchmark.json',
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report, null, 2));
} finally {
  await mongoose.disconnect();
  await replSet.stop();
}
