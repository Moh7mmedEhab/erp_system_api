import { ApiError } from '../../utils/api-error.js';

export const authErrors = {
  invalidCredentials: (): ApiError =>
    new ApiError(401, 'UNAUTHENTICATED', 'Invalid email or password'),

  emailNotVerified: (): ApiError =>
    new ApiError(403, 'FORBIDDEN', 'Email address has not been verified yet'),

  accountDisabled: (): ApiError =>
    new ApiError(403, 'FORBIDDEN', 'This account has been disabled'),

  emailAlreadyRegistered: (): ApiError =>
    ApiError.conflict('An account with this email already exists'),

  invalidVerificationToken: (): ApiError =>
    new ApiError(400, 'VALIDATION_ERROR', 'Verification token is invalid, expired or already used'),

  invalidResetToken: (): ApiError =>
    new ApiError(400, 'VALIDATION_ERROR', 'Reset token is invalid, expired or already used'),

  currentPasswordIncorrect: (): ApiError =>
    new ApiError(400, 'VALIDATION_ERROR', 'Current password is incorrect'),

  passwordReused: (): ApiError =>
    new ApiError(400, 'VALIDATION_ERROR', 'New password must be different from the current password'),

  unauthenticated: (): ApiError => ApiError.unauthenticated(),
};
