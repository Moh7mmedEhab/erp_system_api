import type { ErrorRequestHandler, NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';
import { isProduction } from '../config/env.js';
import { ApiError, type ErrorCode } from '../utils/api-error.js';
import { logger } from '../utils/logger.js';
import { removeRequestUploads } from './upload.middleware.js';

interface PgErrorLike {
  code?: string;
  constraint?: string;
  detail?: string;
}

const UNIQUE_CONSTRAINT_MESSAGES: Record<string, string> = {
  customers_email_key: 'An account with this email already exists',
  employees_email_key: 'An employee with this email already exists',
  products_sku_key: 'A product with this SKU already exists',
  services_code_key: 'A service with this code already exists',
  roles_name_key: 'A role with this name already exists',
  bills_bill_number_key: 'A bill with this number already exists',
  email_verification_tokens_hash_key: 'Verification token already used',
  password_reset_tokens_hash_key: 'Password reset token already used',
};

const FOREIGN_KEY_MESSAGES: Record<string, string> = {
  notes_employee_id_fkey: 'The referenced employee does not exist',
  notes_created_by_fkey: 'The referenced customer does not exist',
  customers_employee_id_fkey: 'The referenced employee does not exist',
  bills_created_by_fkey: 'The referenced customer does not exist',
  bill_items_product_id_fkey: 'The referenced product does not exist',
  customer_roles_role_id_fkey: 'The role is still assigned to customers and cannot be removed',
};

function isPgError(error: unknown): error is PgErrorLike {
  return typeof error === 'object' && error !== null && 'code' in error;
}

function isBodyParserError(error: unknown): error is { type: string; status?: number } {
  return (
    typeof error === 'object' &&
    error !== null &&
    'type' in error &&
    typeof (error as { type: unknown }).type === 'string'
  );
}

interface NormalizedError {
  status: number;
  code: ErrorCode;
  message: string;
  details?: unknown;
}

function normalize(error: unknown): NormalizedError {
  if (error instanceof ApiError) {
    const result: NormalizedError = {
      status: error.statusCode,
      code: error.code,
      message: error.message,
    };
    if (error.details !== undefined) result.details = error.details;
    return result;
  }

  if (error instanceof ZodError) {
    return {
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Request validation failed',
      details: error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    };
  }

  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return { status: 413, code: 'PAYLOAD_TOO_LARGE', message: 'Uploaded image is too large' };
    }
    if (error.code === 'LIMIT_UNEXPECTED_FILE') {
      return {
        status: 400,
        code: 'VALIDATION_ERROR',
        message: `Unexpected file field "${error.field ?? 'unknown'}"`,
      };
    }
    return { status: 400, code: 'VALIDATION_ERROR', message: `Upload error: ${error.code}` };
  }

  if (isBodyParserError(error)) {
    if (error.type === 'entity.too.large') {
      return { status: 413, code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large' };
    }
    if (error.type === 'entity.parse.failed') {
      return { status: 400, code: 'VALIDATION_ERROR', message: 'Malformed JSON body' };
    }
    if (error.type === 'encoding.unsupported' || error.type === 'charset.unsupported') {
      return {
        status: 415,
        code: 'UNSUPPORTED_MEDIA_TYPE',
        message: 'Unsupported request encoding',
      };
    }
  }

  if (isPgError(error)) {
    switch (error.code) {
      case '23505':
        return {
          status: 409,
          code: 'CONFLICT',
          message:
            (error.constraint && UNIQUE_CONSTRAINT_MESSAGES[error.constraint]) ??
            'A record with these values already exists',
        };
      case '23503':
        return {
          status: 409,
          code: 'CONFLICT',
          message:
            (error.constraint && FOREIGN_KEY_MESSAGES[error.constraint]) ??
            'The operation conflicts with a related record',
        };
      case '23514':
      case '23502':
      case '22P02':
      case '22003':
      case '22007':
      case '22008':
        return {
          status: 400,
          code: 'VALIDATION_ERROR',
          message: 'The submitted data violates a database constraint',
        };
      default:
        break;
    }
  }

  return { status: 500, code: 'INTERNAL_ERROR', message: 'Internal server error' };
}

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: `Route ${req.method} ${req.path} not found`,
    },
  });
}

export const errorHandler: ErrorRequestHandler = (
  error: unknown,
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  // A request can fail after Multer has already written a file to disk (for
  // example a validation error on the remaining fields). Never leave it behind.
  removeRequestUploads(req);

  if (res.headersSent) {
    next(error);
    return;
  }

  const normalized = normalize(error);

  if (normalized.status >= 500) {
    logger.error('unhandled_error', {
      requestId: req.requestId,
      method: req.method,
      path: req.path,
      error: error instanceof Error ? error : { message: String(error) },
    });
  }

  const body: {
    success: false;
    error: { code: ErrorCode; message: string; details?: unknown };
  } = {
    success: false,
    error: { code: normalized.code, message: normalized.message },
  };

  if (normalized.details !== undefined) {
    body.error.details = normalized.details;
  }

  if (!isProduction && normalized.status >= 500 && error instanceof Error) {
    body.error.details = { stack: error.stack };
  }

  res.status(normalized.status).json(body);
};
