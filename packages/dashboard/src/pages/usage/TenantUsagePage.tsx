import { useState } from 'react';
import { useApiClient } from '../../hooks/useApiClient.js';
import { LoadingSpinner } from '../../components/LoadingSpinner.js';
import { BarChart } from '../../components/charts/BarChart.js';

interface TenantUsageSummary {
  tenant_id: string;
  usage: {
    api_requests_last_hour: number;
    service_bus_messages_last_hour: number;
    storage_mb_used: number;
  };
  limits: {
    max_api_requests_per_minute: number;
    max_service_bus_messages_per_minute: number;
    max_heartbeats_per_minute: number;
    max_metric_batches_per_minute: number;
    max_command_results_per_minute: number;
    storage_mb?: number;
  };
}

interface UsageCardProps {
  title: string;
  used: number;
  limit: number;
  unit: string;
  subtitle?: string;
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat('es-ES').format(value);
}

function getPercent(used: number, limit: number): number {
  if (!limit || limit <= 0) return 0;
  return Math.min(100, Math.round((used / limit) * 100));
}

function getBarColor(percent: number): string {
  if (percent >= 90) return 'bg-rose-500';
  if (percent >= 80) return 'bg-amber-500';
  return 'bg-emerald-500';
}

function UsageCard({ title, used, limit, unit, subtitle }: UsageCardProps) {
  const percent = getPercent(used, limit);
  const barClass = getBarColor(percent);
  const limitText = limit > 0 ? `${formatNumber(limit)} ${unit}` : 'Sin limite';

  return (
    <div className="bg-slate-800 border border-slate-700 rounded-lg p-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-200">{title}</h3>
        <span className="text-xs text-slate-400">{percent}%</span>
      </div>
      <div className="mt-2 text-2xl font-bold text-slate-100">
        {formatNumber(used)} <span className="text-sm font-normal text-slate-400">/ {limitText}</span>
      </div>
      {subtitle && <p className="text-xs text-slate-400 mt-1">{subtitle}</p>}
      <div className="mt-3 h-2 rounded-full bg-slate-700">
        <div className={`h-2 rounded-full ${barClass}`} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

export function TenantUsagePage() {
  const api = useApiClient();
  const [tenantId, setTenantId] = useState(() => {
    if (typeof window === 'undefined') return '';
    return localStorage.getItem('tenantUsageId') ?? '';
  });
  const [data, setData] = useState<TenantUsageSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFetch = async () => {
    const trimmed = tenantId.trim();
    if (!trimmed) {
      setError('Ingresa un tenant ID valido.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await api.get<{ data: TenantUsageSummary }>(`/tenants/${trimmed}/usage`);
      setData(res.data);
      if (typeof window !== 'undefined') {
        localStorage.setItem('tenantUsageId', trimmed);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar consumo');
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  const apiLimitHour = data ? data.limits.max_api_requests_per_minute * 60 : 0;
  const sbLimitHour = data ? data.limits.max_service_bus_messages_per_minute * 60 : 0;
  const storageLimit = data?.limits.storage_mb ?? 0;

  const barData = data ? [
    { label: 'API', value: getPercent(data.usage.api_requests_last_hour, apiLimitHour) },
    { label: 'Service Bus', value: getPercent(data.usage.service_bus_messages_last_hour, sbLimitHour) },
    { label: 'Storage', value: getPercent(data.usage.storage_mb_used, storageLimit) },
  ] : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">Consumo por tenant</h1>
          <p className="text-sm text-slate-400">Uso vs limite para API, Service Bus y almacenamiento.</p>
        </div>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void handleFetch();
          }}
        >
          <input
            value={tenantId}
            onChange={(e) => setTenantId(e.target.value)}
            placeholder="tenant-id"
            className="bg-slate-800 border border-slate-700 rounded-md px-3 py-2 text-sm text-slate-200 w-72"
          />
          <button
            type="submit"
            className="bg-blue-600 hover:bg-blue-500 text-white text-sm px-4 py-2 rounded-md"
          >
            Consultar
          </button>
        </form>
      </div>

      {error && (
        <div className="bg-rose-900/40 border border-rose-700 text-rose-200 text-sm px-4 py-3 rounded-md">
          {error}
        </div>
      )}

      {loading && (
        <LoadingSpinner />
      )}

      {!loading && data && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <UsageCard
              title="API (ultima hora)"
              used={data.usage.api_requests_last_hour}
              limit={apiLimitHour}
              unit="req/h"
              subtitle={`Limite/min: ${formatNumber(data.limits.max_api_requests_per_minute)}`}
            />
            <UsageCard
              title="Service Bus (ultima hora)"
              used={data.usage.service_bus_messages_last_hour}
              limit={sbLimitHour}
              unit="msg/h"
              subtitle={`Limite/min: ${formatNumber(data.limits.max_service_bus_messages_per_minute)}`}
            />
            <UsageCard
              title="Storage usado"
              used={data.usage.storage_mb_used}
              limit={storageLimit}
              unit="MB"
              subtitle={storageLimit ? `Limite: ${formatNumber(storageLimit)} MB` : undefined}
            />
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-[2fr,1fr] gap-6">
            <div className="bg-slate-800 border border-slate-700 rounded-lg p-4">
              <h2 className="text-lg font-semibold text-slate-100 mb-3">Uso vs limite (%)</h2>
              <BarChart data={barData} label="Uso %" color="#22c55e" />
            </div>

            <div className="bg-slate-800 border border-slate-700 rounded-lg p-4">
              <h2 className="text-lg font-semibold text-slate-100 mb-3">Limites por agente</h2>
              <ul className="text-sm text-slate-300 space-y-2">
                <li className="flex items-center justify-between">
                  <span>Heartbeats / min</span>
                  <span className="text-slate-100 font-medium">{data.limits.max_heartbeats_per_minute}</span>
                </li>
                <li className="flex items-center justify-between">
                  <span>Metric batches / min</span>
                  <span className="text-slate-100 font-medium">{data.limits.max_metric_batches_per_minute}</span>
                </li>
                <li className="flex items-center justify-between">
                  <span>Command results / min</span>
                  <span className="text-slate-100 font-medium">{data.limits.max_command_results_per_minute}</span>
                </li>
              </ul>
            </div>
          </div>
        </>
      )}

      {!loading && !data && !error && (
        <div className="bg-slate-900 border border-slate-800 text-slate-400 text-sm px-4 py-6 rounded-md">
          Introduce un tenant ID para ver el consumo actual.
        </div>
      )}
    </div>
  );
}
