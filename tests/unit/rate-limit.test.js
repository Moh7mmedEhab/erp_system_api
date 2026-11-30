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
    it('shares the configured counter across limiter instances', async () => {
        let hits = 0;
        const store = {
            async consume() {
                hits += 1;
                return { hits, resetAt: Date.now() + 60_000 };
            },
        };
        const options = { windowMs: 60_000, max: 1, keyPrefix: 'shared', store };
        const firstLimiter = createRateLimiter(options);
        const secondLimiter = createRateLimiter(options);
        const req = { ip: '203.0.113.20' };
        const res = fakeResponse();
        const call = (limiter) => new Promise((resolve) => {
            limiter(req, res, (error) => resolve(error));
        });

        await expect(call(firstLimiter)).resolves.toBeUndefined();
        await expect(call(secondLimiter)).resolves.toMatchObject({ statusCode: 429 });
    });
    it('fails closed when the shared counter store is unavailable', async () => {
        const limiter = createRateLimiter({
            windowMs: 60_000,
            max: 1,
            keyPrefix: 'shared',
            store: { consume: async () => { throw new Error('database unavailable'); } },
        });
        const next = vi.fn();

        limiter({ ip: '203.0.113.21' }, fakeResponse(), next);
        await vi.waitFor(() => expect(next).toHaveBeenCalledOnce());

        expect(next.mock.calls[0]?.[0]).toMatchObject({ statusCode: 503 });
    });
});
