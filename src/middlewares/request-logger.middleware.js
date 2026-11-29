import { randomUUID } from 'node:crypto';
import { logger } from '../utils/logger.js';
/**
 * Assigns a request id, echoes it in `x-request-id`, and logs one line per
 * completed request. Bodies, cookies and headers are never logged.
 */
export function requestLogger() {
    return (req, res, next) => {
        const requestId = randomUUID();
        req.requestId = requestId;
        res.setHeader('x-request-id', requestId);
        const startedAt = process.hrtime.bigint();
        res.on('finish', () => {
            const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
            logger.info('http_request', {
                requestId,
                method: req.method,
                path: req.originalUrl.split('?')[0],
                status: res.statusCode,
                durationMs: Math.round(durationMs * 10) / 10,
                ip: req.ip,
                customerId: req.auth?.customerId,
            });
        });
        next();
    };
}
