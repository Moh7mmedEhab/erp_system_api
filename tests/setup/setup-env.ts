/**
 * Loaded by Vitest before any test module. Values are set before `dotenv` runs,
 * so a developer's .env can never redirect the test suite at the development
 * database.
 */
process.env.NODE_ENV = 'test';

process.env.DATABASE_URL ??= 'postgresql://postgres:6642@localhost:5432/erp_system';
process.env.TEST_DATABASE_URL ??=
  'postgresql://postgres:6642@localhost:5432/erp_system_test';

process.env.SESSION_SECRET ??= 'test-only-session-secret-that-is-long-enough-123456';
process.env.BCRYPT_ROUNDS = '4';
process.env.AUTH_RATE_LIMIT_MAX = '10000';
process.env.EMAIL_DELIVERY = 'disabled';
process.env.UPLOAD_DIR = 'uploads/test-profile-images';
process.env.MAX_IMAGE_SIZE_MB = '1';
process.env.CORS_ORIGINS = 'http://localhost:3000';
process.env.TRUST_PROXY = '0';
