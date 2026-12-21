import { performance } from 'node:perf_hooks';
import { cpus, platform, release } from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import {
  connectDatabase,
  disconnectDatabase,
} from '../server/src/config/database.js';
import { CloudAccount } from '../server/src/models/cloud-account.model.js';
import { CostRecord } from '../server/src/models/cost-record.model.js';
import { generateDemoRecords } from '../server/src/services/providers/demo.adapter.js';
import { getAnalytics } from '../server/src/services/analytics/analytics.service.js';
import {
  analyticsScope,
  buildAnalyticsPipeline,
} from '../server/src/services/analytics/aggregation.service.js';
import { analyticsSchema } from '../server/src/validators/analytics.validator.js';

// Isolated ephemeral database only. No user data, credentials, scheduler or network provider calls.
const database = await MongoMemoryServer.create();
const now = new Date(),
  query = analyticsSchema.parse({ preset: 'last90' }),
  results = [];
function findCursor(value) {
  if (!value || typeof value !== 'object') return null;
  if (value.$cursor) return value.$cursor;
  for (const child of Object.values(value)) {
    const found = findCursor(child);
    if (found) return found;
  }
  return null;
}
try {
  await connectDatabase(database.getUri('cloudledger_analytics_benchmark'));
  await Promise.all([CloudAccount.init(), CostRecord.init()]);
  for (const copies of [1, 25]) {
    const workspaceId = new mongoose.Types.ObjectId();
    for (let index = 0; index < copies; index++)
      for (const provider of ['AWS', 'AZURE', 'GCP']) {
        const account = await CloudAccount.create({
          workspaceId,
          accountName: `Benchmark ${provider} ${index}`,
          provider,
          sourceType: 'DEMO',
          demoSeed: `analytics-benchmark-${index}`,
        });
        const records = generateDemoRecords({
          provider,
          seed: `analytics-benchmark-${index}`,
          now,
        });
        await CostRecord.insertMany(
          records.map((row) => ({
            ...row,
            workspaceId,
            cloudAccountId: account._id,
          })),
        );
      }
    await getAnalytics(workspaceId, query, 'explorer', now); // One warmup, then five serial samples.
    const samples = [];
    for (let index = 0; index < 5; index++) {
      const start = performance.now();
      await getAnalytics(workspaceId, query, 'explorer', now);
      samples.push(Number((performance.now() - start).toFixed(2)));
    }
    const scope = await analyticsScope(workspaceId, query, now);
    const explanation = await CostRecord.aggregate(
      buildAnalyticsPipeline(scope),
    )
      .option({ maxTimeMS: 15000 })
      .explain('executionStats');
    const cursor = findCursor(explanation),
      sorted = [...samples].sort((a, b) => a - b);
    results.push({
      records: await CostRecord.countDocuments({ workspaceId }),
      accounts: copies * 3,
      samplesMs: samples,
      medianMs: sorted[2],
      p95Ms: sorted[4],
      documentsExamined: cursor?.executionStats?.totalDocsExamined,
      keysExamined: cursor?.executionStats?.totalKeysExamined,
      winningPlan: cursor?.queryPlanner?.winningPlan,
    });
  }
  const report = {
    generatedAt: now.toISOString(),
    environment: {
      node: process.version,
      mongodb:
        database.instanceInfo?.instance?.instanceOpts?.dbVersion || '8.3.16',
      platform: platform(),
      release: release(),
      cpu: cpus()[0]?.model,
      logicalCpus: cpus().length,
    },
    method:
      'Ephemeral local MongoDB; full consolidated explorer, last90, all filters unselected, one warmup plus five serial service calls including account lookup; p95 is nearest-rank maximum of five, not a load-test SLO.',
    results,
  };
  await mkdir('.cache', { recursive: true });
  await writeFile(
    '.cache/analytics-benchmark.json',
    JSON.stringify(report, null, 2),
  );
  console.log(
    JSON.stringify(
      {
        ...report,
        results: report.results.map(({ winningPlan, ...values }) => ({
          ...values,
          winningPlanStage: winningPlan?.stage,
        })),
      },
      null,
      2,
    ),
  );
} finally {
  await disconnectDatabase();
  await database.stop();
}
