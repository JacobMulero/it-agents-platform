import { useState, useEffect } from 'react';
import { useApiClient } from '../../hooks/useApiClient.js';
import { SettingsPage } from './SettingsPage.js';

interface SettingsData {
  general: { name: string; tenant_id: string; created_at: string };
  approval_policy: { mode: 'always-ask' | 'allowlist' | 'critical-only' | 'autonomous'; allowlist: string[] };
  retention: { days: number };
  alerts: { cpu_threshold: number; memory_threshold: number; disk_threshold: number };
}

export function SettingsPageWrapper() {
  const api = useApiClient();
  const [settings, setSettings] = useState<SettingsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function fetchSettings() {
      setLoading(true);
      setError(null);
      try {
        const res = await api.get<{ data: SettingsData }>('/tenant/settings');
        if (!cancelled) {
          setSettings(res.data);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Error al cargar la configuración');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void fetchSettings();

    return () => {
      cancelled = true;
    };
  }, [api]);

  async function handleSave(section: string, data: unknown) {
    const endpointMap: Record<string, string> = {
      approval_policy: '/tenant/settings/approval-policy',
      retention: '/tenant/settings/retention',
      alerts: '/tenant/settings/alerts',
    };

    const endpoint = endpointMap[section];
    if (!endpoint) return;

    try {
      await api.put(endpoint, { [section === 'approval_policy' ? 'policy' : section]: data });
      // Refresh settings after save
      const res = await api.get<{ data: SettingsData }>('/tenant/settings');
      setSettings(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al guardar la configuración');
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <p className="text-slate-400 text-sm">Cargando configuración...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center py-12">
        <p className="text-red-400 text-sm">{error}</p>
      </div>
    );
  }

  if (!settings) {
    return null;
  }

  return <SettingsPage settings={settings} onSave={handleSave} />;
}
