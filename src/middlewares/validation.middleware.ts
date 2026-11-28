import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';
import { ApiError } from '../utils/api-error.js';

export interface ValidationSchemas {
  body?: ZodType;
  params?: ZodType;
  query?: ZodType;
}

/**
 * Replaces request input with the parsed (and coerced) Zod output, so
 * controllers only ever see validated data.
 *
 * Express 5 exposes `req.query` through a prototype getter that re-parses the
 * URL on every access, so the parsed object is installed as an own property to
 * shadow it.
 */
export function validate(schemas: ValidationSchemas): RequestHandler {
  return (req, _res, next) => {
    try {
      if (schemas.params) {
        req.params = schemas.params.parse(req.params) as typeof req.params;
      }
      if (schemas.query) {
        const parsedQuery = schemas.query.parse(req.query);
        Object.defineProperty(req, 'query', {
          value: parsedQuery,
          writable: true,
          configurable: true,
          enumerable: true,
        });
      }
      if (schemas.body) {
        req.body = schemas.body.parse(req.body);
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function requireBodyObject(req: import('express').Request): void {
  if (req.body === undefined || req.body === null || typeof req.body !== 'object') {
    throw ApiError.badRequest('Request body must be a JSON object');
  }
}
