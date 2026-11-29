import { describe, expect, it } from 'vitest';
import bcrypt from 'bcrypt';
import { BCRYPT_MAX_BYTES, hashPassword, passwordExceedsBcryptLimit, safeCompare, verifyPassword, } from '../../src/utils/password.js';
import { generateOpaqueToken, hashOpaqueToken } from '../../src/utils/tokens.js';
import { maskEmail } from '../../src/modules/auth/auth.service.js';
describe('password hashing', () => {
    it('hashes and verifies a password', async () => {
        const hash = await hashPassword('Str0ngPassword');
        expect(hash).not.toContain('Str0ngPassword');
        expect(hash.startsWith('sha256-v1$')).toBe(true);
        await expect(verifyPassword('Str0ngPassword', hash)).resolves.toBe(true);
    });
    it('rejects an incorrect password', async () => {
        const hash = await hashPassword('Str0ngPassword');
        await expect(verifyPassword('WrongPassword1', hash)).resolves.toBe(false);
    });
    it('pre-hashes long passwords while keeping legacy bcrypt hashes valid', async () => {
        const tooLong = `A1${'a'.repeat(126)}`;
        expect(passwordExceedsBcryptLimit(tooLong)).toBe(true);
        const hash = await hashPassword(tooLong);
        expect(hash.startsWith('sha256-v1$')).toBe(true);
        await expect(verifyPassword(tooLong, hash)).resolves.toBe(true);
        await expect(verifyPassword(`${tooLong}x`, hash)).resolves.toBe(false);

        const legacyHash = await bcrypt.hash('LegacyPassword1', 4);
        await expect(verifyPassword('LegacyPassword1', legacyHash)).resolves.toBe(true);
        await expect(verifyPassword('WrongLegacyPassword1', legacyHash)).resolves.toBe(false);

        const unicodePassword = `Aa1${'é'.repeat(63)}`;
        const unicodeHash = await hashPassword(unicodePassword);
        await expect(verifyPassword(unicodePassword, unicodeHash)).resolves.toBe(true);
        await expect(verifyPassword(`${unicodePassword}x`, unicodeHash)).resolves.toBe(false);
    });
    it('treats malformed hashes as a failed comparison', async () => {
        await expect(verifyPassword('anything', 'not-a-hash')).resolves.toBe(false);
    });
});
describe('opaque tokens', () => {
    it('generates unique tokens', () => {
        const tokens = new Set(Array.from({ length: 100 }, () => generateOpaqueToken()));
        expect(tokens.size).toBe(100);
    });
    it('hashes deterministically and never equals the raw token', () => {
        const token = generateOpaqueToken();
        const hash = hashOpaqueToken(token);
        expect(hash).toBe(hashOpaqueToken(token));
        expect(hash).not.toBe(token);
        expect(hash).toMatch(/^[a-f0-9]{64}$/);
    });
    it('compares tokens in constant-time style', () => {
        expect(safeCompare('abc', 'abc')).toBe(true);
        expect(safeCompare('abc', 'abd')).toBe(false);
        expect(safeCompare('abc', 'abcdef')).toBe(false);
    });
});
describe('maskEmail', () => {
    it('masks the local part', () => {
        expect(maskEmail('john.doe@example.com')).toBe('jo******@example.com');
        expect(maskEmail('ab@example.com')).toBe('a***@example.com');
    });
});
