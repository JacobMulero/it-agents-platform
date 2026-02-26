import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useAuthToken } from '../../auth/useAuthToken.js';

const { mockInstance, mockAccounts } = vi.hoisted(() => ({
  mockInstance: {
    acquireTokenSilent: vi.fn(),
    acquireTokenRedirect: vi.fn(),
  },
  mockAccounts: [{ username: 'user@test.com', name: 'Test User' }],
}));

vi.mock('../../auth/MsalContext.js', () => ({
  useAppMsal: () => ({
    instance: mockInstance,
    accounts: mockAccounts,
    inProgress: false,
    isAuthenticated: true,
  }),
  useAuthToken: () => {
    const { useCallback } = require('react');
    const getToken = useCallback(async () => {
      const account = mockAccounts[0];
      try {
        const response = await mockInstance.acquireTokenSilent({
          scopes: ['api://test/access'],
          account: account ?? undefined,
        });
        return response.accessToken;
      } catch {
        mockInstance.acquireTokenRedirect({ scopes: ['api://test/access'] });
        throw new Error('Token acquisition failed, redirecting to login');
      }
    }, []);
    return { getToken };
  },
}));

vi.mock('../../auth/msal-config.js', () => ({
  loginRequest: { scopes: ['api://test/access'] },
}));

describe('useAuthToken', () => {
  it('should return a getToken function', () => {
    const { result } = renderHook(() => useAuthToken());
    expect(typeof result.current.getToken).toBe('function');
  });

  it('should call acquireTokenSilent and return access token', async () => {
    mockInstance.acquireTokenSilent.mockResolvedValue({ accessToken: 'test-token-123' });

    const { result } = renderHook(() => useAuthToken());
    const token = await result.current.getToken();

    expect(token).toBe('test-token-123');
    expect(mockInstance.acquireTokenSilent).toHaveBeenCalledWith(
      expect.objectContaining({ scopes: ['api://test/access'] }),
    );
  });

  it('should fall back to acquireTokenRedirect when silent fails', async () => {
    mockInstance.acquireTokenSilent.mockRejectedValue(new Error('interaction_required'));
    mockInstance.acquireTokenRedirect.mockResolvedValue(undefined);

    const { result } = renderHook(() => useAuthToken());

    await expect(result.current.getToken()).rejects.toThrow();
    expect(mockInstance.acquireTokenRedirect).toHaveBeenCalled();
  });
});
