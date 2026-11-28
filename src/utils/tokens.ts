import { createHash, randomBytes, randomUUID } from 'node:crypto';

/** 32 random bytes, URL-safe. Never store this value in the database. */
export function generateOpaqueToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Only the SHA-256 hash of a token is persisted. */
export function hashOpaqueToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function generateUuid(): string {
  return randomUUID();
}
