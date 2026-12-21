import { Router } from 'express';
import { getHealth, getReadiness } from '../controllers/health.controller.js';

export const apiRouter = Router();
apiRouter.get('/health', getHealth);
apiRouter.get('/health/ready', getReadiness);
