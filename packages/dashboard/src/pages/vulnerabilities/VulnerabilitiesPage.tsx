import { useMemo, useState } from 'react';
import type { VulnerabilitySeverity } from '@it-agents/shared';
import { useVulnerabilities } from '../../hooks/useVulnerabilities.js';
import { LoadingSpinner } from '../../components/LoadingSpinner.js';
import { ErrorState } from '../../components/shared/ErrorState.js';
import { EmptyState } from '../../components/shared/EmptyState.js';

const SEVERITY_OPTIONS: Array<{ label: string; value: VulnerabilitySeverity | '' }> = [
  { label: 'Todas', value: '' },
  { label: 'Critical', value: 'critical' },
  { label: 'High', value: 'high' },
  { label: 'Medium', value: 'medium' },
  { label: 'Low', value: 'low' },
];

export function VulnerabilitiesPage() {
  const [severity, setSeverity] = useState<VulnerabilitySeverity | ''>('');
  const [agentFilter, setAgentFilter] = useState('');
  const [packageFilter, setPackageFilter] = useState('');

  const filters = useMemo(() => ({
    severity: severity || undefined,
    agentId: agentFilter.trim() || undefined,
    packageName: packageFilter.trim() || undefined,
  }), [severity, agentFilter, packageFilter]);

  const { data, loading, error, refetch } = useVulnerabilities(filters);

  if (loading) return <LoadingSpinner />;
  if (error) return <ErrorState message={error} onRetry={refetch} />;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-slate-100">Vulnerabilidades</h1>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <div className="flex flex-col gap-2">
          <label htmlFor="severity-filter" className="text-sm text-slate-400">Severidad</label>
          <select
            id="severity-filter"
            value={severity}
            onChange={(e) => setSeverity(e.target.value as VulnerabilitySeverity | '')}
            className="bg-slate-800 border border-slate-700 text-slate-200 text-sm rounded-md px-3 py-2"
          >
            {SEVERITY_OPTIONS.map((opt) => (
              <option key={opt.label} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="agent-filter" className="text-sm text-slate-400">Agent</label>
          <input
            id="agent-filter"
            value={agentFilter}
            onChange={(e) => setAgentFilter(e.target.value)}
            placeholder="agent-1"
            className="bg-slate-800 border border-slate-700 text-slate-200 text-sm rounded-md px-3 py-2"
          />
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="package-filter" className="text-sm text-slate-400">Paquete</label>
          <input
            id="package-filter"
            value={packageFilter}
            onChange={(e) => setPackageFilter(e.target.value)}
            placeholder="nginx"
            className="bg-slate-800 border border-slate-700 text-slate-200 text-sm rounded-md px-3 py-2"
          />
        </div>
      </div>

      {data.length === 0 ? (
        <EmptyState
          title="No se encontraron vulnerabilidades"
          subtitle="Ajusta los filtros o espera al proximo escaneo de CVEs."
        />
      ) : (
        <div className="bg-slate-900 border border-slate-800 rounded-lg overflow-hidden">
          <table role="grid" className="w-full text-sm responsive-table">
            <thead>
              <tr className="text-slate-400 border-b border-slate-800">
                <th className="text-left py-3 px-4">CVE</th>
                <th className="text-left py-3 px-4">Agente</th>
                <th className="text-left py-3 px-4">Paquete</th>
                <th className="text-left py-3 px-4">Version</th>
                <th className="text-left py-3 px-4">CVSS</th>
                <th className="text-left py-3 px-4">Severidad</th>
                <th className="text-left py-3 px-4">Runbook</th>
              </tr>
            </thead>
            <tbody>
              {data.map((row) => (
                <tr key={row.id} className="border-b border-slate-800 text-slate-200">
                  <td data-label="CVE" className="py-3 px-4 font-mono text-xs">{row.cve_id}</td>
                  <td data-label="Agente" className="py-3 px-4">{row.agent_name ?? row.agent_id}</td>
                  <td data-label="Paquete" className="py-3 px-4">{row.package_name}</td>
                  <td data-label="Version" className="py-3 px-4">{row.package_version}</td>
                  <td data-label="CVSS" className="py-3 px-4">{row.cvss_score.toFixed(1)}</td>
                  <td data-label="Severidad" className="py-3 px-4 capitalize">{row.severity}</td>
                  <td data-label="Runbook" className="py-3 px-4 font-mono text-xs">{row.runbook_id ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
