import { createHash, randomBytes } from 'node:crypto';

/** A secret for a link or a cookie: 256 random bits, safe in an address. */
export function newToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * What is stored instead of the token, so a copy of the database signs
 * nobody in. The token is long and random, so a plain SHA-256 is enough.
 */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
