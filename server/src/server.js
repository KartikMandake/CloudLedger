import { createApp } from './app.js';
import { loadConfig } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';

async function start() {
  const config = loadConfig();
  await connectDatabase(config.mongoUri);
  const app = createApp(config);
  const server = app.listen(config.port, () => {
    console.info(`CloudLedger API listening on port ${config.port}`);
  });
  let stopping = false;
  const shutdown = () => {
    if (stopping) return;
    stopping = true;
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
    console.error('HTTP server failed to start. Check PORT availability.');
    await disconnectDatabase();
    process.exitCode = 1;
  });
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
