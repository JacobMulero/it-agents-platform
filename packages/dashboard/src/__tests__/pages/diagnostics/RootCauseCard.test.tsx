import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { RootCauseCard } from '../../../pages/diagnostics/components/RootCauseCard.js';

afterEach(cleanup);

describe('RootCauseCard', () => {
  it('should render summary, details and green confidence badge', () => {
    render(
      <RootCauseCard
        summary="High CPU from runaway process"
        details="Process PID 1234 consuming 98% CPU"
        confidence={0.85}
      />,
    );

    expect(screen.getByText('High CPU from runaway process')).toBeDefined();
    expect(screen.getByText(/PID 1234/)).toBeDefined();
    expect(screen.getByText('85%')).toBeDefined();
    expect(screen.getByTestId('confidence-badge').className).toContain('emerald');
  });

  it('should render red confidence badge when confidence < 0.5', () => {
    render(
      <RootCauseCard summary="Unknown issue" details="Not enough data" confidence={0.3} />,
    );

    expect(screen.getByText('30%')).toBeDefined();
    expect(screen.getByTestId('confidence-badge').className).toContain('red');
  });

  it('should render yellow confidence badge for mid-range', () => {
    render(
      <RootCauseCard summary="Possible disk issue" details="I/O latency high" confidence={0.6} />,
    );

    expect(screen.getByTestId('confidence-badge').className).toContain('amber');
  });
});
