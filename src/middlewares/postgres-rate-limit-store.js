import { createHash } from 'node:crypto';
import { isProduction } from '../config/env.js';
import { pool } from '../config/db.js';

/** Shared fixed-window limiter storage for serverless production instances. */
export class PostgresRateLimitStore {
    constructor(db = pool) {
        this.db = db;
        this.cleanupCounter = 0;
    }

    async consume(key, windowMs) {
        const now = Date.now();
        const windowStart = Math.floor(now / windowMs) * windowMs;
        const resetAt = windowStart + windowMs;
        const keyHash = createHash('sha256').update(key).digest('hex');
        const result = await this.db.query(`INSERT INTO rate_limit_buckets
          (bucket_hash, window_started_at, hits, expires_at)
        VALUES ($1, $2, 1, $3)
        ON CONFLICT (bucket_hash, window_started_at)
        DO UPDATE SET hits = rate_limit_buckets.hits + 1
        RETURNING hits`, [keyHash, new Date(windowStart), new Date(resetAt)]);
        const row = result.rows[0];
        if (!row)
            throw new Error('Rate limit counter was not returned');

        this.cleanupCounter += 1;
        if (this.cleanupCounter >= 1000) {
            this.cleanupCounter = 0;
            void this.db.query('DELETE FROM rate_limit_buckets WHERE expires_at <= now()').catch(() => {});
        }

        return { hits: row.hits, resetAt };
    }
}

export const sharedRateLimitStore = isProduction ? new PostgresRateLimitStore() : undefined;
