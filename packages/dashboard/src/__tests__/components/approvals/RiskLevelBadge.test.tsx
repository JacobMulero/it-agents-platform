import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { RiskLevelBadge } from '../../../components/approvals/RiskLevelBadge.js';

afterEach(cleanup);

describe('RiskLevelBadge', () => {
  it('should render text for each risk level', () => {
    const levels = [
      { level: 'low', label: 'Low' },
      { level: 'medium', label: 'Medium' },
      { level: 'high', label: 'High' },
      { level: 'critical', label: 'Critical' },
    ] as const;

    for (const { level, label } of levels) {
      const { unmount } = render(<RiskLevelBadge level={level} />);
      expect(screen.getByText(label)).toBeDefined();
      unmount();
    }
  });

  it('should have accessible aria-label', () => {
    render(<RiskLevelBadge level="critical" />);
    expect(screen.getByLabelText('Risk: Critical')).toBeDefined();
  });
});
