import { writeFile, mkdir } from 'node:fs/promises';
import os from 'node:os';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { CloudAccount } from '../server/src/models/cloud-account.model.js';
import { CloudResource } from '../server/src/models/cloud-resource.model.js';
import { ResourceUtilization } from '../server/src/models/resource-utilization.model.js';
import { OptimizationRecommendation } from '../server/src/models/optimization-recommendation.model.js';
import { generateDemoResourcesForAccount } from '../server/src/services/providers/resource-demo.adapter.js';
import {
  evaluateWorkspaceOptimizations,
  getRecommendationsSummary,
} from '../server/src/services/optimization.service.js';

const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
await mongoose.connect(replSet.getUri(), {
  dbName: 'cloudledger_optimization_benchmark',
});
await Promise.all([
  CloudAccount.init(),
  CloudResource.init(),
  ResourceUtilization.init(),
  OptimizationRecommendation.init(),
]);

async function measure(accountMultiplier) {
  const workspaceId = new mongoose.Types.ObjectId();
  const now = new Date();
  for (let m = 0; m < accountMultiplier; m += 1) {
    for (const provider of ['AWS', 'AZURE', 'GCP']) {
      const account = await CloudAccount.create({
        workspaceId,
        accountName: `${provider} Opt ${m}`,
        provider,
        sourceType: 'DEMO',
        demoSeed: `opt-b:${m}:${provider}`,
        status: 'READY',
      });
      const items = generateDemoResourcesForAccount(account, now);
      for (const item of items) {
        const { utilization, ...fields } = item;
        const doc = await CloudResource.create({
          workspaceId,
          cloudAccountId: account._id,
          provider: account.provider,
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
  }

  const warmup = await evaluateWorkspaceOptimizations(workspaceId, { now });
  const runs = [];
  for (let i = 0; i < 5; i += 1) {
    runs.push(await evaluateWorkspaceOptimizations(workspaceId, { now }));
  }
  const summary = await getRecommendationsSummary(workspaceId);
  const sortNum = (arr) => [...arr].sort((a, b) => a - b);
  const totals = sortNum(runs.map((r) => r.totalMs));
  const aggs = sortNum(runs.map((r) => r.aggregationMs));
  const rules = sortNum(runs.map((r) => r.ruleMs));
  const persists = sortNum(runs.map((r) => r.persistMs));

  return {
    resourcesEvaluated: warmup.resourcesEvaluated,
    observationsEvaluated: warmup.observationsEvaluated,
    recommendationsValid: warmup.recommendationsValid,
    deduplicatedMonthlySavingsMinor: summary.estimatedMonthlySavingsMinor,
    samplesMs: runs.map((r) => r.totalMs),
    medianTotalMs: totals[2],
    p95TotalMs: totals[totals.length - 1],
    medianAggregationMs: aggs[2],
    medianRuleMs: rules[2],
    medianPersistMs: persists[2],
  };
}

try {
  const results = [await measure(1), await measure(5)];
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
      'Isolated ephemeral MongoDB; evaluateWorkspaceOptimizations across all resources, 1 warmup + 5 serial runs; nearest-rank p95 max of 5.',
    results,
  };
  await mkdir('.cache', { recursive: true });
  await writeFile(
    '.cache/optimization-benchmark.json',
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report, null, 2));
} finally {
  await mongoose.disconnect();
  await replSet.stop();
}
