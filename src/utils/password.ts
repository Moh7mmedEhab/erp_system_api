import { createHash, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcrypt';
import { env } from '../config/env.js';

export const BCRYPT_MAX_BYTES = 72;

/**
 * bcrypt silently truncates passwords longer than 72 bytes, so callers must
 * reject them during validation. This function is the single source of truth.
 */
export function passwordExceedsBcryptLimit(password: string): boolean {
  return Buffer.byteLength(password, 'utf8') > BCRYPT_MAX_BYTES;
}

export async function hashPassword(password: string): Promise<string> {
  if (passwordExceedsBcryptLimit(password)) {
    throw new Error('Password exceeds the bcrypt 72-byte limit');
  }
  return bcrypt.hash(password, env.BCRYPT_ROUNDS);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  if (passwordExceedsBcryptLimit(password)) {
    return false;
  }
  try {
    return await bcrypt.compare(password, hash);
  } catch {
    return false;
  }
}

/**
 * Constant-time comparison for tokens of arbitrary length: hash both sides so
 * the buffers always have equal length before timingSafeEqual.
 */
export function safeCompare(a: string, b: string): boolean {
  const left = createHash('sha256').update(a, 'utf8').digest();
  const right = createHash('sha256').update(b, 'utf8').digest();
  return timingSafeEqual(left, right);
}
