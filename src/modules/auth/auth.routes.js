import { Router } from 'express';
import { env } from '../../config/env.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { authenticate } from '../../middlewares/authentication.middleware.js';
import { createRateLimiter } from '../../middlewares/rate-limit.middleware.js';
import { sharedRateLimitStore } from '../../middlewares/postgres-rate-limit-store.js';
import { validate } from '../../middlewares/validation.middleware.js';
import * as authController from './auth.controller.js';
import { changePasswordSchema, forgotPasswordSchema, loginHistoryQuerySchema, loginSchema, resendVerificationSchema, resetPasswordSchema, signupSchema, verifyEmailSchema, verifyResetTokenSchema, } from './auth.validation.js';
const windowMs = env.AUTH_RATE_LIMIT_WINDOW_MINUTES * 60_000;
function authLimiter(keyPrefix, max = env.AUTH_RATE_LIMIT_MAX) {
    return createRateLimiter({
        windowMs,
        max,
        keyPrefix,
        message: 'Too many authentication attempts, please try again later',
        store: sharedRateLimitStore,
    });
}
/**
 * One verification email per address per minute, regardless of source IP, so
 * the endpoint cannot be used to flood a third party's inbox. The key is built
 * from the raw body (this runs before validation), so normalise defensively and
 * fall through to the validator when the address is missing or not a string.
 */
const RESEND_WINDOW_MS = 60_000;
const resendAddressLimiter = createRateLimiter({
    windowMs: RESEND_WINDOW_MS,
    max: 1,
    keyPrefix: 'auth:resend-verification:address',
    keyGenerator: (req) => {
        const raw = req.body?.email;
        const email = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
        return email.slice(0, 320);
    },
    message: 'Too many verification emails requested for this address, please try again later',
    store: sharedRateLimitStore,
});
function limitResendsPerAddress(req, res, next) {
    const raw = req.body?.email;
    if (typeof raw !== 'string' || raw.trim() === '') {
        // Let the validation middleware produce the 400 instead of a 429.
        next();
        return;
    }
    resendAddressLimiter(req, res, next);
}
const loginAccountLimiter = createRateLimiter({
    windowMs,
    max: env.AUTH_RATE_LIMIT_MAX,
    keyPrefix: 'auth:login:account',
    keyGenerator: (req) => {
        const raw = req.body?.email;
        const email = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
        return email ? `email:${email.slice(0, 320)}` : `ip:${req.ip}`;
    },
    message: 'Too many authentication attempts for this account, please try again later',
    store: sharedRateLimitStore,
});
function limitLoginPerAccount(req, res, next) {
    const raw = req.body?.email;
    if (typeof raw !== 'string' || raw.trim() === '') {
        next();
        return;
    }
    loginAccountLimiter(req, res, next);
}
const forgotPasswordAddressLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 3,
    keyPrefix: 'auth:forgot-password:address',
    keyGenerator: (req) => {
        const raw = req.body?.email;
        const email = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
        return email.slice(0, 320);
    },
    message: 'Too many password reset emails requested for this address, please try again later',
    store: sharedRateLimitStore,
});
function limitForgotPasswordPerAddress(req, res, next) {
    const raw = req.body?.email;
    if (typeof raw !== 'string' || raw.trim() === '') {
        next();
        return;
    }
    forgotPasswordAddressLimiter(req, res, next);
}
export const authRouter = Router();
authRouter.post('/signup', authLimiter('auth:signup', env.SIGNUP_RATE_LIMIT_MAX), validate({ body: signupSchema }), asyncHandler(authController.signup));
authRouter.post('/verify-email', authLimiter('auth:verify-email'), validate({ body: verifyEmailSchema }), asyncHandler(authController.verifyEmail));
authRouter.post('/resend-verification', authLimiter('auth:resend-verification'), limitResendsPerAddress, validate({ body: resendVerificationSchema }), asyncHandler(authController.resendVerification));
authRouter.post('/login', authLimiter('auth:login'), limitLoginPerAccount, validate({ body: loginSchema }), asyncHandler(authController.login));
authRouter.post('/logout', authenticate, asyncHandler(authController.logout));
authRouter.get('/me', authenticate, asyncHandler(authController.me));
authRouter.get('/csrf', authenticate, asyncHandler(authController.csrfToken));
authRouter.post('/forgot-password', authLimiter('auth:forgot-password'), limitForgotPasswordPerAddress, validate({ body: forgotPasswordSchema }), asyncHandler(authController.forgotPassword));
authRouter.post('/forgot-password/verify', authLimiter('auth:verify-reset'), validate({ body: verifyResetTokenSchema }), asyncHandler(authController.verifyResetToken));
authRouter.post('/reset-password', authLimiter('auth:reset-password'), validate({ body: resetPasswordSchema }), asyncHandler(authController.resetPassword));
authRouter.post('/change-password', authenticate, validate({ body: changePasswordSchema }), asyncHandler(authController.changePassword));
authRouter.get('/login-history', authenticate, validate({ query: loginHistoryQuerySchema }), asyncHandler(authController.loginHistory));
