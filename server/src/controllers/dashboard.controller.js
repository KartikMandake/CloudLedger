import { successResponse } from '../utils/api-response.js';
import {
  createSampleOnboardingBudget,
  getDashboardOverview,
} from '../services/dashboard.service.js';

export const dashboardController = {
  overview: async (req, res) =>
    res.json(successResponse(await getDashboardOverview(req.workspace._id))),
  sampleBudget: async (req, res) =>
    res
      .status(201)
      .json(
        successResponse(
          await createSampleOnboardingBudget(req.workspace._id, req.user._id),
          'Sample onboarding budget ensured',
        ),
      ),
};
