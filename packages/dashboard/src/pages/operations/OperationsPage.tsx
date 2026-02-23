import { useState } from 'react';
import type {
  OperationalAlertTypeBreakdownRow,
  OperationalAgentBreakdownRow,
  OperationalRunbookBreakdownRow,
  OperationalPeriod,
} from '@it-agents/shared';
import { useOperationalMetrics } from '../../hooks/useOperationalMetrics.js';
import { SummaryCard } from '../../components/home/SummaryCard.js';
import { LineChart } from '../../components/charts/LineChart.js';
import { BarChart } from '../../components/charts/BarChart.js';
import { LoadingSpinner } from '../../components/LoadingSpinner.js';

const PERIOD_OPTIONS: { label: string; value: OperationalPeriod }[] = [
  { label: '7d', value: '7d' },
  { label: '30d', value: '30d' },
  { label: '90d', value: '90d' },
];

function formatMinutes(valueMs: number | null): number {
  if (!valueMs || valueMs <= 0) return 0;
  return Math.round(valueMs / 60000);
}

function formatPercent(value: number): number {
  return Math.round(value);
}

export function OperationsPage() {
  const [period, setPeriod] = useState<OperationalPeriod>('7d');

  const alertTypeMetrics = useOperationalMetrics(period, 'alert_type');
  const agentMetrics = useOperationalMetrics(period, 'agent');
  const runbookMetrics = useOperationalMetrics(period, 'runbook');

  if (alertTypeMetrics.loading || agentMetrics.loading || runbookMetrics.loading) {
    return <LoadingSpinner />;
  }

  if (alertTypeMetrics.error) {
    return (
      <div className="text-center py-10 text-slate-400">
        Error al cargar metricas operativas.
      </div>
    );
  }

  const summary = alertTypeMetrics.data;
  const mttrMinutes = formatMinutes(summary?.mttr.avg_ms ?? null);
  const delta = summary?.comparison.delta_pct ?? 0;

  const mttrTrend = summary?.trends.mttr ?? [];
  const alertTypeRows = (summary?.breakdown.rows ?? []) as OperationalAlertTypeBreakdownRow[];
  const barData = alertTypeRows.map((row) => ({ label: row.alert_type, value: row.alert_count }));

  const agentRows = (agentMetrics.data?.breakdown.rows ?? []) as OperationalAgentBreakdownRow[];
  const runbookRows = (runbookMetrics.data?.breakdown.rows ?? []) as OperationalRunbookBreakdownRow[];

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-slate-100">Operaciones</h1>
        <div className="flex items-center gap-2">
          <span className="text-sm text-slate-400">Periodo</span>
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value as OperationalPeriod)}
            className="bg-slate-800 border border-slate-700 text-slate-200 text-sm rounded-md px-2 py-1"
          >
            {PERIOD_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4 mb-6">
        <SummaryCard
          title="MTTR actual (min)"
          value={mttrMinutes}
          subtitle={delta !== 0 ? `${delta > 0 ? '+' : ''}${Math.round(delta)}% vs periodo anterior` : undefined}
          color="#3b82f6"
        />
        <SummaryCard
          title="Auto-resolucion"
          value={formatPercent(summary?.resolution.self_healing_pct ?? 0)}
          subtitle="% de alertas"
          color="#22c55e"
        />
        <SummaryCard
          title="Manual"
          value={formatPercent(summary?.resolution.manual_pct ?? 0)}
          subtitle="% de alertas"
          color="#f97316"
        />
        <SummaryCard
          title="Escalacion"
          value={formatPercent(summary?.resolution.escalated_pct ?? 0)}
          subtitle="% de alertas"
          color="#ef4444"
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 mb-6">
        <div className="bg-slate-800 border border-slate-700 rounded-lg p-4">
          <h2 className="text-lg font-semibold text-slate-100 mb-3">Tendencia MTTR</h2>
          <LineChart data={mttrTrend} label="MTTR (ms)" color="#3b82f6" />
        </div>
        <div className="bg-slate-800 border border-slate-700 rounded-lg p-4">
          <h2 className="text-lg font-semibold text-slate-100 mb-3">Alertas por tipo</h2>
          <BarChart data={barData} label="Alertas" color="#f97316" />
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="bg-slate-800 border border-slate-700 rounded-lg p-4">
          <h2 className="text-lg font-semibold text-slate-100 mb-3">MTTR por agente</h2>
          {agentRows.length === 0 ? (
            <p className="text-slate-500 text-sm">No hay datos disponibles</p>
          ) : (
            <table role="grid" className="w-full text-sm responsive-table">
              <thead>
                <tr className="text-slate-400 border-b border-slate-700">
                  <th className="text-left py-2 px-3">Agente</th>
                  <th className="text-left py-2 px-3">Alertas</th>
                  <th className="text-left py-2 px-3">MTTR (min)</th>
                </tr>
              </thead>
              <tbody>
                {agentRows.map((row) => (
                  <tr key={row.agent_id} className="border-b border-slate-800 text-slate-300">
                    <td data-label="Agente" className="py-2 px-3">{row.agent_name}</td>
                    <td data-label="Alertas" className="py-2 px-3">{row.alert_count}</td>
                    <td data-label="MTTR (min)" className="py-2 px-3">{formatMinutes(row.mttr_avg_ms)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="bg-slate-800 border border-slate-700 rounded-lg p-4">
          <h2 className="text-lg font-semibold text-slate-100 mb-3">Runbooks (exito y duracion)</h2>
          {runbookRows.length === 0 ? (
            <p className="text-slate-500 text-sm">No hay datos disponibles</p>
          ) : (
            <table role="grid" className="w-full text-sm responsive-table">
              <thead>
                <tr className="text-slate-400 border-b border-slate-700">
                  <th className="text-left py-2 px-3">Runbook</th>
                  <th className="text-left py-2 px-3">Ejecuciones</th>
                  <th className="text-left py-2 px-3">Exito %</th>
                  <th className="text-left py-2 px-3">Duracion (min)</th>
                </tr>
              </thead>
              <tbody>
                {runbookRows.map((row) => (
                  <tr key={row.runbook_id} className="border-b border-slate-800 text-slate-300">
                    <td data-label="Runbook" className="py-2 px-3">{row.runbook_name}</td>
                    <td data-label="Ejecuciones" className="py-2 px-3">{row.executions}</td>
                    <td data-label="Exito %" className="py-2 px-3">{formatPercent(row.success_rate)}</td>
                    <td data-label="Duracion (min)" className="py-2 px-3">{formatMinutes(row.avg_duration_ms)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
