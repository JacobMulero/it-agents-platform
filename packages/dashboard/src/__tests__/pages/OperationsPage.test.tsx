import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { OperationsPage } from '../../pages/operations/OperationsPage.js';

afterEach(cleanup);

vi.mock('../../hooks/useOperationalMetrics.js', () => {
  const baseData = {
    period: '7d',
    range: { from: '2026-02-15T00:00:00Z', to: '2026-02-22T00:00:00Z' },
    totals: { alerts: 4, incidents: 1, runbook_executions: 3 },
    mttr: { avg_ms: 1200000, p50_ms: 900000, p90_ms: 1800000, p95_ms: 2000000 },
    resolution: { self_healing_pct: 50, manual_pct: 50, escalated_pct: 25 },
    comparison: { previous_avg_ms: 1500000, delta_pct: -20 },
    trends: { mttr: [{ timestamp: '2026-02-21T00:00:00Z', value: 1200000 }] },
  };

  return {
    useOperationalMetrics: (_period: string, groupBy: string) => {
      if (groupBy === 'agent') {
        return {
          data: {
            ...baseData,
            breakdown: {
              group_by: 'agent',
              rows: [
                { agent_id: 'a1', agent_name: 'agent-a', alert_count: 2, mttr_avg_ms: 1100000 },
                { agent_id: 'a2', agent_name: 'agent-b', alert_count: 2, mttr_avg_ms: 1300000 },
              ],
            },
          },
          loading: false,
          error: null,
        };
      }

      if (groupBy === 'runbook') {
        return {
          data: {
            ...baseData,
            breakdown: {
              group_by: 'runbook',
              rows: [
                { runbook_id: 'r1', runbook_name: 'RB-1', executions: 2, success_rate: 50, avg_duration_ms: 300000 },
              ],
            },
          },
          loading: false,
          error: null,
        };
      }

      return {
        data: {
          ...baseData,
          breakdown: {
            group_by: 'alert_type',
            rows: [
              { alert_type: 'threshold', alert_count: 3, mttr_avg_ms: 1200000 },
              { alert_type: 'absence', alert_count: 1, mttr_avg_ms: 900000 },
            ],
          },
        },
        loading: false,
        error: null,
      };
    },
  };
});

describe('OperationsPage', () => {
  it('should render KPI cards and charts for operational metrics', () => {
    render(<MemoryRouter><OperationsPage /></MemoryRouter>);

    expect(screen.getByText('Operaciones')).toBeDefined();
    expect(screen.getByText(/MTTR actual/i)).toBeDefined();
    expect(screen.getByText(/Auto-resoluci/)).toBeDefined();
    expect(screen.getByText(/Tendencia MTTR/i)).toBeDefined();
    expect(screen.getByText(/Alertas por tipo/i)).toBeDefined();
  });
});
