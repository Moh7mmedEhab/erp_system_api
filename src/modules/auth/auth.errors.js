import { ApiError } from '../../utils/api-error.js';
export const authErrors = {
    invalidCredentials: () => new ApiError(401, 'UNAUTHENTICATED', 'Invalid email or password'),
    emailNotVerified: () => new ApiError(403, 'FORBIDDEN', 'Email address has not been verified yet'),
    accountDisabled: () => new ApiError(403, 'FORBIDDEN', 'This account has been disabled'),
    emailAlreadyRegistered: () => ApiError.conflict('An account with this email already exists'),
    invalidVerificationToken: () => new ApiError(400, 'VALIDATION_ERROR', 'Verification token is invalid, expired or already used'),
    invalidResetToken: () => new ApiError(400, 'VALIDATION_ERROR', 'Reset token is invalid, expired or already used'),
    currentPasswordIncorrect: () => new ApiError(400, 'VALIDATION_ERROR', 'Current password is incorrect'),
    passwordReused: () => new ApiError(400, 'VALIDATION_ERROR', 'New password must be different from the current password'),
    unauthenticated: () => ApiError.unauthenticated(),
};
