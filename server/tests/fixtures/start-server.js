// Test-only fixture: real server entrypoint and Vite against ephemeral MongoDB.
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { createServer } from 'vite';

export default async function setup() {
  const database = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  let child;
  let frontend;
  let exited;
  const cleanup = async () => {
    await frontend?.close();
    if (child && child.exitCode === null) {
      child.kill('SIGTERM');
      await exited;
    }
    await database.stop();
  };
  try {
    child = spawn(
      process.execPath,
      [fileURLToPath(new URL('../../src/server.js', import.meta.url))],
      {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...process.env,
          NODE_ENV: 'test',
          PORT: '15000',
          CLIENT_ORIGIN: 'http://127.0.0.1:15173',
          MONGODB_URI: database.getUri('cloudledger_e2e'),
          JWT_SECRET: randomBytes(32).toString('hex'),
          CSRF_SECRET: randomBytes(32).toString('hex'),
          DEMO_SYNC_ENABLED: 'false',
          DEMO_SYNC_CRON: '0 2 * * *',
          TEST_AUTH_RATE_LIMIT_MAX: '500',
        },
      },
    );
    exited = new Promise((resolve) => child.once('exit', resolve));
    child.stdout.on('data', () => {});
    child.stderr.on('data', () => {});
    let ready = false;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (child.exitCode !== null)
        throw new Error('Test API exited before startup.');
      try {
        const response = await fetch('http://127.0.0.1:15000/api/health', {
          signal: AbortSignal.timeout(1000),
        });
        const payload = await response.json();
        if (response.ok && payload.data?.database === 'connected') {
          ready = true;
          break;
        }
      } catch {
        /* Server may still be starting. */
      }
      await delay(100);
    }
    if (!ready)
      throw new Error('Test API did not become healthy. Check port 15000.');
    frontend = await createServer({
      configFile: fileURLToPath(
        new URL('../../../client/vite.config.js', import.meta.url),
      ),
      root: fileURLToPath(new URL('../../../client', import.meta.url)),
      server: {
        host: '127.0.0.1',
        port: 15173,
        strictPort: true,
        proxy: {
          '/api': { target: 'http://127.0.0.1:15000', changeOrigin: true },
        },
      },
    });
    await frontend.listen();
    return cleanup;
  } catch (error) {
    await cleanup();
    throw error;
  }
}
