const COMMON_COMPROMISED_PASSWORDS = new Set([
    'password',
    'password123',
    'password1234',
    'qwerty123',
    'letmein123',
    'welcome123',
    'admin123',
    'admin12345',
    'changeme123',
    'iloveyou123',
    'monkey123',
    'abc12345',
    'trustno1',
    'passw0rd',
]);

/** Detects common breached-password patterns without sending passwords off-box. */
export function isCompromisedPassword(password) {
    const normalized = password.toLowerCase().replace(/[^a-z0-9]/g, '');
    return COMMON_COMPROMISED_PASSWORDS.has(normalized);
}

export function hasPasswordSymbol(password) {
    return /[^A-Za-z0-9]/.test(password);
}
