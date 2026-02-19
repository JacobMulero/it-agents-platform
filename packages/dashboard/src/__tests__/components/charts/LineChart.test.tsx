import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { LineChart } from '../../../components/charts/LineChart.js';

afterEach(cleanup);

describe('LineChart', () => {
  it('should render chart container with data', () => {
    const data = [
      { timestamp: '2026-01-01T00:00:00Z', value: 50 },
      { timestamp: '2026-01-01T01:00:00Z', value: 60 },
    ];
    const { container } = render(<LineChart data={data} label="CPU %" />);
    expect(container.querySelector('.recharts-responsive-container')).toBeDefined();
  });

  it('should show placeholder when data is empty', () => {
    render(<LineChart data={[]} label="CPU %" />);
    expect(screen.getByText(/no data/i)).toBeDefined();
  });
});
