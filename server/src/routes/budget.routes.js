import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { authenticate } from '../middleware/authenticate.js';
import { authorizeWorkspace } from '../middleware/authorize-workspace.js';
import { authSettings } from '../config/auth.js';
import { createCsrf } from '../middleware/csrf.js';
import { validateBody } from '../validators/auth.validator.js';
import {
  budgetCreateSchema,
  budgetPatchSchema,
} from '../validators/budget.validator.js';
import { budgetController as controller } from '../controllers/budget.controller.js';
import { errorResponse } from '../utils/api-response.js';

export function createBudgetRoutes(config) {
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
    limit: config.budgetRateLimitMax || 60,
    keyGenerator: (req) => req.user.id,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) =>
      res
        .status(429)
        .json(
          errorResponse(
            'Too many budget updates. Try again shortly.',
            'RATE_LIMITED',
          ),
        ),
  });

  const evaluateLimiter = rateLimit({
    windowMs: 60000,
    limit: config.budgetEvaluateRateLimitMax || 15,
    keyGenerator: (req) => req.user.id,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) =>
      res
        .status(429)
        .json(
          errorResponse(
            'Too many manual budget evaluations. Try again in a minute.',
            'RATE_LIMITED',
          ),
        ),
  });

  router.use((req, res, next) =>
    ['GET', 'HEAD', 'OPTIONS'].includes(req.method)
      ? next()
      : writes(req, res, () => csrf.protect(req, res, next)),
  );

  router.get('/budgets', controller.list);
  router.post('/budgets', validateBody(budgetCreateSchema), controller.create);
  router.get('/budgets/:id', controller.get);
  router.patch(
    '/budgets/:id',
    validateBody(budgetPatchSchema),
    controller.update,
  );
  router.delete('/budgets/:id', controller.archive);
  router.get('/budgets/:id/history', controller.history);
  router.post('/budgets/:id/evaluate', evaluateLimiter, controller.evaluate);

  router.get('/budget-alerts', controller.listAlerts);
  router.get('/budget-alerts/unread-count', controller.unreadCount);
  router.patch('/budget-alerts/read-all', controller.markAllRead);
  router.patch('/budget-alerts/:id/read', controller.markRead);

  return router;
}
