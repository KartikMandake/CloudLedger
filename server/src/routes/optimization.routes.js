import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { authenticate } from '../middleware/authenticate.js';
import { authorizeWorkspace } from '../middleware/authorize-workspace.js';
import { authSettings } from '../config/auth.js';
import { createCsrf } from '../middleware/csrf.js';
import { validateBody } from '../validators/auth.validator.js';
import {
  recommendationEvaluateSchema,
  recommendationStatusSchema,
  resourceImportSchema,
} from '../validators/optimization.validator.js';
import { optimizationController as controller } from '../controllers/optimization.controller.js';
import { errorResponse } from '../utils/api-response.js';

export function createOptimizationRoutes(config) {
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
    limit: config.optimizationRateLimitMax || 60,
    keyGenerator: (req) => req.user.id,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) =>
      res
        .status(429)
        .json(
          errorResponse(
            'Too many optimization operations. Try again shortly.',
            'RATE_LIMITED',
          ),
        ),
  });

  const evaluateLimiter = rateLimit({
    windowMs: 60000,
    limit: config.optimizationEvaluateRateLimitMax || 15,
    keyGenerator: (req) => req.user.id,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) =>
      res
        .status(429)
        .json(
          errorResponse(
            'Too many manual optimization evaluations. Try again shortly.',
            'RATE_LIMITED',
          ),
        ),
  });

  router.use((req, res, next) =>
    ['GET', 'HEAD', 'OPTIONS'].includes(req.method)
      ? next()
      : writes(req, res, () => csrf.protect(req, res, next)),
  );

  router.get('/resources', controller.listResources);
  router.post('/resources/demo/initialize', controller.initDemoResources);
  router.post(
    '/resources/import',
    validateBody(resourceImportSchema),
    controller.importResources,
  );
  router.get('/resources/:id', controller.getResource);
  router.get('/resources/:id/utilization', controller.getUtilization);

  router.get('/recommendations', controller.listRecommendations);
  router.get('/recommendations/summary', controller.recommendationsSummary);
  router.post(
    '/recommendations/evaluate',
    evaluateLimiter,
    validateBody(recommendationEvaluateSchema),
    controller.evaluateRecommendations,
  );
  router.get('/recommendations/:id', controller.getRecommendation);
  router.patch(
    '/recommendations/:id/status',
    validateBody(recommendationStatusSchema),
    controller.updateRecommendationStatus,
  );

  router.get('/advisor/summary', controller.advisorSummary);
  router.get('/advisor/actions', controller.advisorActions);

  return router;
}
