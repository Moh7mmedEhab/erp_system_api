import { ApiError } from '../utils/api-error.js';
/**
 * Small in-process fixed-window limiter. A single Node instance is the current
 * deployment target; a shared store (Redis) is only needed when the API is
 * scaled horizontally.
 */
export function createRateLimiter(options) {
    const buckets = new Map();
    const { windowMs, max, keyPrefix, message = 'Too many requests, please try again later', store } = options;
    const cleanup = setInterval(() => {
        const cutoff = Date.now() - windowMs;
        for (const [key, bucket] of buckets) {
            bucket.hits = bucket.hits.filter((hit) => hit > cutoff);
            if (bucket.hits.length === 0)
                buckets.delete(key);
        }
    }, windowMs);
    cleanup.unref();
    const respond = (hits, resetAt, res, next) => {
        if (hits > max) {
            const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));
            res.setHeader('Retry-After', String(retryAfterSeconds));
            next(new ApiError(429, 'RATE_LIMITED', message));
            return;
        }
        res.setHeader('X-RateLimit-Limit', String(max));
        res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - hits)));
        next();
    };
    return (req, res, next) => {
        const identity = options.keyGenerator ? options.keyGenerator(req) : (req.ip ?? 'unknown');
        const key = `${keyPrefix}:${identity}`;
        const now = Date.now();
        if (store) {
            store.consume(key, windowMs)
                .then(({ hits, resetAt }) => respond(hits, resetAt, res, next))
                .catch(() => next(new ApiError(503, 'SERVICE_UNAVAILABLE', 'Request protection is temporarily unavailable')));
            return;
        }
        const cutoff = now - windowMs;
        const bucket = buckets.get(key) ?? { hits: [] };
        bucket.hits = bucket.hits.filter((hit) => hit > cutoff);
        bucket.hits.push(now);
        buckets.set(key, bucket);
        respond(bucket.hits.length, (bucket.hits[0] ?? now) + windowMs, res, next);
    };
}
