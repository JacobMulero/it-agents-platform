import { describe, it, expect, vi, beforeEach } from 'vitest';
import { authenticateWsConnection } from '../../websocket/ws-auth.js';

describe('authenticateWsConnection', () => {
  const mockVerifyToken = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should accept connection with valid token and return tenant_id', async () => {
    mockVerifyToken.mockResolvedValue({ tenant_id: 'tenant-1', sub: 'user-1' });

    const result = await authenticateWsConnection('valid-jwt-token', { verifyToken: mockVerifyToken });

    expect(result).toEqual({ authenticated: true, tenantId: 'tenant-1', userId: 'user-1' });
    expect(mockVerifyToken).toHaveBeenCalledWith('valid-jwt-token');
  });

  it('should reject connection without token', async () => {
    const result = await authenticateWsConnection('', { verifyToken: mockVerifyToken });

    expect(result).toEqual({ authenticated: false, code: 4401, reason: 'Token required' });
    expect(mockVerifyToken).not.toHaveBeenCalled();
  });

  it('should reject connection with expired or invalid token', async () => {
    mockVerifyToken.mockRejectedValue(new Error('Token expired'));

    const result = await authenticateWsConnection('expired-token', { verifyToken: mockVerifyToken });

    expect(result).toEqual({ authenticated: false, code: 4401, reason: 'Invalid token' });
  });
});
