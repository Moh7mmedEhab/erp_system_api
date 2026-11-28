import type { Request, RequestHandler } from 'express';
import { ApiError } from '../utils/api-error.js';
import { asyncHandler } from '../utils/async-handler.js';
import * as authService from '../modules/auth/auth.service.js';
import { destroySessionQuietly } from '../modules/auth/auth.session.js';

/**
 * Resolves the authenticated account (and its effective permissions) from the
 * database on every request. A session pointing at a deleted or disabled
 * account is destroyed immediately.
 */
export const authenticate: RequestHandler = asyncHandler(async (req, _res, next) => {
  const customerId = req.session.customerId;
  if (!customerId) {
    throw ApiError.unauthenticated();
  }

  const loaded = await authService.loadAuthContext(customerId);
  if (!loaded) {
    await destroySessionQuietly(req);
    throw ApiError.unauthenticated('Session is no longer valid');
  }

  req.auth = {
    customerId: loaded.account.id,
    email: loaded.account.email,
    status: loaded.account.status,
    roles: loaded.account.roles,
    permissions: loaded.permissions,
  };

  next();
});

export function requireAuthContext(req: Request): NonNullable<Request['auth']> {
  if (!req.auth) {
    throw ApiError.unauthenticated();
  }
  return req.auth;
}

export function requestContext(req: Request): { ip: string | null; userAgent: string | null } {
  return {
    ip: req.ip ?? null,
    userAgent: req.get('user-agent') ?? null,
  };
}
