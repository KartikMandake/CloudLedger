import { writeFile, mkdir } from 'node:fs/promises';
import os from 'node:os';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { CloudAccount } from '../server/src/models/cloud-account.model.js';
import { CostRecord } from '../server/src/models/cost-record.model.js';
import { Anomaly } from '../server/src/models/anomaly.model.js';
import { detectAnomalies } from '../server/src/services/anomaly-detection.service.js';
import { generateDemoRecords } from '../server/src/services/providers/demo.adapter.js';

const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
await mongoose.connect(replSet.getUri(), {
  dbName: 'cloudledger_anomaly_benchmark',
});
await Promise.all([CloudAccount.init(), CostRecord.init(), Anomaly.init()]);

async function measure(accountMultiplier) {
  const workspaceId = new mongoose.Types.ObjectId();
  const accounts = [];
  const allRecords = [];
  for (let m = 0; m < accountMultiplier; m += 1) {
    for (const provider of ['AWS', 'AZURE', 'GCP']) {
      const account = await CloudAccount.create({
        workspaceId,
        accountName: `${provider} Anom ${m}`,
        provider,
        sourceType: 'DEMO',
        demoSeed: `bench-a:${m}:${provider}`,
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

  const warmup = await detectAnomalies(workspaceId);
  const runs = [];
  for (let i = 0; i < 5; i += 1) {
    runs.push(await detectAnomalies(workspaceId));
  }
  const totals = runs.map((r) => r.totalMs).sort((a, b) => a - b);
  const aggs = runs.map((r) => r.aggregationMs).sort((a, b) => a - b);
  const baselines = runs.map((r) => r.baselineMs).sort((a, b) => a - b);

  return {
    records: allRecords.length,
    accounts: accounts.length,
    seriesEvaluated: warmup.seriesEvaluated,
    evaluatedDates: warmup.evaluatedDates,
    anomaliesDetected: warmup.anomaliesDetected,
    samplesMs: runs.map((r) => r.totalMs),
    medianTotalMs: totals[2],
    p95TotalMs: totals[totals.length - 1],
    medianAggregationMs: aggs[2],
    medianBaselineAndPersistMs: baselines[2],
  };
}

try {
  const results = [await measure(1), await measure(10)];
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
      'Isolated ephemeral MongoDB; detectAnomalies over latest 30 complete UTC days with 28-day lookback, 1 warmup + 5 serial runs; nearest-rank p95 max of 5.',
    results,
  };
  await mkdir('.cache', { recursive: true });
  await writeFile(
    '.cache/anomaly-benchmark.json',
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report, null, 2));
} finally {
  await mongoose.disconnect();
  await replSet.stop();
}
