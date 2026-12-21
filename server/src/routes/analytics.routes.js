import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { authenticate } from '../middleware/authenticate.js';
import { authorizeWorkspace } from '../middleware/authorize-workspace.js';
import { authSettings } from '../config/auth.js';
import { analyticsController } from '../controllers/analytics.controller.js';
import { errorResponse } from '../utils/api-response.js';

export function createAnalyticsRoutes(config) {
  const router = Router();
  router.use(
    authenticate(authSettings(config)),
    authorizeWorkspace,
    (_req, res, next) => {
      res.set('Cache-Control', 'no-store');
      next();
    },
  );
  router.use(
    rateLimit({
      windowMs: 60000,
      limit: config.analyticsRateLimitMax || 120,
      keyGenerator: (req) => req.user.id,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (_req, res) =>
        res
          .status(429)
          .json(
            errorResponse(
              'Too many analytics requests. Try again shortly.',
              'RATE_LIMITED',
            ),
          ),
    }),
  );
  for (const purpose of [
    'explorer',
    'summary',
    'trends',
    'breakdown',
    'comparison',
    'forecast',
    'heatmap',
    'export',
  ])
    router.get(`/${purpose}`, analyticsController(purpose));
  return router;
}
