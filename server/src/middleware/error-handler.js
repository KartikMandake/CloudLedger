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
  if (error.code === 'EBADCSRFTOKEN') {
    return res
      .status(403)
      .json(errorResponse('Refresh the page and try again.', 'CSRF_INVALID'));
  }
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
  if (error.name === 'CastError') {
    return res
      .status(400)
      .json(errorResponse('Invalid resource identifier.', 'INVALID_ID'));
  }
  if (error.name === 'ValidationError') {
    return res
      .status(400)
      .json(errorResponse('Invalid request data.', 'VALIDATION_ERROR'));
  }
  if (error.code === 11000) {
    return res
      .status(409)
      .json(
        errorResponse(
          'A conflicting record already exists.',
          'RESOURCE_CONFLICT',
        ),
      );
  }
  const known = error instanceof AppError;
  const status = known ? error.statusCode : 500;
  if (status >= 500)
    console.error('Request failed with an internal server error.');
  const body = errorResponse(
    known ? error.message : 'An unexpected error occurred',
    known ? error.code : 'INTERNAL_ERROR',
  );
  if (known && error.fields) body.error.fields = error.fields;
  return res.status(status).json(body);
}
