import { Router } from 'express';
import { env } from '../../config/env.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { authenticate } from '../../middlewares/authentication.middleware.js';
import { createRateLimiter } from '../../middlewares/rate-limit.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import * as authController from './auth.controller.js';
import { changePasswordSchema, forgotPasswordSchema, loginHistoryQuerySchema, loginSchema, resetPasswordSchema, signupSchema, verifyEmailSchema, verifyResetTokenSchema, } from './auth.validation.js';
const windowMs = env.AUTH_RATE_LIMIT_WINDOW_MINUTES * 60_000;
function authLimiter(keyPrefix, limiterOptions = {}) {
    return createRateLimiter({
        windowMs,
        max: env.AUTH_RATE_LIMIT_MAX,
        keyPrefix,
        message: 'Too many authentication attempts, please try again later',
        ...limiterOptions,
    });
}

function loginRateLimitKey(req) {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    return `${req.ip ?? 'unknown'}:${email}`;
}
export const authRouter = Router();
authRouter.post('/signup', authLimiter('auth:signup'), validate({ body: signupSchema }), asyncHandler(authController.signup));
authRouter.post('/verify-email', authLimiter('auth:verify-email'), validate({ body: verifyEmailSchema }), asyncHandler(authController.verifyEmail));
authRouter.post('/login', authLimiter('auth:login', {
    keyGenerator: loginRateLimitKey,
    skipSuccessfulRequests: true,
}), validate({ body: loginSchema }), asyncHandler(authController.login));
authRouter.post('/logout', authenticate, asyncHandler(authController.logout));
authRouter.get('/me', authenticate, asyncHandler(authController.me));
authRouter.get('/csrf', authenticate, asyncHandler(authController.csrfToken));
authRouter.post('/forgot-password', authLimiter('auth:forgot-password'), validate({ body: forgotPasswordSchema }), asyncHandler(authController.forgotPassword));
authRouter.post('/forgot-password/verify', authLimiter('auth:verify-reset'), validate({ body: verifyResetTokenSchema }), asyncHandler(authController.verifyResetToken));
authRouter.post('/reset-password', authLimiter('auth:reset-password'), validate({ body: resetPasswordSchema }), asyncHandler(authController.resetPassword));
authRouter.post('/change-password', authenticate, validate({ body: changePasswordSchema }), asyncHandler(authController.changePassword));
authRouter.get('/login-history', authenticate, validate({ query: loginHistoryQuerySchema }), asyncHandler(authController.loginHistory));
