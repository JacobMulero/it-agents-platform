import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { ApprovalsPage } from '../../../pages/approvals/ApprovalsPage.js';

afterEach(cleanup);

vi.mock('../../../hooks/useApiClient.js', () => ({
  useApiClient: () => ({
    get: vi.fn().mockResolvedValue([]),
    post: vi.fn(),
    put: vi.fn(),
    del: vi.fn(),
  }),
}));

describe('ApprovalsPage', () => {
  it('should render with Pendientes tab active by default', () => {
    render(<ApprovalsPage />);
    expect(screen.getByText('Aprobaciones')).toBeDefined();
    const pendientesTab = screen.getByRole('button', { name: /pendientes/i });
    expect(pendientesTab.getAttribute('aria-pressed')).toBe('true');
  });

  it('should render Historial tab', () => {
    render(<ApprovalsPage />);
    expect(screen.getByRole('button', { name: /historial/i })).toBeDefined();
  });
});
