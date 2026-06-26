import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';

/**
 * Standard error response format for all BFF errors.
 */
export interface ErrorResponse {
  error: string;
  details: string | object;
}

/**
 * Checks if an error is a SyntaxError from the JSON body parser.
 * Express's body-parser sets `type` and `status` on the error when JSON parsing fails.
 */
function isMalformedJsonError(err: unknown): err is SyntaxError & { status: number; type: string } {
  return (
    err instanceof SyntaxError &&
    'status' in err &&
    (err as { status: number }).status === 400 &&
    'body' in err
  );
}

/**
 * Checks if an error is a ZodError.
 * Uses both instanceof and duck-typing (name + issues array) for robustness
 * across different module resolution scenarios.
 */
function isZodError(err: unknown): err is ZodError {
  if (err instanceof ZodError) return true;
  // Duck-type check for cases where instanceof fails due to multiple module copies
  return (
    err instanceof Error &&
    err.name === 'ZodError' &&
    'issues' in err &&
    Array.isArray((err as ZodError).issues)
  );
}

/**
 * Global error-handling middleware for the BFF.
 *
 * Handles:
 * 1. Malformed JSON from body-parser → 400 "Malformed JSON"
 * 2. Zod validation errors → 400 "Validation failed" with field-level details
 * 3. All other errors → 500 "Internal server error"
 *
 * No stack traces are exposed in production.
 */
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  // 1. Malformed JSON (body-parser SyntaxError)
  if (isMalformedJsonError(err)) {
    const response: ErrorResponse = {
      error: 'Malformed JSON',
      details: err.message,
    };
    res.status(400).json(response);
    return;
  }

  // 2. Zod validation error
  if (isZodError(err)) {
    const response: ErrorResponse = {
      error: 'Validation failed',
      details: err.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    };
    res.status(400).json(response);
    return;
  }

  // 3. All other errors → 500
  const isProduction = process.env.NODE_ENV === 'production';
  const response: ErrorResponse = {
    error: 'Internal server error',
    details: isProduction
      ? 'An unexpected error occurred'
      : err instanceof Error
        ? err.message
        : 'An unexpected error occurred',
  };
  res.status(500).json(response);
}
