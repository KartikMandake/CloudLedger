import { randomBytes } from 'node:crypto';
import { doubleCsrf } from 'csrf-csrf';
import { AppError } from '../utils/app-error.js';

export function createCsrf(settings, clientOrigin) {
  const { generateCsrfToken, doubleCsrfProtection } = doubleCsrf({
    getSecret: () => settings.csrfSecret,
    getSessionIdentifier: (req) =>
      req.cookies[settings.names.auth] ||
      req.cookies[settings.names.anonymous] ||
      '',
    cookieName: settings.names.csrf,
    cookieOptions: {
      ...settings.cookie,
      maxAge: settings.authTtlSeconds * 1000,
    },
  });
  const issue = (req, res, overwrite = false) => {
    if (
      !req.cookies[settings.names.auth] &&
      !req.cookies[settings.names.anonymous]
    ) {
      const visitor = randomBytes(32).toString('hex');
      req.cookies[settings.names.anonymous] = visitor;
      res.cookie(settings.names.anonymous, visitor, {
        ...settings.cookie,
        maxAge: settings.authTtlSeconds * 1000,
      });
    }
    return generateCsrfToken(req, res, { overwrite });
  };
  const protect = (req, res, next) => {
    if (req.get('Origin') !== clientOrigin)
      return next(
        new AppError('Request origin is not allowed.', 403, 'CSRF_INVALID'),
      );
    if (!req.is('application/json'))
      return next(
        new AppError(
          'Use application/json for this request.',
          415,
          'UNSUPPORTED_MEDIA_TYPE',
        ),
      );
    if (
      !req.cookies[settings.names.auth] &&
      !req.cookies[settings.names.anonymous]
    )
      return next(
        new AppError('Refresh the page and try again.', 403, 'CSRF_INVALID'),
      );
    doubleCsrfProtection(req, res, next);
  };
  return { issue, protect };
}
