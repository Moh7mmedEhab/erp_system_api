import { describe, expect, it, vi } from 'vitest';
import { createRateLimiter } from '../../src/middlewares/rate-limit.middleware.js';
import { ApiError } from '../../src/utils/api-error.js';
function fakeResponse() {
    return { setHeader: vi.fn() };
}
describe('rate limiter', () => {
    it('allows requests up to the limit and then blocks', () => {
        const limiter = createRateLimiter({ windowMs: 60_000, max: 2, keyPrefix: 'test' });
        const req = { ip: '203.0.113.10' };
        const res = fakeResponse();
        const first = vi.fn();
        const second = vi.fn();
        const third = vi.fn();
        limiter(req, res, first);
        limiter(req, res, second);
        limiter(req, res, third);
        expect(first).toHaveBeenCalledWith();
        expect(second).toHaveBeenCalledWith();
        const error = third.mock.calls[0]?.[0];
        expect(error).toBeInstanceOf(ApiError);
        expect(error.statusCode).toBe(429);
        expect(res.setHeader).toHaveBeenCalledWith('Retry-After', expect.any(String));
    });
    it('tracks identities independently', () => {
        const limiter = createRateLimiter({ windowMs: 60_000, max: 1, keyPrefix: 'test' });
        const res = fakeResponse();
        const firstIp = vi.fn();
        const secondIp = vi.fn();
        limiter({ ip: '198.51.100.1' }, res, firstIp);
        limiter({ ip: '198.51.100.2' }, res, secondIp);
        expect(firstIp).toHaveBeenCalledWith();
        expect(secondIp).toHaveBeenCalledWith();
    });
    it('supports a custom key generator', () => {
        const limiter = createRateLimiter({
            windowMs: 60_000,
            max: 1,
            keyPrefix: 'test',
            keyGenerator: (req) => String(req.headers['x-api-key'] ?? 'anonymous'),
        });
        const res = fakeResponse();
        const first = vi.fn();
        const second = vi.fn();
        const other = vi.fn();
        limiter({ headers: { 'x-api-key': 'a' } }, res, first);
        limiter({ headers: { 'x-api-key': 'a' } }, res, second);
        limiter({ headers: { 'x-api-key': 'b' } }, res, other);
        expect(first).toHaveBeenCalledWith();
        expect(second.mock.calls[0]?.[0]).toBeInstanceOf(ApiError);
        expect(other).toHaveBeenCalledWith();
    });
});
