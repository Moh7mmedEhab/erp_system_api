import multer from 'multer';
import { ZodError } from 'zod';
import { isProduction } from '../config/env.js';
import { ApiError } from '../utils/api-error.js';
import { asyncHandler } from '../utils/async-handler.js';
import { logger } from '../utils/logger.js';
import * as authService from '../modules/auth/auth.service.js';
import { removeRequestUploads } from './upload.middleware.js';
const UNIQUE_CONSTRAINT_MESSAGES = {
    customers_email_key: 'An account with this email already exists',
    employees_email_key: 'An employee with this email already exists',
    products_sku_key: 'A product with this SKU already exists',
    services_code_key: 'A service with this code already exists',
    roles_name_key: 'A role with this name already exists',
    bills_bill_number_key: 'A bill with this number already exists',
    email_verification_tokens_hash_key: 'Verification token already used',
    password_reset_tokens_hash_key: 'Password reset token already used',
};
const FOREIGN_KEY_MESSAGES = {
    notes_employee_id_fkey: 'The referenced employee does not exist',
    notes_created_by_fkey: 'The referenced customer does not exist',
    customers_employee_id_fkey: 'The referenced employee does not exist',
    bills_created_by_fkey: 'The referenced customer does not exist',
    bill_items_product_id_fkey: 'The referenced product does not exist',
    customer_roles_role_id_fkey: 'The role is still assigned to customers and cannot be removed',
};
function isPgError(error) {
    return typeof error === 'object' && error !== null && 'code' in error;
}
function isBodyParserError(error) {
    return (typeof error === 'object' &&
        error !== null &&
        'type' in error &&
        typeof error.type === 'string');
}

function normalizeMulterError(error) {
    if (error.code === 'LIMIT_FILE_SIZE') {
        return { status: 413, code: 'PAYLOAD_TOO_LARGE', message: 'Uploaded image is too large' };
    }
    if (error.code === 'LIMIT_UNEXPECTED_FILE') {
        return {
            status: 400,
            code: 'VALIDATION_ERROR',
            message: `Unexpected file field "${error.field ?? 'unknown'}"`,
        };
    }
    return { status: 400, code: 'VALIDATION_ERROR', message: `Upload error: ${error.code}` };
}

function normalizeBodyParserError(error) {
    if (error.type === 'entity.too.large') {
        return { status: 413, code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large' };
    }
    if (error.type === 'entity.parse.failed') {
        return { status: 400, code: 'VALIDATION_ERROR', message: 'Malformed JSON body' };
    }
    if (error.type === 'encoding.unsupported' || error.type === 'charset.unsupported') {
        return { status: 415, code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Unsupported request encoding' };
    }
    return null;
}

function normalizePgError(error) {
    switch (error.code) {
        case '23505':
            return {
                status: 409,
                code: 'CONFLICT',
                message: (error.constraint && UNIQUE_CONSTRAINT_MESSAGES[error.constraint]) ??
                    'A record with these values already exists',
            };
        case '23503':
            return {
                status: 409,
                code: 'CONFLICT',
                message: (error.constraint && FOREIGN_KEY_MESSAGES[error.constraint]) ??
                    'The operation conflicts with a related record',
            };
        case '23514':
        case '23502':
        case '22P02':
        case '22003':
        case '22007':
        case '22008':
            return {
                status: 400,
                code: 'VALIDATION_ERROR',
                message: 'The submitted data violates a database constraint',
            };
        default:
            return null;
    }
}

function normalize(error) {
    if (error instanceof ApiError) {
        const result = { status: error.statusCode, code: error.code, message: error.message };
        if (error.details !== undefined) result.details = error.details;
        return result;
    }
    if (error instanceof ZodError) {
        return {
            status: 400,
            code: 'VALIDATION_ERROR',
            message: 'Request validation failed',
            details: error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
        };
    }
    if (error instanceof multer.MulterError) {
        return normalizeMulterError(error);
    }
    if (isBodyParserError(error)) {
        const res = normalizeBodyParserError(error);
        if (res) return res;
    }
    if (isPgError(error)) {
        const res = normalizePgError(error);
        if (res) return res;
    }
    return { status: 500, code: 'INTERNAL_ERROR', message: 'Internal server error' };
}
export const notFoundHandler = asyncHandler(async (req, res) => {
    if (req.path === '/api' || req.path.startsWith('/api/')) {
        const customerId = req.session?.customerId;
        const account = customerId ? await authService.loadAuthContext(customerId) : null;
        if (!account) {
            res.status(401).json({
                success: false,
                error: { code: 'UNAUTHENTICATED', message: 'Authentication required' },
            });
            return;
        }
        res.status(404).json({
            success: false,
            error: { code: 'NOT_FOUND', message: 'API endpoint not found' },
        });
        return;
    }
    res.status(404).json({
        success: false,
        error: {
            code: 'NOT_FOUND',
            message: `Route ${req.method} ${req.path} not found`,
        },
    });
});
export const errorHandler = (error, req, res, next) => {
    // A request can fail after Multer has already written a file to disk (for
    // example a validation error on the remaining fields). Never leave it behind.
    removeRequestUploads(req);
    if (res.headersSent) {
        next(error);
        return;
    }
    const normalized = normalize(error);
    if (normalized.status >= 500) {
        logger.error('unhandled_error', {
            requestId: req.requestId,
            method: req.method,
            path: req.path,
            error: error instanceof Error ? error : { message: String(error) },
        });
    }
    const body = {
        success: false,
        error: { code: normalized.code, message: normalized.message },
    };
    if (normalized.details !== undefined) {
        body.error.details = normalized.details;
    }
    if (!isProduction && normalized.status >= 500 && error instanceof Error) {
        body.error.details = { stack: error.stack };
    }
    res.status(normalized.status).json(body);
};
