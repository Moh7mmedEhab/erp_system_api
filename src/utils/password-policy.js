export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;

const commonPasswords = new Set([
    'password1234',
    'passw0rd1234',
    'qwerty123456',
    '123456789012',
    'admin1234567',
    'welcome12345',
    'letmein12345',
    'iloveyou1234',
    'changeme1234',
    'abc123abc123',
    'p@ssw0rd1234',
    'password1!23',
]);

export function isCommonPassword(password) {
    return commonPasswords.has(password.toLowerCase());
}
