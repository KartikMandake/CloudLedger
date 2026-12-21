import { z } from 'zod';
import { AppError } from '../utils/app-error.js';

const email = z
  .string()
  .trim()
  .max(254)
  .email('Enter a valid email address.')
  .transform((value) => value.toLowerCase());
const password = z
  .string()
  .min(12, 'Use at least 12 characters.')
  .refine(
    (value) => Buffer.byteLength(value, 'utf8') <= 72,
    'Use at most 72 UTF-8 bytes for the password.',
  );
export const registerSchema = z
  .object({
    displayName: z
      .string()
      .trim()
      .min(2, 'Enter at least 2 characters.')
      .max(80),
    workspaceName: z
      .string()
      .trim()
      .min(2, 'Enter at least 2 characters.')
      .max(80),
    email,
    password,
  })
  .strict();
export const loginSchema = z
  .object({
    email,
    password: z
      .string()
      .min(1)
      .refine(
        (value) => Buffer.byteLength(value, 'utf8') <= 72,
        'Password is too long.',
      ),
  })
  .strict();

export function validateBody(schema) {
  return (req, _res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const error = new AppError(
        'Please correct the highlighted fields.',
        400,
        'VALIDATION_ERROR',
      );
      error.fields = Object.fromEntries(
        result.error.issues.map((issue) => [
          issue.path[0] || 'form',
          issue.message,
        ]),
      );
      return next(error);
    }
    req.validatedBody = result.data;
    next();
  };
}
