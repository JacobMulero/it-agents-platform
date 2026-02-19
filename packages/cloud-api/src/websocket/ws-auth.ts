export interface TokenPayload {
  tenant_id: string;
  sub: string;
}

export interface WsAuthDeps {
  verifyToken: (token: string) => Promise<TokenPayload>;
}

export type WsAuthResult =
  | { authenticated: true; tenantId: string; userId: string }
  | { authenticated: false; code: number; reason: string };

export async function authenticateWsConnection(
  token: string,
  deps: WsAuthDeps,
): Promise<WsAuthResult> {
  if (!token) {
    return { authenticated: false, code: 4401, reason: 'Token required' };
  }

  try {
    const payload = await deps.verifyToken(token);
    return { authenticated: true, tenantId: payload.tenant_id, userId: payload.sub };
  } catch {
    return { authenticated: false, code: 4401, reason: 'Invalid token' };
  }
}
