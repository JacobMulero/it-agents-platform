import crypto from 'node:crypto';

export interface RegistrationToken {
  plain: string;
  hash: string;
}

export function generateRegistrationToken(): RegistrationToken {
  const plain = crypto.randomBytes(32).toString('base64url');
  const hash = crypto.createHash('sha256').update(plain).digest('hex');
  return { plain, hash };
}

export function hashToken(plain: string): string {
  return crypto.createHash('sha256').update(plain).digest('hex');
}
