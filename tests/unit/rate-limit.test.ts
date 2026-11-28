import { describe, expect, it, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import { createRateLimiter } from '../../src/middlewares/rate-limit.middleware.js';
import { ApiError } from '../../src/utils/api-error.js';

function fakeResponse(): Response {
  return { setHeader: vi.fn() } as unknown as Response;
}

describe('rate limiter', () => {
  it('allows requests up to the limit and then blocks', () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 2, keyPrefix: 'test' });
    const req = { ip: '203.0.113.10' } as Request;
    const res = fakeResponse();

    const first = vi.fn() as unknown as NextFunction;
    const second = vi.fn() as unknown as NextFunction;
    const third = vi.fn() as unknown as NextFunction;

    limiter(req, res, first);
    limiter(req, res, second);
    limiter(req, res, third);

    expect(first).toHaveBeenCalledWith();
    expect(second).toHaveBeenCalledWith();

    const error = (third as unknown as ReturnType<typeof vi.fn>).mock.calls[0]?.[0];
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).statusCode).toBe(429);
    expect(res.setHeader).toHaveBeenCalledWith('Retry-After', expect.any(String));
  });

  it('tracks identities independently', () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 1, keyPrefix: 'test' });
    const res = fakeResponse();

    const firstIp = vi.fn() as unknown as NextFunction;
    const secondIp = vi.fn() as unknown as NextFunction;

    limiter({ ip: '198.51.100.1' } as Request, res, firstIp);
    limiter({ ip: '198.51.100.2' } as Request, res, secondIp);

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

    const first = vi.fn() as unknown as NextFunction;
    const second = vi.fn() as unknown as NextFunction;
    const other = vi.fn() as unknown as NextFunction;

    limiter({ headers: { 'x-api-key': 'a' } } as unknown as Request, res, first);
    limiter({ headers: { 'x-api-key': 'a' } } as unknown as Request, res, second);
    limiter({ headers: { 'x-api-key': 'b' } } as unknown as Request, res, other);

    expect(first).toHaveBeenCalledWith();
    expect((second as unknown as ReturnType<typeof vi.fn>).mock.calls[0]?.[0]).toBeInstanceOf(ApiError);
    expect(other).toHaveBeenCalledWith();
  });
});
