import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { DiagnosticHistory } from '../../../pages/diagnostics/components/DiagnosticHistory.js';

afterEach(cleanup);

describe('DiagnosticHistory', () => {
  it('should render list of past diagnostics', () => {
    const diagnostics = [
      { id: '1', status: 'completed', created_at: '2026-02-19T10:00:00Z', trigger: 'manual', confidence: 0.85 },
      { id: '2', status: 'failed', created_at: '2026-02-18T08:00:00Z', trigger: 'alert', confidence: null },
    ];

    render(<DiagnosticHistory diagnostics={diagnostics} />);

    expect(screen.getByText(/completed/i)).toBeDefined();
    expect(screen.getByText(/failed/i)).toBeDefined();
  });

  it('should show empty message when no diagnostics', () => {
    render(<DiagnosticHistory diagnostics={[]} />);
    expect(screen.getByText(/no hay diagnosticos/i)).toBeDefined();
  });
});
