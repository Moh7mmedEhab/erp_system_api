import { describe, expect, it, vi } from 'vitest';
import { csrfProtection } from '../../src/middlewares/csrf.middleware.js';
import { ApiError } from '../../src/utils/api-error.js';

function runCsrf(req) {
    const next = vi.fn();
    csrfProtection()(req, {}, next);
    return next;
}

describe('CSRF protection', () => {
    it('rejects unsafe authenticated sessions that have no CSRF token', () => {
        const next = runCsrf({
            method: 'POST',
            path: '/api/v1/customers',
            session: { customerId: 'customer-1' },
            get: () => undefined,
        });

        expect(next.mock.calls[0]?.[0]).toBeInstanceOf(ApiError);
        expect(next.mock.calls[0]?.[0].code).toBe('CSRF_FAILED');
    });

    it('lets anonymous protected requests reach authentication', () => {
        const next = runCsrf({
            method: 'POST',
            path: '/api/v1/customers',
            session: {},
            get: () => undefined,
        });

        expect(next).toHaveBeenCalledWith();
    });

    it('still exempts the public login endpoint', () => {
        const next = runCsrf({
            method: 'POST',
            path: '/api/v1/auth/login',
            session: { customerId: 'customer-1' },
            get: () => undefined,
        });

        expect(next).toHaveBeenCalledWith();
    });
});
