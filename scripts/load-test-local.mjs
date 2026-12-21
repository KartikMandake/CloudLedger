import { performance } from 'node:perf_hooks';
import { mkdir, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import os from 'node:os';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { createApp } from '../server/src/app.js';
import {
  connectDatabase,
  disconnectDatabase,
} from '../server/src/config/database.js';
import { User } from '../server/src/models/user.model.js';
import { Workspace } from '../server/src/models/workspace.model.js';
import { AuthSession } from '../server/src/models/auth-session.model.js';
import { CloudAccount } from '../server/src/models/cloud-account.model.js';
import { CostRecord } from '../server/src/models/cost-record.model.js';
import { SyncLog } from '../server/src/models/sync-log.model.js';
import { Budget } from '../server/src/models/budget.model.js';
import { BudgetPeriod } from '../server/src/models/budget-period.model.js';
import { BudgetAlert } from '../server/src/models/budget-alert.model.js';
import { Anomaly } from '../server/src/models/anomaly.model.js';
import { CloudResource } from '../server/src/models/cloud-resource.model.js';
import { ResourceUtilization } from '../server/src/models/resource-utilization.model.js';
import { OptimizationRecommendation } from '../server/src/models/optimization-recommendation.model.js';

const origin = 'http://127.0.0.1:15173';
const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
await connectDatabase(replSet.getUri(), { dbName: 'cloudledger_loadtest' });
await Promise.all(
  [
    User,
    Workspace,
    AuthSession,
    CloudAccount,
    CostRecord,
    SyncLog,
    Budget,
    BudgetPeriod,
    BudgetAlert,
    Anomaly,
    CloudResource,
    ResourceUtilization,
    OptimizationRecommendation,
  ].map((m) => m.init()),
);

const app = createApp({
  nodeEnv: 'test',
  clientOrigin: origin,
  jwtSecret: randomBytes(32).toString('hex'),
  csrfSecret: randomBytes(32).toString('hex'),
  authTtlSeconds: 3600,
  // High ceilings strictly in this isolated local load-test harness so we
  // measure application/MongoDB latency rather than tripping 60/min caps.
  dashboardRateLimitMax: 5000,
  analyticsRateLimitMax: 5000,
  budgetRateLimitMax: 5000,
  anomalyRateLimitMax: 5000,
  optimizationRateLimitMax: 5000,
  billingRateLimitMax: 5000,
});

const server = app.listen(0, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}`;

function mergeCookies(existing, setCookieHeaders) {
  const map = new Map(
    existing
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((p) => {
        const idx = p.indexOf('=');
        return [p.slice(0, idx), p.slice(idx + 1)];
      }),
  );
  for (const header of setCookieHeaders || []) {
    const pair = header.split(';')[0];
    const idx = pair.indexOf('=');
    if (idx > 0) map.set(pair.slice(0, idx), pair.slice(idx + 1));
  }
  return [...map.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}

function summarize(samples, totalMs, errors, rateLimited) {
  const sorted = [...samples].sort((a, b) => a - b);
  const pick = (p) =>
    sorted.length
      ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]
      : 0;
  return {
    requests: samples.length,
    errors,
    rateLimited,
    medianMs: Number(pick(0.5).toFixed(2)),
    p95Ms: Number(pick(0.95).toFixed(2)),
    maxMs: Number((sorted[sorted.length - 1] || 0).toFixed(2)),
    reqPerSec: Number(((samples.length / totalMs) * 1000).toFixed(2)),
  };
}

try {
  let cookie = '';
  const csrfRes = await fetch(`${baseUrl}/api/auth/csrf`, {
    headers: { Origin: origin },
  });
  cookie = mergeCookies(cookie, csrfRes.headers.getSetCookie());
  let csrf = (await csrfRes.json()).data.csrfToken;

  const regRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: {
      Origin: origin,
      'Content-Type': 'application/json',
      'X-CSRF-Token': csrf,
      Cookie: cookie,
    },
    body: JSON.stringify({
      displayName: 'Load Tester',
      workspaceName: 'LoadTest WS',
      email: 'loadtest@example.com',
      password: 'loadtest-only long passphrase 123',
    }),
  });
  if (!regRes.ok) throw new Error(`Register failed: ${regRes.status}`);
  cookie = mergeCookies(cookie, regRes.headers.getSetCookie());
  csrf = (await regRes.json()).data.csrfToken;

  const post = async (path) => {
    const res = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: {
        Origin: origin,
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrf,
        Cookie: cookie,
      },
      body: '{}',
    });
    if (!res.ok) throw new Error(`POST ${path} failed: ${res.status}`);
  };
  await post('/api/demo/initialize');
  await post('/api/resources/demo/initialize');
  await post('/api/dashboard/onboarding/sample-budget');

  const endpoints = [
    '/api/dashboard/overview',
    '/api/analytics/explorer',
    '/api/budgets',
    '/api/anomalies',
    '/api/recommendations/summary',
  ];
  const concurrencies = [1, 5, 10, 20];
  const results = {};

  for (const endpoint of endpoints) {
    results[endpoint] = {};
    // 1 warmup request
    await fetch(`${baseUrl}${endpoint}`, { headers: { Cookie: cookie } });
    for (const c of concurrencies) {
      const totalRequests = Math.max(c * 2, 10);
      const samples = [];
      let errors = 0;
      let rateLimited = 0;
      let nextIdx = 0;
      const startAll = performance.now();
      await Promise.all(
        Array.from({ length: c }, async () => {
          while (true) {
            const idx = nextIdx++;
            if (idx >= totalRequests) break;
            const t0 = performance.now();
            try {
              const res = await fetch(`${baseUrl}${endpoint}`, {
                headers: { Cookie: cookie },
              });
              await res.arrayBuffer();
              if (res.status === 429) rateLimited += 1;
              else if (!res.ok) errors += 1;
            } catch {
              errors += 1;
            }
            samples.push(performance.now() - t0);
          }
        }),
      );
      results[endpoint][`c${c}`] = summarize(
        samples,
        performance.now() - startAll,
        errors,
        rateLimited,
      );
    }
  }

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
      'Bounded local HTTP load test against isolated Express + ephemeral MongoDB replica set with elevated test-only rate ceilings (to measure application/DB throughput without tripping 60/min caps).',
    results,
  };
  await mkdir('.cache', { recursive: true });
  await writeFile(
    '.cache/load-test-local.json',
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report, null, 2));
} finally {
  server.close();
  await disconnectDatabase();
  await replSet.stop();
}
