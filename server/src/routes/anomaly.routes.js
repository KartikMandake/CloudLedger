import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { authenticate } from '../middleware/authenticate.js';
import { authorizeWorkspace } from '../middleware/authorize-workspace.js';
import { authSettings } from '../config/auth.js';
import { createCsrf } from '../middleware/csrf.js';
import { validateBody } from '../validators/auth.validator.js';
import {
  anomalyEvaluateSchema,
  anomalyStatusSchema,
} from '../validators/anomaly.validator.js';
import { anomalyController as controller } from '../controllers/anomaly.controller.js';
import { errorResponse } from '../utils/api-response.js';

export function createAnomalyRoutes(config) {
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

  const writes = rateLimit({
    windowMs: 15 * 60000,
    limit: config.anomalyRateLimitMax || 60,
    keyGenerator: (req) => req.user.id,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) =>
      res
        .status(429)
        .json(
          errorResponse(
            'Too many anomaly updates. Try again shortly.',
            'RATE_LIMITED',
          ),
        ),
  });

  const evaluateLimiter = rateLimit({
    windowMs: 60000,
    limit: config.anomalyEvaluateRateLimitMax || 10,
    keyGenerator: (req) => req.user.id,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) =>
      res
        .status(429)
        .json(
          errorResponse(
            'Too many manual anomaly evaluations. Try again in a minute.',
            'RATE_LIMITED',
          ),
        ),
  });

  router.use((req, res, next) =>
    ['GET', 'HEAD', 'OPTIONS'].includes(req.method)
      ? next()
      : writes(req, res, () => csrf.protect(req, res, next)),
  );

  router.get('/anomalies', controller.list);
  router.get('/anomalies/summary', controller.summary);
  router.post(
    '/anomalies/evaluate',
    evaluateLimiter,
    validateBody(anomalyEvaluateSchema),
    controller.evaluate,
  );
  router.get('/anomalies/:id', controller.get);
  router.get('/anomalies/:id/evidence', controller.evidence);
  router.patch(
    '/anomalies/:id/status',
    validateBody(anomalyStatusSchema),
    controller.updateStatus,
  );

  return router;
}
