import { z } from 'zod';
import {
  emailSchema,
  paginationQuerySchema,
  passwordSchema,
  uuidSchema,
} from '../../utils/validation-schemas.js';

export { emailSchema };

const tokenSchema = z.string().trim().min(20).max(256);

export const signupSchema = z.strictObject({
  name: z.string().trim().min(2).max(120),
  email: emailSchema,
  password: passwordSchema,
});

export const loginSchema = z.strictObject({
  email: emailSchema,
  // Strength rules are deliberately not applied on login: existing passwords
  // must keep working even if policy changes.
  password: z.string().min(1).max(200),
});

export const verifyEmailSchema = z.strictObject({ token: tokenSchema });

export const forgotPasswordSchema = z.strictObject({ email: emailSchema });

export const verifyResetTokenSchema = z.strictObject({ token: tokenSchema });

export const resetPasswordSchema = z.strictObject({
  token: tokenSchema,
  password: passwordSchema,
});

export const changePasswordSchema = z.strictObject({
  current_password: z.string().min(1).max(200),
  new_password: passwordSchema,
});

export const loginHistoryQuerySchema = paginationQuerySchema.extend({
  customer_id: uuidSchema.optional(),
  success: z.enum(['true', 'false']).optional(),
});

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type LoginHistoryQuery = z.infer<typeof loginHistoryQuerySchema>;
