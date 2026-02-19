import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { HealthOverview } from '../../../components/home/HealthOverview.js';

afterEach(cleanup);

describe('HealthOverview', () => {
  it('should render health percentage and metric averages', () => {
    render(<HealthOverview healthPercent={89} cpuAvg={34} memAvg={61} diskAvg={45} />);
    expect(screen.getByText(/89%/)).toBeDefined();
    expect(screen.getByText(/34%/)).toBeDefined();
    expect(screen.getByText(/61%/)).toBeDefined();
    expect(screen.getByText(/45%/)).toBeDefined();
  });

  it('should show no data message when metrics not available', () => {
    render(<HealthOverview healthPercent={0} cpuAvg={null} memAvg={null} diskAvg={null} />);
    expect(screen.getByText(/no metric/i)).toBeDefined();
  });
});
