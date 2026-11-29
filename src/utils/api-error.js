export class ApiError extends Error {
    statusCode;
    code;
    details;
    isOperational;
    constructor(statusCode, code, message, details, isOperational = true) {
        super(message);
        this.name = 'ApiError';
        this.statusCode = statusCode;
        this.code = code;
        this.details = details;
        this.isOperational = isOperational;
        Error.captureStackTrace(this, ApiError);
    }
    static badRequest(message, details) {
        return new ApiError(400, 'VALIDATION_ERROR', message, details);
    }
    static unauthenticated(message = 'Authentication required') {
        return new ApiError(401, 'UNAUTHENTICATED', message);
    }
    static forbidden(message = 'You do not have permission to perform this action') {
        return new ApiError(403, 'FORBIDDEN', message);
    }
    static notFound(message = 'Resource not found') {
        return new ApiError(404, 'NOT_FOUND', message);
    }
    static conflict(message, details) {
        return new ApiError(409, 'CONFLICT', message, details);
    }
    static rateLimited(message = 'Too many requests') {
        return new ApiError(429, 'RATE_LIMITED', message);
    }
    static internal(message = 'Internal server error') {
        return new ApiError(500, 'INTERNAL_ERROR', message, undefined, false);
    }
}
