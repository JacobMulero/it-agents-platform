import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { DiagnosticProgress } from '../../../pages/diagnostics/components/DiagnosticProgress.js';

afterEach(cleanup);

describe('DiagnosticProgress', () => {
  it('should show step 1 active when status is pending', () => {
    render(<DiagnosticProgress status="pending" />);
    expect(screen.getByText(/recolectando/i)).toBeDefined();
    const step1 = screen.getByTestId('step-1');
    expect(step1.className).toContain('bg-blue-500/10');
  });

  it('should show step 2 active when status is analyzing', () => {
    render(<DiagnosticProgress status="analyzing" />);
    const step2 = screen.getByTestId('step-2');
    expect(step2.className).toContain('bg-blue-500/10');
  });
});
