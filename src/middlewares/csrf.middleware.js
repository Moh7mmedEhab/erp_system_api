import { safeCompare } from '../utils/password.js';
import { ApiError } from '../utils/api-error.js';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
/**
 * Endpoints that must work before an authenticated session exists. They are
 * either idempotent-looking credential submissions (login/signup) or protected
 * by a single-use secret token (verification/reset).
 */
const CSRF_EXEMPT_PATHS = new Set([
    '/api/v1/auth/signup',
    '/api/v1/auth/login',
    '/api/v1/auth/verify-email',
    '/api/v1/auth/resend-verification',
    '/api/v1/auth/forgot-password',
    '/api/v1/auth/forgot-password/verify',
    '/api/v1/auth/reset-password',
]);
/**
 * Synchronizer-token CSRF protection for session-authenticated mutations.
 * The token is generated at login, returned to the client, and must be sent
 * back in the `x-csrf-token` header.
 */
export function csrfProtection() {
    return (req, _res, next) => {
        if (SAFE_METHODS.has(req.method) || CSRF_EXEMPT_PATHS.has(req.path)) {
            next();
            return;
        }
        const sessionToken = req.session.csrfToken;
        if (!sessionToken) {
            if (req.session.customerId) {
                next(new ApiError(403, 'CSRF_FAILED', 'Missing CSRF token (x-csrf-token header)'));
                return;
            }
            // Requests without an authenticated session continue to the route's
            // authentication middleware and receive the usual 401 response.
            next();
            return;
        }
        const headerToken = req.get('x-csrf-token');
        if (!headerToken || !safeCompare(headerToken, sessionToken)) {
            next(new ApiError(403, 'CSRF_FAILED', 'Missing or invalid CSRF token (x-csrf-token header)'));
            return;
        }
        next();
    };
}
