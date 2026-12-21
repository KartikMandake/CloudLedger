import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { authSettings } from '../config/auth.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorizeWorkspace } from '../middleware/authorize-workspace.js';
import { createCsrf } from '../middleware/csrf.js';
import { createAuthController } from '../controllers/auth.controller.js';
import { getCurrentWorkspace } from '../controllers/workspace.controller.js';
import {
  loginSchema,
  registerSchema,
  validateBody,
} from '../validators/auth.validator.js';
import { errorResponse } from '../utils/api-response.js';

export function createAuthRoutes(config) {
  const router = Router();
  const settings = authSettings(config);
  const csrf = createCsrf(
    settings,
    config.clientOrigin || 'http://localhost:5173',
  );
  const controller = createAuthController(settings, csrf);
  const authenticated = authenticate(settings);
  const limiter = (limit) =>
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (_req, res) =>
        res
          .status(429)
          .json(
            errorResponse(
              'Too many authentication requests. Try again later.',
              'RATE_LIMITED',
            ),
          ),
    });
  const credentialsLimit = limiter(config.authRateLimitMax || 20);
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.use('/auth', limiter(config.authGeneralRateLimitMax || 100));
  router.get('/auth/csrf', controller.csrf);
  router.post(
    '/auth/register',
    credentialsLimit,
    csrf.protect,
    validateBody(registerSchema),
    controller.register,
  );
  router.post(
    '/auth/login',
    credentialsLimit,
    csrf.protect,
    validateBody(loginSchema),
    controller.login,
  );
  router.post('/auth/logout', csrf.protect, authenticated, controller.logout);
  router.get('/auth/me', authenticated, authorizeWorkspace, controller.me);
  router.get(
    '/workspaces/current',
    authenticated,
    authorizeWorkspace,
    getCurrentWorkspace,
  );
  return router;
}
