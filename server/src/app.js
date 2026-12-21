import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import { createAuthRoutes } from './routes/auth.routes.js';
import { createBillingRoutes } from './routes/billing.routes.js';
import { createAnalyticsRoutes } from './routes/analytics.routes.js';
import { createBudgetRoutes } from './routes/budget.routes.js';
import { createAnomalyRoutes } from './routes/anomaly.routes.js';
import { createOptimizationRoutes } from './routes/optimization.routes.js';
import { createDashboardRoutes } from './routes/dashboard.routes.js';
import { apiRouter } from './routes/index.js';
import { errorHandler, notFound } from './middleware/error-handler.js';

export function createApp({
  clientOrigin = 'http://localhost:5173',
  nodeEnv = 'development',
  ...authConfig
} = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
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
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
