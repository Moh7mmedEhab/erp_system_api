import { env } from '../../config/env.js';
import { ApiError } from '../../utils/api-error.js';
import { generateOpaqueToken, hashOpaqueToken } from '../../utils/tokens.js';
import { hashPassword, verifyPassword } from '../../utils/password.js';
import { sendPasswordResetEmail, sendVerificationEmail } from '../../utils/email.js';
import { toPublicCustomer } from '../../utils/serializers.js';
import { buildPaginationMeta } from '../../utils/http.js';
import * as authRepository from './auth.repositories.js';
import { SELF_REGISTRATION_ROLE } from './auth.constants.js';
import { authErrors } from './auth.errors.js';
let dummyPasswordHash = null;
async function equalizeTiming(password) {
    dummyPasswordHash ??= await hashPassword('timing-equalizer-not-a-real-password');
    await verifyPassword(password, dummyPasswordHash);
}
function toAuthenticatedAccount(row) {
    return {
        ...toPublicCustomer(row),
        permissions: authRepository.permissionsOf(row),
    };
}
export async function signup(input) {
    const email = input.email.toLowerCase();
    const existing = await authRepository.findAccountByEmail(email);
    if (existing) {
        throw authErrors.emailAlreadyRegistered();
    }
    const passwordHash = await hashPassword(input.password);
    const customerId = await authRepository.createAccount({
        name: input.name,
        email,
        passwordHash,
    });
    await authRepository.assignRoleByName(customerId, SELF_REGISTRATION_ROLE);
    const token = generateOpaqueToken();
    const expiresAt = new Date(Date.now() + env.EMAIL_VERIFICATION_TTL_MINUTES * 60_000);
    await authRepository.createVerificationToken(customerId, hashOpaqueToken(token), expiresAt);
    await sendVerificationEmail(email, token);
    const account = await authRepository.findAccountById(customerId);
    if (!account)
        throw new Error('Account disappeared after creation');
    return { account: toPublicCustomer(account) };
}
export async function verifyEmail(token) {
    const customerId = await authRepository.consumeVerificationToken(hashOpaqueToken(token));
    if (!customerId)
        throw authErrors.invalidVerificationToken();
    await authRepository.markEmailVerified(customerId);
}
export async function login(input, context) {
    const email = input.email.toLowerCase();
    const account = await authRepository.findAccountByEmail(email);
    if (!account) {
        await equalizeTiming(input.password);
        await authRepository.insertLoginAudit({
            customerId: null,
            attemptedEmail: email,
            success: false,
            failureReason: 'unknown_email',
            ip: context.ip,
            userAgent: context.userAgent,
        });
        throw authErrors.invalidCredentials();
    }
    const passwordMatches = await verifyPassword(input.password, account.password_hash);
    if (!passwordMatches) {
        await authRepository.insertLoginAudit({
            customerId: account.id,
            attemptedEmail: email,
            success: false,
            failureReason: 'wrong_password',
            ip: context.ip,
            userAgent: context.userAgent,
        });
        throw authErrors.invalidCredentials();
    }
    if (account.status === 'pending') {
        await authRepository.insertLoginAudit({
            customerId: account.id,
            attemptedEmail: email,
            success: false,
            failureReason: 'email_not_verified',
            ip: context.ip,
            userAgent: context.userAgent,
        });
        throw authErrors.emailNotVerified();
    }
    if (account.status === 'disabled') {
        await authRepository.insertLoginAudit({
            customerId: account.id,
            attemptedEmail: email,
            success: false,
            failureReason: 'account_disabled',
            ip: context.ip,
            userAgent: context.userAgent,
        });
        throw authErrors.accountDisabled();
    }
    await authRepository.insertLoginAudit({
        customerId: account.id,
        attemptedEmail: email,
        success: true,
        failureReason: null,
        ip: context.ip,
        userAgent: context.userAgent,
    });
    return {
        account: toAuthenticatedAccount(account),
        csrfToken: generateOpaqueToken(),
    };
}
export async function forgotPassword(emailInput) {
    const email = emailInput.toLowerCase();
    const account = await authRepository.findAccountByEmail(email);
    // Always the same outcome for unknown and known addresses (no enumeration).
    if (!account || account.status === 'disabled') {
        return;
    }
    await authRepository.invalidatePasswordResetTokens(account.id);
    const token = generateOpaqueToken();
    const expiresAt = new Date(Date.now() + env.PASSWORD_RESET_TTL_MINUTES * 60_000);
    await authRepository.createPasswordResetToken(account.id, hashOpaqueToken(token), expiresAt);
    await sendPasswordResetEmail(email, token);
}
export async function verifyResetToken(token) {
    const record = await authRepository.findValidPasswordResetToken(hashOpaqueToken(token));
    if (!record)
        throw authErrors.invalidResetToken();
    const account = await authRepository.findAccountById(record.customerId);
    if (!account || account.status === 'disabled')
        throw authErrors.invalidResetToken();
    return {
        valid: true,
        email: maskEmail(account.email),
        expiresAt: record.expiresAt.toISOString(),
    };
}
export async function resetPassword(token, newPassword) {
    const customerId = await authRepository.consumePasswordResetToken(hashOpaqueToken(token));
    if (!customerId)
        throw authErrors.invalidResetToken();
    const account = await authRepository.findAccountById(customerId);
    if (!account || account.status === 'disabled')
        throw authErrors.invalidResetToken();
    if (await verifyPassword(newPassword, account.password_hash)) {
        throw authErrors.passwordReused();
    }
    const passwordHash = await hashPassword(newPassword);
    await authRepository.updatePasswordHash(customerId, passwordHash);
    await authRepository.invalidatePasswordResetTokens(customerId);
    await authRepository.revokeAllSessionsForCustomer(customerId);
}
export async function changePassword(customerId, currentPassword, newPassword) {
    const account = await authRepository.findAccountById(customerId);
    if (!account)
        throw authErrors.unauthenticated();
    if (!(await verifyPassword(currentPassword, account.password_hash))) {
        throw authErrors.currentPasswordIncorrect();
    }
    if (await verifyPassword(newPassword, account.password_hash)) {
        throw authErrors.passwordReused();
    }
    const passwordHash = await hashPassword(newPassword);
    await authRepository.updatePasswordHash(customerId, passwordHash);
    // Every session, including the current one, is revoked. The client must log
    // in again with the new password.
    await authRepository.revokeAllSessionsForCustomer(customerId);
}
export async function getAccount(customerId) {
    const account = await authRepository.findAccountById(customerId);
    if (!account)
        throw authErrors.unauthenticated();
    return toAuthenticatedAccount(account);
}
export async function loadAuthContext(customerId) {
    const account = await authRepository.findAccountById(customerId);
    if (!account || account.status !== 'active')
        return null;
    const authenticated = toAuthenticatedAccount(account);
    return {
        account: authenticated,
        permissions: new Set(authenticated.permissions),
    };
}
export async function listLoginHistory(query) {
    const { items, total } = await authRepository.listLoginAudits({
        customerId: query.customerId,
        success: query.success,
        limit: query.limit,
        offset: (query.page - 1) * query.limit,
    });
    return {
        items: items.map(serializeAudit),
        meta: buildPaginationMeta(query.page, query.limit, total),
    };
}
function serializeAudit(row) {
    return {
        id: row.id,
        customerId: row.customer_id,
        attemptedEmail: row.attempted_email,
        success: row.success,
        failureReason: row.failure_reason,
        ipAddress: row.ip_address,
        userAgent: row.user_agent,
        createdAt: row.created_at.toISOString(),
    };
}
export function maskEmail(email) {
    const [local = '', domain = ''] = email.split('@');
    if (local.length <= 2)
        return `${local[0] ?? ''}***@${domain}`;
    return `${local.slice(0, 2)}${'*'.repeat(Math.max(1, local.length - 2))}@${domain}`;
}
export function assertCanReadCustomerHistory(requesterId, requesterPermissions, targetCustomerId) {
    if (targetCustomerId && targetCustomerId !== requesterId && !requesterPermissions.has('audit:read')) {
        throw ApiError.forbidden('Reading another customer\'s login history requires audit:read');
    }
}
