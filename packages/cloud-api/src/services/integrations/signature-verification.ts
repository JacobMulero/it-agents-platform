import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';

export function createSlackSignatureVerifier(signingSecret: string): (req: Request) => boolean {
  return (req: Request): boolean => {
    const timestamp = req.headers['x-slack-request-timestamp'] as string | undefined;
    const signature = req.headers['x-slack-signature'] as string | undefined;
    if (!timestamp || !signature) return false;

    const fiveMinutesAgo = Math.floor(Date.now() / 1000) - 300;
    if (parseInt(timestamp, 10) < fiveMinutesAgo) return false;

    const rawBody = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    const sigBasestring = `v0:${timestamp}:${rawBody}`;
    const mySignature = 'v0=' + createHmac('sha256', signingSecret).update(sigBasestring).digest('hex');

    try {
      return timingSafeEqual(Buffer.from(mySignature), Buffer.from(signature));
    } catch {
      return false;
    }
  };
}

export function createTeamsTokenVerifier(expectedAppId: string): (req: Request) => boolean {
  return (req: Request): boolean => {
    const authHeader = req.headers['authorization'] as string | undefined;
    if (!authHeader || !authHeader.startsWith('Bearer ')) return false;

    const token = authHeader.substring(7);
    // For Teams, we verify the JWT contains the expected app ID
    // In production, this should verify against Microsoft's JWKS endpoint
    // For now, we do basic validation that a token exists and is non-empty
    try {
      const parts = token.split('.');
      if (parts.length !== 3) return false;
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
      return payload.appid === expectedAppId || payload.azp === expectedAppId;
    } catch {
      return false;
    }
  };
}
