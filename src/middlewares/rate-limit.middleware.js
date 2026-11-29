import { createHash } from 'node:crypto';
import { ApiError } from '../utils/api-error.js';
import { pool } from '../config/db.js';
import { logger } from '../utils/logger.js';
/**
 * Fixed-window rate limiter backed by PostgreSQL so all serverless instances
 * share the same counters. Only a hash of the IP and optional account key is
 * persisted or logged.
 */
export function createRateLimiter(options) {
    const { windowMs, max, keyPrefix, message = 'Too many requests, please try again later' } = options;
    return async (req, res, next) => {
        const clientIp = req.ip ?? 'unknown';
        const identity = options.keyGenerator ? options.keyGenerator(req) : (req.ip ?? 'unknown');
        const keyHash = createHash('sha256').update(`${keyPrefix}:${identity}`).digest('hex');
        let bucket;
        try {
            const result = await pool.query(
                `WITH expired AS (
                   DELETE FROM rate_limit_buckets WHERE expires_at <= now()
                   RETURNING key_hash
                 ), candidate AS (
                   SELECT $1::text AS key_hash,
                          1::integer AS hit_count,
                          now() + ($2::double precision * interval '1 millisecond') AS expires_at
                   FROM (SELECT count(*) FROM expired) AS cleanup
                 )
                 INSERT INTO rate_limit_buckets (key_hash, hit_count, expires_at)
                 SELECT key_hash, hit_count, expires_at FROM candidate
                 ON CONFLICT (key_hash) DO UPDATE SET
                   hit_count = CASE
                     WHEN rate_limit_buckets.expires_at <= now() THEN 1
                     ELSE LEAST(rate_limit_buckets.hit_count + 1, $3 + 1)
                   END,
                   expires_at = CASE
                     WHEN rate_limit_buckets.expires_at <= now() THEN EXCLUDED.expires_at
                     ELSE rate_limit_buckets.expires_at
                   END
                 RETURNING hit_count, expires_at`,
                [keyHash, windowMs, max],
            );
            bucket = result.rows[0];
        }
        catch (error) {
            logger.error('rate_limit_store_failed', {
                ip: clientIp,
                keyHash,
                message: error instanceof Error ? error.message : 'unknown database error',
            });
            next(new ApiError(503, 'RATE_LIMIT_UNAVAILABLE', 'Rate limiting is temporarily unavailable'));
            return;
        }

        if (!bucket) {
            next(ApiError.internal());
            return;
        }
        const blocked = bucket.hit_count > max;
        logger.info('rate_limit_check', { ip: clientIp, keyHash, allowed: !blocked });
        if (options.skipSuccessfulRequests) {
            res.once('finish', () => {
                if (res.statusCode < 200 || res.statusCode >= 300)
                    return;
                pool.query(
                    `UPDATE rate_limit_buckets
                     SET hit_count = GREATEST(hit_count - 1, 0)
                     WHERE key_hash = $1 AND expires_at > now()`,
                    [keyHash],
                ).catch((error) => logger.error('rate_limit_success_decrement_failed', {
                    ip: clientIp,
                    keyHash,
                    message: error instanceof Error ? error.message : 'unknown database error',
                }));
            });
        }
        res.setHeader('X-RateLimit-Limit', String(max));
        res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - bucket.hit_count)));
        if (blocked) {
            const expiresAt = new Date(bucket.expires_at).getTime();
            res.setHeader('Retry-After', String(Math.max(1, Math.ceil((expiresAt - Date.now()) / 1000))));
            next(new ApiError(429, 'RATE_LIMITED', message));
            return;
        }
        next();
    };
}
