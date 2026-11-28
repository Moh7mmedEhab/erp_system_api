export const SESSION_COOKIE_NAME = 'erp.sid';
export const CSRF_HEADER_NAME = 'x-csrf-token';

export const SELF_REGISTRATION_ROLE = 'customer';

/** Failure reasons persisted in login_audit_logs. Never include credentials. */
export const LOGIN_FAILURE = {
  unknownEmail: 'unknown_email',
  wrongPassword: 'wrong_password',
  emailNotVerified: 'email_not_verified',
  accountDisabled: 'account_disabled',
} as const;

export type LoginFailureReason = (typeof LOGIN_FAILURE)[keyof typeof LOGIN_FAILURE];
