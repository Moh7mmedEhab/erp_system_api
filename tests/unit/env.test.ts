import { describe, expect, it } from 'vitest';
import { envSchema } from '../../src/config/env.js';

const productionBase = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://user:password@localhost:5432/erp_system',
  SESSION_SECRET: 'a-production-session-secret-that-is-long-enough',
  EMAIL_DELIVERY: 'smtp',
  SMTP_HOST: 'smtp.example.com',
};

describe('production email delivery', () => {
  it.each(['disabled', 'console'])(
    'rejects EMAIL_DELIVERY=%s in production',
    (mode) => {
      const result = envSchema.safeParse({ ...productionBase, EMAIL_DELIVERY: mode });

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues.map((issue) => issue.path.join('.'))).toContain(
          'EMAIL_DELIVERY',
        );
      }
    },
  );

  it('accepts SMTP delivery with a configured host', () => {
    expect(envSchema.safeParse(productionBase).success).toBe(true);
  });
});
