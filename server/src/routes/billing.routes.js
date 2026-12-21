import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { authenticate } from '../middleware/authenticate.js';
import { authorizeWorkspace } from '../middleware/authorize-workspace.js';
import { authSettings } from '../config/auth.js';
import { createCsrf } from '../middleware/csrf.js';
import { validateBody } from '../validators/auth.validator.js';
import {
  accountSchema,
  accountPatchSchema,
  uploadSchema,
  objectId,
} from '../validators/billing.validator.js';
import { billingController as controller } from '../controllers/billing.controller.js';
import { AppError } from '../utils/app-error.js';
import { errorResponse } from '../utils/api-response.js';

export function createBillingRoutes(config) {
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
    limit: config.billingRateLimitMax || 30,
    keyGenerator: (req) => req.user.id,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) =>
      res
        .status(429)
        .json(
          errorResponse(
            'Too many data operations. Try again later.',
            'RATE_LIMITED',
          ),
        ),
  });
  router.use((req, res, next) =>
    ['GET', 'HEAD', 'OPTIONS'].includes(req.method)
      ? next()
      : writes(req, res, () => csrf.protect(req, res, next)),
  );
  router.param('id', (req, _res, next, id) =>
    objectId.safeParse(id).success
      ? next()
      : next(
          new AppError('Invalid cloud account ID.', 400, 'INVALID_ACCOUNT_ID'),
        ),
  );
  router.get('/cloud-accounts', controller.listAccounts);
  router.post(
    '/cloud-accounts',
    validateBody(accountSchema),
    controller.createAccount,
  );
  router.get('/cloud-accounts/:id', controller.getAccount);
  router.patch(
    '/cloud-accounts/:id',
    validateBody(accountPatchSchema),
    controller.patchAccount,
  );
  router.post('/cloud-accounts/:id/archive', controller.archiveAccount);
  router.post('/cloud-accounts/:id/sync', controller.syncAccount);
  router.get('/cloud-accounts/:id/sync-logs', controller.logs);
  router.get('/sync-logs', controller.logs);
  router.post('/demo/initialize', controller.initializeDemo);
  router.post(
    '/billing/import/preview',
    validateBody(uploadSchema),
    controller.preview,
  );
  router.post(
    '/billing/import/confirm',
    validateBody(uploadSchema),
    controller.confirm,
  );
  router.get('/billing/import/template', controller.template);
  router.get('/billing/records', controller.records);
  return router;
}
