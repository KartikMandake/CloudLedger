import { AppError } from '../utils/app-error.js';
import { errorResponse } from '../utils/api-response.js';

export function notFound(req, _res, next) {
  next(
    new AppError(`Route ${req.method} ${req.path} not found`, 404, 'NOT_FOUND'),
  );
}

// Express requires all four parameters to recognize an error middleware.
export function errorHandler(error, _req, res, _next) {
  if (res.headersSent) return _next(error);
  if (error.type === 'entity.parse.failed') {
    return res
      .status(400)
      .json(errorResponse('Invalid JSON request body', 'INVALID_JSON'));
  }
  if (error.type === 'entity.too.large') {
    return res
      .status(413)
      .json(errorResponse('Request body exceeds 1 MB', 'PAYLOAD_TOO_LARGE'));
  }
  const known = error instanceof AppError;
  const status = known ? error.statusCode : 500;
  if (status >= 500)
    console.error('Request failed with an internal server error.');
  return res
    .status(status)
    .json(
      errorResponse(
        known ? error.message : 'An unexpected error occurred',
        known ? error.code : 'INTERNAL_ERROR',
      ),
    );
}
