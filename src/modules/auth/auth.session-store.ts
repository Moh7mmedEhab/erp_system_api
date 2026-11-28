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
  constructor(private readonly ttlSeconds: number) {
    super();
    const cleanup = setInterval(() => {
      pool
        .query('DELETE FROM sessions WHERE expires_at <= now()')
        .catch((error: unknown) =>
          logger.error('session_cleanup_failed', {
            message: error instanceof Error ? error.message : String(error),
          }),
        );
    }, CLEANUP_INTERVAL_MS);
    cleanup.unref();
  }

  override get(
    sid: string,
    callback: (err: unknown, session?: session.SessionData | null) => void,
  ): void {
    const sidHash = hashOpaqueToken(sid);
    pool
      .query<{ data: session.SessionData }>(
        'SELECT data FROM sessions WHERE sid_hash = $1 AND expires_at > now()',
        [sidHash],
      )
      .then((result) => {
        const row = result.rows[0];
        callback(null, row ? row.data : null);
      })
      .catch((error: unknown) => callback(error));
  }

  override set(
    sid: string,
    sessionData: session.SessionData,
    callback?: (err?: unknown) => void,
  ): void {
    const sidHash = hashOpaqueToken(sid);
    const expiresAt = sessionData.cookie.expires
      ? new Date(sessionData.cookie.expires)
      : new Date(Date.now() + this.ttlSeconds * 1000);

    pool
      .query(
        `INSERT INTO sessions (sid_hash, data, expires_at)
         VALUES ($1, $2, $3)
         ON CONFLICT (sid_hash) DO UPDATE
           SET data = EXCLUDED.data, expires_at = EXCLUDED.expires_at`,
        [sidHash, sessionData, expiresAt],
      )
      .then(() => callback?.())
      .catch((error: unknown) => callback?.(error));
  }

  override destroy(sid: string, callback?: (err?: unknown) => void): void {
    const sidHash = hashOpaqueToken(sid);
    pool
      .query('DELETE FROM sessions WHERE sid_hash = $1', [sidHash])
      .then(() => callback?.())
      .catch((error: unknown) => callback?.(error));
  }

  override touch(
    sid: string,
    sessionData: session.SessionData,
    callback?: () => void,
  ): void {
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
