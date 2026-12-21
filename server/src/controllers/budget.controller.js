import { successResponse } from '../utils/api-response.js';
import {
  archiveBudget,
  createBudget,
  evaluateSingleBudget,
  getBudgetDetail,
  getBudgetHistory,
  getUnreadAlertCount,
  listBudgetAlerts,
  listBudgets,
  markAlertRead,
  markAllAlertsRead,
  updateBudget,
} from '../services/budget.service.js';
import {
  alertListQuerySchema,
  budgetHistoryQuerySchema,
  budgetListQuerySchema,
  readBudgetQuery,
  validateAlertId,
  validateBudgetId,
} from '../validators/budget.validator.js';

const workspaceId = (req) => req.workspace._id;
const userId = (req) => req.user._id;

export const budgetController = {
  list: async (req, res) =>
    res.json(
      successResponse(
        await listBudgets(
          workspaceId(req),
          readBudgetQuery(budgetListQuerySchema, req),
        ),
      ),
    ),
  create: async (req, res) =>
    res
      .status(201)
      .json(
        successResponse(
          await createBudget(workspaceId(req), userId(req), req.validatedBody),
          'Budget created',
        ),
      ),
  get: async (req, res) => {
    validateBudgetId(req.params.id);
    res.json(
      successResponse(await getBudgetDetail(workspaceId(req), req.params.id)),
    );
  },
  update: async (req, res) => {
    validateBudgetId(req.params.id);
    res.json(
      successResponse(
        await updateBudget(workspaceId(req), req.params.id, req.validatedBody),
        'Budget updated',
      ),
    );
  },
  archive: async (req, res) => {
    validateBudgetId(req.params.id);
    res.json(
      successResponse(
        await archiveBudget(workspaceId(req), req.params.id),
        'Budget archived; historical periods and alerts retained',
      ),
    );
  },
  history: async (req, res) => {
    validateBudgetId(req.params.id);
    res.json(
      successResponse(
        await getBudgetHistory(
          workspaceId(req),
          req.params.id,
          readBudgetQuery(budgetHistoryQuerySchema, req),
        ),
      ),
    );
  },
  evaluate: async (req, res) => {
    validateBudgetId(req.params.id);
    res.json(
      successResponse(
        await evaluateSingleBudget(workspaceId(req), req.params.id),
        'Budget evaluated',
      ),
    );
  },
  listAlerts: async (req, res) =>
    res.json(
      successResponse(
        await listBudgetAlerts(
          workspaceId(req),
          readBudgetQuery(alertListQuerySchema, req),
        ),
      ),
    ),
  unreadCount: async (req, res) =>
    res.json(successResponse(await getUnreadAlertCount(workspaceId(req)))),
  markRead: async (req, res) => {
    validateAlertId(req.params.id);
    res.json(
      successResponse(
        await markAlertRead(workspaceId(req), userId(req), req.params.id),
        'Alert marked as read',
      ),
    );
  },
  markAllRead: async (req, res) =>
    res.json(
      successResponse(
        await markAllAlertsRead(workspaceId(req), userId(req)),
        'All alerts marked as read',
      ),
    ),
};
