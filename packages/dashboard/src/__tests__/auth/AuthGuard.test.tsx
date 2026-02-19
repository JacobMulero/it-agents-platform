import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { AuthGuard } from '../../auth/AuthGuard.js';

let msalState = {
  isAuthenticated: true,
  inProgress: 'none' as string,
  loginRedirect: vi.fn(),
};

vi.mock('@azure/msal-react', () => ({
  useMsal: () => ({
    instance: { loginRedirect: (...args: unknown[]) => msalState.loginRedirect(...args) },
    accounts: msalState.isAuthenticated ? [{ name: 'Test User' }] : [],
    inProgress: msalState.inProgress,
  }),
  useIsAuthenticated: () => msalState.isAuthenticated,
}));

describe('AuthGuard', () => {
  beforeEach(() => {
    cleanup();
    msalState = {
      isAuthenticated: true,
      inProgress: 'none',
      loginRedirect: vi.fn(),
    };
  });

  it('should render children when user is authenticated', () => {
    msalState.isAuthenticated = true;
    msalState.inProgress = 'none';

    render(
      <AuthGuard>
        <div>Protected Content</div>
      </AuthGuard>,
    );

    expect(screen.getByText('Protected Content')).toBeDefined();
  });

  it('should redirect to login when user is NOT authenticated', () => {
    msalState.isAuthenticated = false;
    msalState.inProgress = 'none';

    render(
      <AuthGuard>
        <div>Protected Content</div>
      </AuthGuard>,
    );

    expect(msalState.loginRedirect).toHaveBeenCalled();
    expect(screen.queryByText('Protected Content')).toBeNull();
  });

  it('should show loading state while authentication is in progress', () => {
    msalState.isAuthenticated = false;
    msalState.inProgress = 'login';

    render(
      <AuthGuard>
        <div>Protected Content</div>
      </AuthGuard>,
    );

    expect(screen.queryByText('Protected Content')).toBeNull();
    expect(screen.getByText(/authenticating/i)).toBeDefined();
  });
});
