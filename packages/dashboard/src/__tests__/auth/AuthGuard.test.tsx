import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { AuthGuard } from '../../auth/AuthGuard.js';

let msalState = {
  isAuthenticated: true,
  inProgress: false,
  loginRedirect: vi.fn(),
};

vi.mock('../../auth/MsalContext.js', () => ({
  useAppMsal: () => ({
    instance: { loginRedirect: (...args: unknown[]) => msalState.loginRedirect(...args) },
    accounts: msalState.isAuthenticated ? [{ name: 'Test User' }] : [],
    inProgress: msalState.inProgress,
    isAuthenticated: msalState.isAuthenticated,
  }),
}));

describe('AuthGuard', () => {
  beforeEach(() => {
    cleanup();
    msalState = {
      isAuthenticated: true,
      inProgress: false,
      loginRedirect: vi.fn(),
    };
  });

  it('should render children when user is authenticated', () => {
    msalState.isAuthenticated = true;
    msalState.inProgress = false;

    render(
      <AuthGuard>
        <div>Protected Content</div>
      </AuthGuard>,
    );

    expect(screen.getByText('Protected Content')).toBeDefined();
  });

  it('should redirect to login when user is NOT authenticated', () => {
    msalState.isAuthenticated = false;
    msalState.inProgress = false;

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
    msalState.inProgress = true;

    render(
      <AuthGuard>
        <div>Protected Content</div>
      </AuthGuard>,
    );

    expect(screen.queryByText('Protected Content')).toBeNull();
    expect(screen.getByText(/authenticating/i)).toBeDefined();
  });
});
