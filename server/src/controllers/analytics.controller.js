import { readAnalyticsQuery } from '../validators/analytics.validator.js';
import { getAnalytics } from '../services/analytics/analytics.service.js';
import { exportAnalytics } from '../services/analytics/export.service.js';
import { successResponse } from '../utils/api-response.js';

export const analyticsController = (purpose) => async (req, res) => {
  const query = readAnalyticsQuery(req);
  if (purpose === 'export') {
    const csv = await exportAnalytics(req.workspace._id, query);
    res.attachment(`cloudledger-${query.kind}.csv`).type('text/csv').send(csv);
    return;
  }
  res.json(
    successResponse(await getAnalytics(req.workspace._id, query, purpose)),
  );
};
