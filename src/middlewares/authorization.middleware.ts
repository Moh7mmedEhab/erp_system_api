import type { RequestHandler } from 'express';
import { PERMISSION_KEYS, type PermissionKey } from '../modules/roles/roles.constants.js';
import { ApiError } from '../utils/api-error.js';

const PERMISSION_SET = new Set<string>(PERMISSION_KEYS);

export function isPermissionKey(value: string): value is PermissionKey {
  return PERMISSION_SET.has(value);
}

/**
 * Requires every listed permission (AND semantics). Authorization is always
 * resolved from the database on the request, never from client input.
 */
export function authorize(...required: PermissionKey[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) {
      next(ApiError.unauthenticated());
      return;
    }
    const missing = required.filter((permission) => !req.auth?.permissions.has(permission));
    if (missing.length > 0) {
      next(
        ApiError.forbidden(
          `Missing required permission${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}`,
        ),
      );
      return;
    }
    next();
  };
}
