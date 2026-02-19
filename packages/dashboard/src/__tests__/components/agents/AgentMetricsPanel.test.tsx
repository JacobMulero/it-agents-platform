import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { AgentMetricsPanel } from '../../../components/agents/AgentMetricsPanel.js';

afterEach(cleanup);

describe('AgentMetricsPanel', () => {
  it('should render metric charts with titles when data is provided', () => {
    const metrics = {
      cpu: [{ timestamp: '2026-01-01T00:00:00Z', value: 45 }],
      memory: [{ timestamp: '2026-01-01T00:00:00Z', value: 60 }],
      disk: [{ timestamp: '2026-01-01T00:00:00Z', value: 70 }],
      network: [{ timestamp: '2026-01-01T00:00:00Z', value: 100 }],
    };
    render(<AgentMetricsPanel metrics={metrics} range="24h" onRangeChange={() => {}} />);
    expect(screen.getByText('CPU')).toBeDefined();
    expect(screen.getByText('Memory')).toBeDefined();
    expect(screen.getByText('Disk')).toBeDefined();
    expect(screen.getByText('Network')).toBeDefined();
  });

  it('should show no data message when metrics are empty', () => {
    const metrics = { cpu: [], memory: [], disk: [], network: [] };
    render(<AgentMetricsPanel metrics={metrics} range="24h" onRangeChange={() => {}} />);
    const noDataMessages = screen.getAllByText(/no data/i);
    expect(noDataMessages.length).toBe(4);
  });
});
