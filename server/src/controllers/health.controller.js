import { databaseStatus } from '../config/database.js';
import { successResponse } from '../utils/api-response.js';

export function getHealth(_req, res) {
  res.status(200).json(
    successResponse(
      {
        service: 'cloudledger-api',
        status: 'ok',
        database: databaseStatus(),
        uptime: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
      },
      'CloudLedger API is running',
    ),
  );
}

export function getReadiness(_req, res) {
  const database = databaseStatus();
  const ready = database === 'connected';
  res.status(ready ? 200 : 503).json({
    success: ready,
    message: ready
      ? 'CloudLedger API is ready'
      : 'CloudLedger API is not ready',
    data: {
      service: 'cloudledger-api',
      status: ready ? 'ready' : 'unavailable',
      database,
      timestamp: new Date().toISOString(),
    },
    ...(ready
      ? {}
      : {
          error: {
            code: 'DATABASE_UNAVAILABLE',
            message: 'Database connection is not ready.',
          },
        }),
  });
}
