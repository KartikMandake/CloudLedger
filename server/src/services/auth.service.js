import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { randomBytes } from 'node:crypto';
import { User } from '../models/user.model.js';
import { Workspace } from '../models/workspace.model.js';
import { AuthSession } from '../models/auth-session.model.js';
import { AppError } from '../utils/app-error.js';

const dummyHash = bcrypt.hash(randomBytes(32).toString('hex'), 12);
export const publicUser = (user) => ({
  id: String(user._id),
  displayName: user.displayName,
  email: user.email,
});
export const publicWorkspace = (workspace) => ({
  id: String(workspace._id),
  name: workspace.name,
});

export async function createAuthSession(userId, settings, transaction) {
  const [session] = await AuthSession.create(
    [
      {
        userId,
        expiresAt: new Date(Date.now() + settings.authTtlSeconds * 1000),
      },
    ],
    transaction ? { session: transaction } : {},
  );
  const token = jwt.sign({}, settings.jwtSecret, {
    algorithm: 'HS256',
    subject: String(userId),
    jwtid: session.id,
    issuer: 'cloudledger',
    audience: 'cloudledger-web',
    expiresIn: settings.authTtlSeconds,
  });
  return { token, session };
}

export async function registerUser(input, settings) {
  const passwordHash = await bcrypt.hash(input.password, 12);
  const userId = new mongoose.Types.ObjectId();
  const workspaceId = new mongoose.Types.ObjectId();
  try {
    return await mongoose.connection.transaction(async (transaction) => {
      const [user] = await User.create(
        [
          {
            _id: userId,
            displayName: input.displayName,
            email: input.email,
            passwordHash,
            workspaceId,
          },
        ],
        { session: transaction },
      );
      const [workspace] = await Workspace.create(
        [{ _id: workspaceId, name: input.workspaceName, ownerId: userId }],
        { session: transaction },
      );
      const { token } = await createAuthSession(userId, settings, transaction);
      return {
        user: publicUser(user),
        workspace: publicWorkspace(workspace),
        token,
      };
    });
  } catch (error) {
    if (error.code === 11000)
      throw new AppError(
        'An account with this email already exists.',
        409,
        'EMAIL_IN_USE',
      );
    throw error;
  }
}

export async function loginUser(input, settings) {
  const user = await User.findOne({ email: input.email }).select(
    '+passwordHash',
  );
  const matches = await bcrypt.compare(
    input.password,
    user?.passwordHash || (await dummyHash),
  );
  if (!user || !matches)
    throw new AppError(
      'Email or password is incorrect.',
      401,
      'INVALID_CREDENTIALS',
    );
  const workspace = await Workspace.findOne({
    _id: user.workspaceId,
    ownerId: user._id,
  });
  if (!workspace)
    throw new AppError(
      'Workspace access is unavailable.',
      403,
      'WORKSPACE_FORBIDDEN',
    );
  const { token } = await createAuthSession(user._id, settings);
  return {
    user: publicUser(user),
    workspace: publicWorkspace(workspace),
    token,
  };
}
