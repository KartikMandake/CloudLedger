import { successResponse } from '../utils/api-response.js';
import {
  getResourceDetail,
  getResourceUtilization,
  importResourcesAndUtilization,
  initializeDemoResources,
  listResources,
} from '../services/resource.service.js';
import {
  evaluateWorkspaceOptimizations,
  getRecommendationDetail,
  getRecommendationsSummary,
  listRecommendations,
  updateRecommendationStatus,
} from '../services/optimization.service.js';
import {
  getAdvisorActions,
  getAdvisorSummary,
} from '../services/advisor.service.js';
import { requireAccount } from '../services/cloud-account.service.js';
import {
  advisorQuerySchema,
  readOptimizationQuery,
  recommendationListQuerySchema,
  resourceListQuerySchema,
  utilizationQuerySchema,
  validateRecommendationId,
  validateResourceId,
} from '../validators/optimization.validator.js';

const workspaceId = (req) => req.workspace._id;
const userId = (req) => req.user._id;

export const optimizationController = {
  listResources: async (req, res) =>
    res.json(
      successResponse(
        await listResources(
          workspaceId(req),
          readOptimizationQuery(resourceListQuerySchema, req),
        ),
      ),
    ),
  getResource: async (req, res) => {
    validateResourceId(req.params.id);
    res.json(
      successResponse(await getResourceDetail(workspaceId(req), req.params.id)),
    );
  },
  getUtilization: async (req, res) => {
    validateResourceId(req.params.id);
    res.json(
      successResponse(
        await getResourceUtilization(
          workspaceId(req),
          req.params.id,
          readOptimizationQuery(utilizationQuerySchema, req),
        ),
      ),
    );
  },
  initDemoResources: async (req, res) =>
    res.json(
      successResponse(
        await initializeDemoResources(workspaceId(req)),
        'Demo resource inventory and telemetry initialized',
      ),
    ),
  importResources: async (req, res) =>
    res.json(
      successResponse(
        await importResourcesAndUtilization(
          workspaceId(req),
          req.validatedBody,
        ),
        'Resource data imported',
      ),
    ),
  listRecommendations: async (req, res) =>
    res.json(
      successResponse(
        await listRecommendations(
          workspaceId(req),
          readOptimizationQuery(recommendationListQuerySchema, req),
        ),
      ),
    ),
  recommendationsSummary: async (req, res) =>
    res.json(
      successResponse(await getRecommendationsSummary(workspaceId(req))),
    ),
  getRecommendation: async (req, res) => {
    validateRecommendationId(req.params.id);
    res.json(
      successResponse(
        await getRecommendationDetail(workspaceId(req), req.params.id),
      ),
    );
  },
  updateRecommendationStatus: async (req, res) => {
    validateRecommendationId(req.params.id);
    res.json(
      successResponse(
        await updateRecommendationStatus(
          workspaceId(req),
          userId(req),
          req.params.id,
          req.validatedBody,
        ),
        'Recommendation status updated',
      ),
    );
  },
  evaluateRecommendations: async (req, res) => {
    if (req.validatedBody.cloudAccountId) {
      await requireAccount(workspaceId(req), req.validatedBody.cloudAccountId);
    }
    res.json(
      successResponse(
        await evaluateWorkspaceOptimizations(
          workspaceId(req),
          req.validatedBody,
        ),
        'Optimization evaluation finished',
      ),
    );
  },
  advisorSummary: async (req, res) =>
    res.json(successResponse(await getAdvisorSummary(workspaceId(req)))),
  advisorActions: async (req, res) =>
    res.json(
      successResponse(
        await getAdvisorActions(
          workspaceId(req),
          readOptimizationQuery(advisorQuerySchema, req),
        ),
      ),
    ),
};
