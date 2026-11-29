import { createHash, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcrypt';
import { env } from '../config/env.js';
export const BCRYPT_MAX_BYTES = 72;
const PASSWORD_HASH_PREFIX = 'sha256-v1$';
const PASSWORD_HASH_DOMAIN = 'erp-system-api-password-v1\0';
/**
 * bcrypt silently truncates passwords longer than 72 bytes. New hashes pre-hash
 * inputs; this limit applies only when verifying legacy raw bcrypt hashes.
 */
export function passwordExceedsBcryptLimit(password) {
    return Buffer.byteLength(password, 'utf8') > BCRYPT_MAX_BYTES;
}
export async function hashPassword(password) {
    const bcryptInput = createHash('sha256')
        .update(PASSWORD_HASH_DOMAIN, 'utf8')
        .update(password, 'utf8')
        .digest('hex');
    return `${PASSWORD_HASH_PREFIX}${await bcrypt.hash(bcryptInput, env.BCRYPT_ROUNDS)}`;
}
export async function verifyPassword(password, hash) {
    try {
        if (hash.startsWith(PASSWORD_HASH_PREFIX)) {
            const bcryptInput = createHash('sha256')
                .update(PASSWORD_HASH_DOMAIN, 'utf8')
                .update(password, 'utf8')
                .digest('hex');
            return await bcrypt.compare(bcryptInput, hash.slice(PASSWORD_HASH_PREFIX.length));
        }
        if (passwordExceedsBcryptLimit(password)) {
            return false;
        }
        return await bcrypt.compare(password, hash);
    }
    catch {
        return false;
    }
}
/**
 * Constant-time comparison for tokens of arbitrary length: hash both sides so
 * the buffers always have equal length before timingSafeEqual.
 */
export function safeCompare(a, b) {
    const left = createHash('sha256').update(a, 'utf8').digest();
    const right = createHash('sha256').update(b, 'utf8').digest();
    return timingSafeEqual(left, right);
}
