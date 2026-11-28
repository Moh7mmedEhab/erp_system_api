import type { Request, RequestHandler } from 'express';
import { ApiError } from '../utils/api-error.js';

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  keyPrefix: string;
  message?: string;
  keyGenerator?: (req: Request) => string;
}

interface Bucket {
  hits: number[];
}

/**
 * Small in-process fixed-window limiter. A single Node instance is the current
 * deployment target; a shared store (Redis) is only needed when the API is
 * scaled horizontally.
 */
export function createRateLimiter(options: RateLimitOptions): RequestHandler {
  const buckets = new Map<string, Bucket>();
  const { windowMs, max, keyPrefix, message = 'Too many requests, please try again later' } =
    options;

  const cleanup = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, bucket] of buckets) {
      bucket.hits = bucket.hits.filter((hit) => hit > cutoff);
      if (bucket.hits.length === 0) buckets.delete(key);
    }
  }, windowMs);
  cleanup.unref();

  return (req, res, next) => {
    const identity = options.keyGenerator ? options.keyGenerator(req) : (req.ip ?? 'unknown');
    const key = `${keyPrefix}:${identity}`;
    const now = Date.now();
    const cutoff = now - windowMs;

    const bucket = buckets.get(key) ?? { hits: [] };
    bucket.hits = bucket.hits.filter((hit) => hit > cutoff);

    if (bucket.hits.length >= max) {
      const oldest = bucket.hits[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      buckets.set(key, bucket);
      res.setHeader('Retry-After', String(retryAfterSeconds));
      next(new ApiError(429, 'RATE_LIMITED', message));
      return;
    }

    bucket.hits.push(now);
    buckets.set(key, bucket);
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - bucket.hits.length)));
    next();
  };
}
