import { asyncHandler } from '../../utils/async-handler.js';
import { sendNoContent, sendPaginated, sendSuccess } from '../../utils/http.js';
import { requireAuthContext, requestContext } from '../../middlewares/authentication.middleware.js';
import { generateOpaqueToken } from '../../utils/tokens.js';
import * as authService from './auth.service.js';
import { destroySession, regenerateSession, saveSession } from './auth.session.js';
import { SESSION_COOKIE_NAME } from './auth.constants.js';
export const signup = asyncHandler(async (req, res) => {
    const input = req.body;
    await authService.signup(input);
    // Verification tokens are delivered out of band (SMTP or the server log) and
    // are never part of an HTTP response.
    sendSuccess(res, {
        message: 'If signup is available, verification instructions will be sent.',
    }, 202);
});
export const verifyEmail = asyncHandler(async (req, res) => {
    const { token } = req.body;
    await authService.verifyEmail(token);
    sendSuccess(res, { verified: true });
});
export const resendVerification = asyncHandler(async (req, res) => {
    const { email } = req.body;
    await authService.resendVerificationEmail(email);
    // Identical response for pending, verified, disabled and unknown addresses
    // (no account enumeration).
    sendSuccess(res, {
        message: 'If that address is waiting for verification, a new link has been sent.',
    });
});
export const login = asyncHandler(async (req, res) => {
    const input = req.body;
    const { account, csrfToken } = await authService.login(input, requestContext(req));
    // Regenerate the session id after authentication to prevent session fixation.
    await regenerateSession(req);
    req.session.customerId = account.id;
    req.session.csrfToken = csrfToken;
    await saveSession(req);
    sendSuccess(res, { customer: account, csrf_token: csrfToken });
});
export const logout = asyncHandler(async (req, res) => {
    await destroySession(req);
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    sendNoContent(res);
});
export const me = asyncHandler(async (req, res) => {
    const auth = requireAuthContext(req);
    const account = await authService.getAccount(auth.customerId);
    sendSuccess(res, account);
});
export const csrfToken = asyncHandler(async (req, res) => {
    requireAuthContext(req);
    let token = req.session.csrfToken;
    if (!token) {
        token = generateOpaqueToken();
        req.session.csrfToken = token;
        await saveSession(req);
    }
    sendSuccess(res, { csrf_token: token });
});
export const forgotPassword = asyncHandler(async (req, res) => {
    const { email } = req.body;
    await authService.forgotPassword(email);
    // Identical response for known and unknown addresses (no account enumeration).
    sendSuccess(res, {
        message: 'If an account with that email exists, a password reset link has been sent.',
    });
});
export const verifyResetToken = asyncHandler(async (req, res) => {
    const { token } = req.body;
    const result = await authService.verifyResetToken(token);
    sendSuccess(res, { valid: result.valid, email: result.email, expires_at: result.expiresAt });
});
export const resetPassword = asyncHandler(async (req, res) => {
    const { token, password } = req.body;
    await authService.resetPassword(token, password);
    sendSuccess(res, { message: 'Password has been reset. Please log in again.' });
});
export const changePassword = asyncHandler(async (req, res) => {
    const auth = requireAuthContext(req);
    const input = req.body;
    await authService.changePassword(auth.customerId, input.current_password, input.new_password);
    // All sessions were revoked server-side; clear the cookie too.
    await destroySession(req);
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    sendSuccess(res, { message: 'Password changed. Please log in again.' });
});
export const loginHistory = asyncHandler(async (req, res) => {
    const auth = requireAuthContext(req);
    const query = req.query;
    const requestedCustomerId = query.customer_id ?? null;
    authService.assertCanReadCustomerHistory(auth.customerId, auth.permissions, requestedCustomerId);
    const scopedCustomerId = requestedCustomerId ?? (auth.permissions.has('audit:read') ? null : auth.customerId);
    const result = await authService.listLoginHistory({
        customerId: scopedCustomerId,
        success: query.success === undefined ? null : query.success === 'true',
        page: query.page,
        limit: query.limit,
    });
    sendPaginated(res, result);
});
