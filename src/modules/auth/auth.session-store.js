import session from 'express-session';
import { pool } from '../../config/db.js';
import { hashOpaqueToken } from '../../utils/tokens.js';
import { logger } from '../../utils/logger.js';
const CLEANUP_INTERVAL_MS = 15 * 60 * 1000;
/**
 * PostgreSQL-backed session store.
 *
 * Only the SHA-256 hash of the session id is persisted, so a database leak does
 * not hand over usable session cookies. Expired rows are pruned periodically
 * and ignored on read.
 */
export class PgSessionStore extends session.Store {
    ttlSeconds;
    constructor(ttlSeconds) {
        super();
        this.ttlSeconds = ttlSeconds;
        const cleanup = setInterval(() => {
            pool
                .query('DELETE FROM sessions WHERE expires_at <= now()')
                .catch((error) => logger.error('session_cleanup_failed', {
                message: error instanceof Error ? error.message : String(error),
            }));
        }, CLEANUP_INTERVAL_MS);
        cleanup.unref();
    }
    get(sid, callback) {
        const sidHash = hashOpaqueToken(sid);
        pool
            .query('SELECT data FROM sessions WHERE sid_hash = $1 AND expires_at > now()', [sidHash])
            .then((result) => {
            const row = result.rows[0];
            callback(null, row ? row.data : null);
        })
            .catch((error) => callback(error));
    }
    set(sid, sessionData, callback) {
        const sidHash = hashOpaqueToken(sid);
        const expiresAt = sessionData.cookie.expires
            ? new Date(sessionData.cookie.expires)
            : new Date(Date.now() + this.ttlSeconds * 1000);
        pool
            .query(`INSERT INTO sessions (sid_hash, data, expires_at)
         VALUES ($1, $2, $3)
         ON CONFLICT (sid_hash) DO UPDATE
           SET data = EXCLUDED.data, expires_at = EXCLUDED.expires_at`, [sidHash, sessionData, expiresAt])
            .then(() => callback?.())
            .catch((error) => callback?.(error));
    }
    destroy(sid, callback) {
        const sidHash = hashOpaqueToken(sid);
        pool
            .query('DELETE FROM sessions WHERE sid_hash = $1', [sidHash])
            .then(() => callback?.())
            .catch((error) => callback?.(error));
    }
    touch(sid, sessionData, callback) {
        const sidHash = hashOpaqueToken(sid);
        const expiresAt = sessionData.cookie.expires
            ? new Date(sessionData.cookie.expires)
            : new Date(Date.now() + this.ttlSeconds * 1000);
        pool
            .query('UPDATE sessions SET expires_at = $2 WHERE sid_hash = $1', [sidHash, expiresAt])
            .then(() => callback?.())
            .catch(() => callback?.());
    }
}
