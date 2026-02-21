import { useState, useEffect } from 'react';
import { useApiClient } from '../../hooks/useApiClient.js';
import { SettingsPage } from './SettingsPage.js';
import type { AiProviderConfig } from './AiProviderSettingsSection.js';

interface SettingsData {
  general: { name: string; tenant_id: string; created_at: string };
  approval_policy: { mode: 'always-ask' | 'allowlist' | 'critical-only' | 'autonomous'; allowlist: string[] };
  retention: { days: number };
  alerts: { cpu_threshold: number; memory_threshold: number; disk_threshold: number };
  ai_provider?: AiProviderConfig | null;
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
        const [baseRes, aiProviderRes] = await Promise.all([
          api.get<{ data: Omit<SettingsData, 'ai_provider'> }>('/tenant/settings'),
          api.get<{ data: AiProviderConfig | null }>('/tenant/settings/ai-provider').catch(() => ({ data: null })),
        ]);

        if (!cancelled) {
          setSettings({
            ...baseRes.data,
            ai_provider: aiProviderRes.data,
          });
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
      ai_provider: '/tenant/settings/ai-provider',
    };

    const endpoint = endpointMap[section];
    if (!endpoint) return;

    try {
      if (section === 'ai_provider') {
        await api.put(endpoint, data as Record<string, unknown>);
        // Refresh only the AI provider config
        const aiRes = await api.get<{ data: AiProviderConfig | null }>('/tenant/settings/ai-provider');
        setSettings((prev) => prev ? { ...prev, ai_provider: aiRes.data } : prev);
      } else {
        await api.put(endpoint, { [section === 'approval_policy' ? 'policy' : section]: data });
        // Refresh base settings
        const res = await api.get<{ data: Omit<SettingsData, 'ai_provider'> }>('/tenant/settings');
        setSettings((prev) => prev ? { ...prev, ...res.data } : prev);
      }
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
