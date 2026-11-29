import nodemailer, { type Transporter } from 'nodemailer';
import { env, isProduction, isTest } from '../config/env.js';
import { logger } from './logger.js';

let transporter: Transporter | null = null;

export interface CapturedEmail {
  to: string;
  subject: string;
  text: string;
}

/**
 * Test-only in-memory outbox. Integration tests read verification and reset
 * tokens from here because those tokens are deliberately absent from every
 * HTTP response.
 */
const capturedEmails: CapturedEmail[] = [];

export function getLastCapturedEmail(): CapturedEmail | undefined {
  return capturedEmails[capturedEmails.length - 1];
}

export function clearCapturedEmails(): void {
  capturedEmails.length = 0;
}

function getTransporter(): Transporter {
  if (transporter) return transporter;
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

async function deliver(to: string, subject: string, text: string): Promise<void> {
  if (env.EMAIL_DELIVERY === 'smtp') {
    await getTransporter().sendMail({ from: env.EMAIL_FROM, to, subject, text });
    return;
  }

  if (isTest) {
    capturedEmails.push({ to, subject, text });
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

export async function sendVerificationEmail(to: string, token: string): Promise<void> {
  const link = `${env.FRONTEND_ORIGIN}/verify-email?token=${encodeURIComponent(token)}`;
  await deliver(
    to,
    'Verify your ERP account',
    `Confirm your email address within ${env.EMAIL_VERIFICATION_TTL_MINUTES} minutes:\n${link}\n`,
  );
}

export async function sendPasswordResetEmail(to: string, token: string): Promise<void> {
  const link = `${env.FRONTEND_ORIGIN}/reset-password?token=${encodeURIComponent(token)}`;
  await deliver(
    to,
    'Reset your ERP password',
    `Reset your password within ${env.PASSWORD_RESET_TTL_MINUTES} minutes:\n${link}\n` +
      'If you did not request this, ignore this email.\n',
  );
}

/** Test helper: resets the lazily created SMTP transport. */
export function resetEmailTransport(): void {
  transporter = null;
}
