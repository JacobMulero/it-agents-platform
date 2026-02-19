import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { DiagnosticPage } from '../../../pages/diagnostics/DiagnosticPage.js';

afterEach(cleanup);

describe('DiagnosticPage', () => {
  it('should render stepper when status is pending', () => {
    render(
      <DiagnosticPage
        status="pending"
        result={null}
        error={null}
        onRetry={vi.fn()}
        onAcceptAction={vi.fn()}
        onModifyAction={vi.fn()}
        onDismissAction={vi.fn()}
      />,
    );

    expect(screen.getByTestId('step-1')).toBeDefined();
  });

  it('should render results when status is completed', () => {
    const result = {
      root_cause: { summary: 'High CPU', details: 'Process overload', confidence: 0.9 },
      recommended_actions: [
        { description: 'Kill process', command: 'kill 1234', risk_level: 'medium' as const, expected_outcome: 'Fixed', order: 1 },
      ],
    };

    render(
      <DiagnosticPage
        status="completed"
        result={result}
        error={null}
        onRetry={vi.fn()}
        onAcceptAction={vi.fn()}
        onModifyAction={vi.fn()}
        onDismissAction={vi.fn()}
      />,
    );

    expect(screen.getByText('High CPU')).toBeDefined();
    expect(screen.getByText('Kill process')).toBeDefined();
  });

  it('should render error banner when status is failed', () => {
    render(
      <DiagnosticPage
        status="failed"
        result={null}
        error="Agent no respondio"
        onRetry={vi.fn()}
        onAcceptAction={vi.fn()}
        onModifyAction={vi.fn()}
        onDismissAction={vi.fn()}
      />,
    );

    expect(screen.getByText(/agent no respondio/i)).toBeDefined();
    expect(screen.getByRole('button', { name: /reintentar/i })).toBeDefined();
  });
});
