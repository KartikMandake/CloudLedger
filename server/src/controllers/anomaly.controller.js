import { successResponse } from '../utils/api-response.js';
import {
  getAnomalyDetail,
  getAnomalyEvidence,
  getAnomalySummary,
  listAnomalies,
  updateAnomalyStatus,
} from '../services/anomaly.service.js';
import { detectAnomalies } from '../services/anomaly-detection.service.js';
import { requireAccount } from '../services/cloud-account.service.js';
import {
  anomalyListQuerySchema,
  anomalySummaryQuerySchema,
  readAnomalyQuery,
  validateAnomalyId,
} from '../validators/anomaly.validator.js';

const workspaceId = (req) => req.workspace._id;
const userId = (req) => req.user._id;

export const anomalyController = {
  list: async (req, res) =>
    res.json(
      successResponse(
        await listAnomalies(
          workspaceId(req),
          readAnomalyQuery(anomalyListQuerySchema, req),
        ),
      ),
    ),
  summary: async (req, res) =>
    res.json(
      successResponse(
        await getAnomalySummary(
          workspaceId(req),
          readAnomalyQuery(anomalySummaryQuerySchema, req),
        ),
      ),
    ),
  get: async (req, res) => {
    validateAnomalyId(req.params.id);
    res.json(
      successResponse(await getAnomalyDetail(workspaceId(req), req.params.id)),
    );
  },
  evidence: async (req, res) => {
    validateAnomalyId(req.params.id);
    res.json(
      successResponse(
        await getAnomalyEvidence(workspaceId(req), req.params.id),
      ),
    );
  },
  updateStatus: async (req, res) => {
    validateAnomalyId(req.params.id);
    res.json(
      successResponse(
        await updateAnomalyStatus(
          workspaceId(req),
          userId(req),
          req.params.id,
          req.validatedBody,
        ),
        'Anomaly status updated',
      ),
    );
  },
  evaluate: async (req, res) => {
    const body = req.validatedBody;
    if (body.cloudAccountId) {
      await requireAccount(workspaceId(req), body.cloudAccountId);
    }
    res.json(
      successResponse(
        await detectAnomalies(workspaceId(req), {
          ...body,
          manual: true,
        }),
        'Anomaly detection finished',
      ),
    );
  },
};
