import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { VulnerabilitiesPage } from '../../pages/vulnerabilities/VulnerabilitiesPage.js';

afterEach(cleanup);

vi.mock('../../hooks/useVulnerabilities.js', () => ({
  useVulnerabilities: () => ({
    data: [
      {
        id: 'v1',
        cve_id: 'CVE-2025-1111',
        agent_id: 'agent-1',
        agent_name: 'agent-1',
        package_name: 'nginx',
        package_version: '1.0.0',
        cvss_score: 9.1,
        severity: 'critical',
      },
    ],
    loading: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

describe('VulnerabilitiesPage', () => {
  it('renders filters and vulnerability table', () => {
    render(
      <MemoryRouter>
        <VulnerabilitiesPage />
      </MemoryRouter>,
    );

    expect(screen.getByText('Vulnerabilidades')).toBeDefined();
    expect(screen.getByLabelText(/severidad/i)).toBeDefined();
    expect(screen.getByLabelText(/agent/i)).toBeDefined();
    expect(screen.getByLabelText(/paquete/i)).toBeDefined();
    expect(screen.getByText('CVE-2025-1111')).toBeDefined();
    expect(screen.getByText('nginx')).toBeDefined();
  });
});
