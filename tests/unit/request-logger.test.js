import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestLogger } from '../../src/middlewares/request-logger.middleware.js';
import { logger } from '../../src/utils/logger.js';

describe('request logger', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('logs the full path without query parameters', () => {
        const log = vi.spyOn(logger, 'info').mockImplementation(() => {});
        let finish;
        const request = {
            method: 'GET',
            path: '/login-history',
            originalUrl: '/api/v1/auth/login-history?email=private@example.com',
            ip: '127.0.0.1',
        };
        const response = {
            statusCode: 200,
            setHeader: vi.fn(),
            on: vi.fn((event, callback) => {
                if (event === 'finish')
                    finish = callback;
            }),
        };
        const next = vi.fn();

        requestLogger()(request, response, next);
        finish();

        expect(next).toHaveBeenCalledOnce();
        expect(log).toHaveBeenCalledWith('http_request', expect.objectContaining({
            path: '/api/v1/auth/login-history',
        }));
        expect(JSON.stringify(log.mock.calls)).not.toContain('private@example.com');
    });
});
