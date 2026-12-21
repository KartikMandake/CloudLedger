import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { authenticate } from '../middleware/authenticate.js';
import { authorizeWorkspace } from '../middleware/authorize-workspace.js';
import { authSettings } from '../config/auth.js';
import { createCsrf } from '../middleware/csrf.js';
import { dashboardController as controller } from '../controllers/dashboard.controller.js';
import { errorResponse } from '../utils/api-response.js';

export function createDashboardRoutes(config) {
  const router = Router();
  const settings = authSettings(config);
  const csrf = createCsrf(
    settings,
    config.clientOrigin || 'http://localhost:5173',
  );
  router.use(authenticate(settings), authorizeWorkspace, (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  const limiter = rateLimit({
    windowMs: 60000,
    limit: config.dashboardRateLimitMax || 60,
    keyGenerator: (req) => req.user.id,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) =>
      res
        .status(429)
        .json(
          errorResponse(
            'Too many dashboard requests. Try again shortly.',
            'RATE_LIMITED',
          ),
        ),
  });

  router.get('/dashboard/overview', limiter, controller.overview);
  router.post(
    '/dashboard/onboarding/sample-budget',
    limiter,
    csrf.protect,
    controller.sampleBudget,
  );
  return router;
}
