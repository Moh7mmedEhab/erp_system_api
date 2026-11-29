import app from './app.js';
import { env } from './config/env.js';
import { checkDatabaseConnection, closePool } from './config/db.js';
import { logger } from './utils/logger.js';
import { getAdminAccountStatus } from './modules/auth/auth.repositories.js';
async function main() {
    await checkDatabaseConnection();
    logger.info('database_connected');
    try {
        logger.info('admin_account_status', await getAdminAccountStatus(env.SEED_ADMIN_EMAIL));
    }
    catch (error) {
        logger.warn('admin_account_status_unavailable', {
            message: error instanceof Error ? error.message : 'unknown database error',
        });
    }
    const server = app.listen(env.PORT, () => {
        logger.info('server_started', { port: env.PORT, env: env.NODE_ENV });
    });
    let shuttingDown = false;
    const shutdown = async (signal) => {
        if (shuttingDown)
            return;
        shuttingDown = true;
        logger.info('shutdown_started', { signal });
        server.close(async (error) => {
            if (error)
                logger.error('server_close_failed', { error });
            try {
                await closePool();
                logger.info('shutdown_complete');
                process.exit(error ? 1 : 0);
            }
            catch (poolError) {
                logger.error('pool_close_failed', { error: poolError });
                process.exit(1);
            }
        });
        // Do not hang forever on lingering keep-alive connections.
        setTimeout(() => process.exit(1), 10_000).unref();
    };
    process.on('SIGTERM', () => void shutdown('SIGTERM'));
    process.on('SIGINT', () => void shutdown('SIGINT'));
}
main().catch((error) => {
    logger.error('startup_failed', { error });
    process.exit(1);
});
