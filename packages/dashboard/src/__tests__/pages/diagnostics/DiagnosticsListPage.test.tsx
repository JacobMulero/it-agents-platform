import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { DiagnosticsListPage } from '../../../pages/diagnostics/components/DiagnosticsListPage.js';

afterEach(cleanup);

describe('DiagnosticsListPage', () => {
  it('should render list of diagnostics with columns', () => {
    const diagnostics = [
      { id: '1', agent_name: 'srv-01', trigger: 'manual', status: 'completed', confidence: 0.9, feedback: true, created_at: '2026-02-19T10:00:00Z' },
      { id: '2', agent_name: 'srv-02', trigger: 'alert', status: 'failed', confidence: null, feedback: null, created_at: '2026-02-18T08:00:00Z' },
    ];

    render(
      <DiagnosticsListPage
        diagnostics={diagnostics}
        pagination={{ page: 1, limit: 20, total: 2, total_pages: 1 }}
        onPageChange={() => {}}
      />,
    );

    expect(screen.getByText('srv-01')).toBeDefined();
    expect(screen.getByText('srv-02')).toBeDefined();
    expect(screen.getByText(/completed/i)).toBeDefined();
    expect(screen.getByText(/failed/i)).toBeDefined();
  });

  it('should show empty state when no diagnostics', () => {
    render(
      <DiagnosticsListPage
        diagnostics={[]}
        pagination={{ page: 1, limit: 20, total: 0, total_pages: 0 }}
        onPageChange={() => {}}
      />,
    );

    expect(screen.getByText(/no hay diagnosticos/i)).toBeDefined();
  });
});
