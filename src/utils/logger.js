import { isProduction } from '../config/env.js';
const REDACTED = '[redacted]';
const SENSITIVE_KEYS = [
    'password',
    'passwordhash',
    'password_hash',
    'token',
    'tokenhash',
    'authorization',
    'cookie',
    'sessionid',
    'secret',
    'csrf',
];
function redact(value, depth = 0) {
    if (depth > 4)
        return '[depth-limit]';
    if (Array.isArray(value))
        return value.map((item) => redact(item, depth + 1));
    if (value instanceof Error) {
        return { name: value.name, message: value.message, stack: isProduction ? undefined : value.stack };
    }
    if (value && typeof value === 'object') {
        const output = {};
        for (const [key, item] of Object.entries(value)) {
            const lowered = key.toLowerCase();
            if (SENSITIVE_KEYS.some((sensitive) => lowered.includes(sensitive))) {
                output[key] = REDACTED;
            }
            else {
                output[key] = redact(item, depth + 1);
            }
        }
        return output;
    }
    return value;
}
function write(level, message, context) {
    const entry = {
        level,
        time: new Date().toISOString(),
        message,
        ...(context === undefined ? {} : { context: redact(context) }),
    };
    const line = JSON.stringify(entry);
    if (level === 'error')
        console.error(line);
    else if (level === 'warn')
        console.warn(line);
    else
        console.log(line);
}
export const logger = {
    info: (message, context) => write('info', message, context),
    warn: (message, context) => write('warn', message, context),
    error: (message, context) => write('error', message, context),
};
