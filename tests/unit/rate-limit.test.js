import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createRateLimiter } from '../../src/middlewares/rate-limit.middleware.js';
import { ApiError } from '../../src/utils/api-error.js';

const { query, logInfo, logError } = vi.hoisted(() => ({
    query: vi.fn(),
    logInfo: vi.fn(),
    logError: vi.fn(),
}));

vi.mock('../../src/config/db.js', () => ({ pool: { query } }));
vi.mock('../../src/utils/logger.js', () => ({
    logger: { info: logInfo, error: logError },
}));

function fakeResponse() {
    return {
        statusCode: 200,
        setHeader: vi.fn(),
        once: vi.fn(),
    };
}

describe('PostgreSQL rate limiter', () => {
    beforeEach(() => {
        query.mockReset();
        logInfo.mockReset();
        logError.mockReset();
        query.mockResolvedValue({
            rows: [{ hit_count: 1, expires_at: new Date(Date.now() + 60_000) }],
        });
    });

    it('increments a shared hashed bucket and blocks requests beyond the limit', async () => {
        query.mockResolvedValueOnce({ rows: [{ hit_count: 1, expires_at: new Date(Date.now() + 60_000) }] });
        query.mockResolvedValueOnce({ rows: [{ hit_count: 2, expires_at: new Date(Date.now() + 60_000) }] });
        query.mockResolvedValueOnce({ rows: [{ hit_count: 3, expires_at: new Date(Date.now() + 60_000) }] });
        const limiter = createRateLimiter({ windowMs: 60_000, max: 2, keyPrefix: 'test' });
        const req = { ip: '203.0.113.10' };
        const res = fakeResponse();
        const first = vi.fn();
        const second = vi.fn();
        const third = vi.fn();

        await limiter(req, res, first);
        await limiter(req, res, second);
        await limiter(req, res, third);

        expect(first).toHaveBeenCalledWith();
        expect(second).toHaveBeenCalledWith();
        const error = third.mock.calls[0]?.[0];
        expect(error).toBeInstanceOf(ApiError);
        expect(error.statusCode).toBe(429);
        expect(res.setHeader).toHaveBeenCalledWith('Retry-After', expect.any(String));
        expect(query.mock.calls[0]?.[0]).toContain('rate_limit_buckets');
        expect(query.mock.calls[0]?.[1][0]).toMatch(/^[a-f0-9]{64}$/);
    });

    it('uses independent hashes for different client identities and logs no raw identity', async () => {
        const limiter = createRateLimiter({ windowMs: 60_000, max: 1, keyPrefix: 'test' });
        const first = vi.fn();
        const second = vi.fn();

        await limiter({ ip: '198.51.100.1' }, fakeResponse(), first);
        await limiter({ ip: '198.51.100.2' }, fakeResponse(), second);

        const firstHash = query.mock.calls[0]?.[1][0];
        const secondHash = query.mock.calls[1]?.[1][0];
        expect(firstHash).not.toBe(secondHash);
        expect(logInfo).toHaveBeenCalledWith('rate_limit_check', {
            ip: '198.51.100.1',
            keyHash: firstHash,
            allowed: true,
        });
        expect(JSON.stringify(logInfo.mock.calls)).not.toContain('test:198.51.100.1');
    });

    it('decrements successful login requests after the response finishes', async () => {
        const limiter = createRateLimiter({
            windowMs: 60_000,
            max: 2,
            keyPrefix: 'auth:login',
            skipSuccessfulRequests: true,
        });
        const response = fakeResponse();
        const next = vi.fn();
        await limiter({ ip: '203.0.113.11' }, response, next);

        expect(response.once).toHaveBeenCalledWith('finish', expect.any(Function));
        const finish = response.once.mock.calls[0]?.[1];
        finish();
        await vi.waitFor(() => expect(query).toHaveBeenCalledTimes(2));
        expect(query.mock.calls[1]?.[0]).toContain('GREATEST(hit_count - 1, 0)');
        expect(query.mock.calls[1]?.[1]).toEqual(query.mock.calls[0]?.[1].slice(0, 1));
    });
});
