import { Workspace } from '../models/workspace.model.js';
import { AppError } from '../utils/app-error.js';

export async function authorizeWorkspace(req, _res, next) {
  // Only the persisted user relationship determines the scope. Client-supplied IDs are never authority.
  const workspace = await Workspace.findOne({
    _id: req.user.workspaceId,
    ownerId: req.user._id,
  });
  if (!workspace)
    throw new AppError(
      'Workspace access is unavailable.',
      403,
      'WORKSPACE_FORBIDDEN',
    );
  req.workspace = workspace;
  next();
}
