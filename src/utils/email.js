import nodemailer, {} from 'nodemailer';
import { env, isProduction, isTest } from '../config/env.js';
import { renderVerificationEmail } from '../modules/auth/emails/verification-email.js';
import { logger } from './logger.js';
let transporter = null;
/**
 * Test-only in-memory outbox. Integration tests read verification and reset
 * tokens from here because those tokens are deliberately absent from every
 * HTTP response.
 */
const capturedEmails = [];
export function getLastCapturedEmail() {
    return capturedEmails[capturedEmails.length - 1];
}
export function clearCapturedEmails() {
    capturedEmails.length = 0;
}
function getTransporter() {
    if (transporter)
        return transporter;
    if (env.EMAIL_DELIVERY !== 'smtp' || !env.SMTP_HOST) {
        throw new Error('SMTP transport requested but not configured');
    }
    transporter = nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE,
        ...(env.SMTP_USER ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS ?? '' } } : {}),
    });
    return transporter;
}
async function deliver(to, subject, text, html) {
    if (env.EMAIL_DELIVERY === 'smtp') {
        await getTransporter().sendMail({
            from: env.EMAIL_FROM,
            to,
            subject,
            text,
            ...(html ? { html } : {}),
            // Transactional message, not a bulk send. Suppress out-of-office
            // replies without advertising a List-Unsubscribe header.
            headers: {
                'Auto-Submitted': 'auto-generated',
                'X-Auto-Response-Suppress': 'All',
            },
        });
        return;
    }
    if (isTest) {
        capturedEmails.push({ to, subject, text, html });
        return;
    }
    if (!isProduction) {
        // Development convenience only. Never reachable in production because the
        // branch below runs instead.
        logger.info(`[dev-email] to=${to} subject="${subject}"\n${text}`);
        return;
    }
    // No provider configured in production: record the attempt without leaking
    // the secret link, and do not pretend delivery succeeded.
    logger.warn('email_delivery_not_configured', { to, subject });
}
export async function sendVerificationEmail(recipient, token) {
    // Accept the older `sendVerificationEmail(email, token)` shape as well, so
    // callers that do not have the customer's name still get the design.
    const account = typeof recipient === 'string'
        ? { name: '', email: recipient }
        : (recipient ?? {});
    if (typeof account.email !== 'string' || account.email.length === 0) {
        throw new Error('sendVerificationEmail requires a recipient email address');
    }
    const link = `${env.FRONTEND_ORIGIN}/verify-email?token=${encodeURIComponent(token)}`;
    const { subject, html, text } = renderVerificationEmail({
        name: account.name,
        email: account.email,
        verifyUrl: link,
        ttlMinutes: env.EMAIL_VERIFICATION_TTL_MINUTES,
        brandName: env.EMAIL_BRAND_NAME,
        brandMark: env.EMAIL_BRAND_MARK,
        brandSuffix: env.EMAIL_BRAND_SUFFIX,
        supportEmail: env.EMAIL_SUPPORT_ADDRESS,
        companyName: env.EMAIL_COMPANY_NAME,
        companyAddress: env.EMAIL_COMPANY_ADDRESS,
    });
    await deliver(account.email, subject, text, html);
}
export async function sendPasswordResetEmail(to, token) {
    const link = `${env.FRONTEND_ORIGIN}/reset-password?token=${encodeURIComponent(token)}`;
    await deliver(to, 'Reset your ERP password', `Reset your password within ${env.PASSWORD_RESET_TTL_MINUTES} minutes:\n${link}\n` +
        'If you did not request this, ignore this email.\n');
}
/** Test helper: resets the lazily created SMTP transport. */
export function resetEmailTransport() {
    transporter = null;
}
