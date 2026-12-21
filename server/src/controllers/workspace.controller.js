import { publicWorkspace } from '../services/auth.service.js';
import { successResponse } from '../utils/api-response.js';

export function getCurrentWorkspace(req, res) {
  res.json(successResponse({ workspace: publicWorkspace(req.workspace) }));
}
