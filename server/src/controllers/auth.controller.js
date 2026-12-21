import {
  loginUser,
  registerUser,
  publicUser,
  publicWorkspace,
} from '../services/auth.service.js';
import { AuthSession } from '../models/auth-session.model.js';
import { successResponse } from '../utils/api-response.js';

export function createAuthController(settings, csrf) {
  const establish = (req, res, result, status) => {
    res.cookie(settings.names.auth, result.token, {
      ...settings.cookie,
      maxAge: settings.authTtlSeconds * 1000,
    });
    res.clearCookie(settings.names.anonymous, settings.cookie);
    req.cookies[settings.names.auth] = result.token;
    res.status(status).json(
      successResponse(
        {
          user: result.user,
          workspace: result.workspace,
          csrfToken: csrf.issue(req, res, true),
        },
        status === 201 ? 'Account created' : 'Signed in',
      ),
    );
  };
  return {
    csrf: (req, res) =>
      res.json(successResponse({ csrfToken: csrf.issue(req, res) })),
    register: async (req, res) =>
      establish(req, res, await registerUser(req.validatedBody, settings), 201),
    login: async (req, res) =>
      establish(req, res, await loginUser(req.validatedBody, settings), 200),
    logout: async (req, res) => {
      await AuthSession.deleteOne({
        _id: req.authSession._id,
        userId: req.user._id,
      });
      for (const name of Object.values(settings.names))
        res.clearCookie(name, settings.cookie);
      res.json(successResponse(null, 'Signed out'));
    },
    me: (req, res) =>
      res.json(
        successResponse({
          user: publicUser(req.user),
          workspace: publicWorkspace(req.workspace),
        }),
      ),
  };
}
