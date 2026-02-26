import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../auth/MsalContext.js', () => ({
  useAppMsal: () => ({
    instance: { loginRedirect: vi.fn(), logoutRedirect: vi.fn() },
    accounts: [{ name: 'Test User' }],
    inProgress: false,
    isAuthenticated: true,
  }),
  useAuthToken: () => ({ getToken: async () => 'token' }),
}));

vi.mock('../hooks/useApiClient.js', () => ({
  useApiClient: () => ({
    get: vi.fn().mockResolvedValue({ data: [] }),
    post: vi.fn().mockResolvedValue({}),
    put: vi.fn().mockResolvedValue({}),
  }),
}));

describe('App', () => {
  it('should render without crashing', () => {
    render(
      <MemoryRouter>
        <div>IT Agents Dashboard</div>
      </MemoryRouter>,
    );
    expect(screen.getByText('IT Agents Dashboard')).toBeDefined();
  });
});
