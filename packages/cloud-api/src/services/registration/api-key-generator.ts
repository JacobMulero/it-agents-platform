import crypto from 'node:crypto';

export interface ApiKey {
  plain: string;
  hash: string;
}

export function generateApiKey(): ApiKey {
  const plain = crypto.randomBytes(32).toString('hex');
  const hash = crypto.createHash('sha256').update(plain).digest('hex');
  return { plain, hash };
}
