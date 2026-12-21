import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAuthRoutes } from './routes/auth.routes.js';
import { createBillingRoutes } from './routes/billing.routes.js';
import { createAnalyticsRoutes } from './routes/analytics.routes.js';
import { createBudgetRoutes } from './routes/budget.routes.js';
import { createAnomalyRoutes } from './routes/anomaly.routes.js';
import { createOptimizationRoutes } from './routes/optimization.routes.js';
import { createDashboardRoutes } from './routes/dashboard.routes.js';
import { apiRouter } from './routes/index.js';
import { errorHandler, notFound } from './middleware/error-handler.js';

const defaultClientDist = fileURLToPath(
  new URL('../../client/dist', import.meta.url),
);

export function createApp({
  clientOrigin = 'http://localhost:5173',
  nodeEnv = 'development',
  trustProxy = false,
  serveClient = false,
  clientDistDir = defaultClientDist,
  ...authConfig
} = {}) {
  const app = express();
  app.disable('x-powered-by');
  if (trustProxy) app.set('trust proxy', trustProxy);
  const isProd = nodeEnv === 'production';
  app.use(
    helmet({
      frameguard: { action: 'deny' },
      hsts: isProd ? { maxAge: 31536000, includeSubDomains: true } : false,
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
          objectSrc: ["'none'"],
          scriptSrc: ["'self'"],
          scriptSrcAttr: ["'none'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          fontSrc: ["'self'", 'data:'],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          upgradeInsecureRequests: isProd ? [] : null,
        },
      },
    }),
  );
  app.use((_req, res, next) => {
    res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });
  app.use(cors({ origin: clientOrigin, credentials: true }));
  // Log paths only: query parameters may contain sensitive values.
  morgan.token('path', (req) => req.path);
  if (nodeEnv !== 'test')
    app.use(morgan(':method :path :status :response-time ms'));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use('/api', apiRouter);
  app.use('/api', createAuthRoutes({ ...authConfig, clientOrigin, nodeEnv }));
  app.use(
    '/api/analytics',
    createAnalyticsRoutes({ ...authConfig, clientOrigin, nodeEnv }),
  );
  const billing = createBillingRoutes({ ...authConfig, clientOrigin, nodeEnv });
  app.use('/api', (req, res, next) =>
    /^\/(cloud-accounts|sync-logs|demo|billing)(\/|$)/.test(req.path)
      ? billing(req, res, next)
      : next(),
  );
  const budgets = createBudgetRoutes({ ...authConfig, clientOrigin, nodeEnv });
  app.use('/api', (req, res, next) =>
    /^\/(budgets|budget-alerts)(\/|$)/.test(req.path)
      ? budgets(req, res, next)
      : next(),
  );
  const anomalies = createAnomalyRoutes({
    ...authConfig,
    clientOrigin,
    nodeEnv,
  });
  app.use('/api', (req, res, next) =>
    /^\/anomalies(\/|$)/.test(req.path) ? anomalies(req, res, next) : next(),
  );
  const optimization = createOptimizationRoutes({
    ...authConfig,
    clientOrigin,
    nodeEnv,
  });
  app.use('/api', (req, res, next) =>
    /^\/(resources|recommendations|advisor)(\/|$)/.test(req.path)
      ? optimization(req, res, next)
      : next(),
  );
  const dashboard = createDashboardRoutes({
    ...authConfig,
    clientOrigin,
    nodeEnv,
  });
  app.use('/api', (req, res, next) =>
    /^\/dashboard(\/|$)/.test(req.path) ? dashboard(req, res, next) : next(),
  );
  // Unknown /api routes must always return JSON 404, never the SPA fallback.
  app.use('/api', notFound);
  const indexHtml = path.join(clientDistDir, 'index.html');
  if (serveClient && existsSync(indexHtml)) {
    app.use(express.static(clientDistDir, { index: false }));
    app.get(/^\/(?!api(?:\/|$)).*/, (_req, res) => {
      res.sendFile('index.html', { root: path.resolve(clientDistDir) });
    });
  }
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
