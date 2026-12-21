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
