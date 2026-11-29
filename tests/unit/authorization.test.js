import { describe, expect, it, vi } from 'vitest';
import { authorize, isPermissionKey } from '../../src/middlewares/authorization.middleware.js';
import { ApiError } from '../../src/utils/api-error.js';
function requestWith(permissions) {
    return {
        auth: {
            customerId: 'user-1',
            email: 'user@example.com',
            status: 'active',
            roles: ['staff'],
            permissions: new Set(permissions),
        },
    };
}
const response = {};
describe('authorize middleware', () => {
    it('allows a request with the required permission', () => {
        const next = vi.fn();
        authorize('notes:read')(requestWith(['notes:read']), response, next);
        expect(next).toHaveBeenCalledWith();
    });
    it('rejects a request missing the permission with 403', () => {
        const next = vi.fn();
        authorize('notes:delete')(requestWith(['notes:read']), response, next);
        const error = next.mock.calls[0]?.[0];
        expect(error).toBeInstanceOf(ApiError);
        expect(error.statusCode).toBe(403);
    });
    it('requires every listed permission (AND semantics)', () => {
        const next = vi.fn();
        authorize('notes:read', 'notes:update')(requestWith(['notes:read']), response, next);
        const error = next.mock.calls[0]?.[0];
        expect(error).toBeInstanceOf(ApiError);
        expect(error.statusCode).toBe(403);
    });
    it('rejects unauthenticated requests with 401', () => {
        const next = vi.fn();
        authorize('notes:read')({}, response, next);
        const error = next.mock.calls[0]?.[0];
        expect(error).toBeInstanceOf(ApiError);
        expect(error.statusCode).toBe(401);
    });
    it('recognizes only catalog permission keys', () => {
        expect(isPermissionKey('notes:read')).toBe(true);
        expect(isPermissionKey('notes:destroy')).toBe(false);
        expect(isPermissionKey('admin')).toBe(false);
    });
});
