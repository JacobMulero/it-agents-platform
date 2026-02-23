import { useEffect, useState } from 'react';
import type { NotificationPreferences } from '@it-agents/shared';
import { useApiClient } from '../../hooks/useApiClient.js';
import { usePushNotifications } from '../../hooks/usePushNotifications.js';

const PREF_LABELS: Array<{ key: keyof NotificationPreferences; label: string }> = [
  { key: 'alert_critical', label: 'Alertas criticas' },
  { key: 'approval_pending', label: 'Approvals pendientes' },
  { key: 'agent_offline', label: 'Agents offline' },
];

export function NotificationSettingsSection() {
  const api = useApiClient();
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const push = usePushNotifications();

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const res = await api.get<{ data: NotificationPreferences }>('/users/me/notification-preferences');
        if (!cancelled) {
          setPrefs(res.data);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Error al cargar preferencias');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [api]);

  async function updatePrefs(patch: Partial<NotificationPreferences>) {
    if (!prefs) return;
    const next = { ...prefs, ...patch };
    setPrefs(next);
    try {
      await api.put('/users/me/notification-preferences', patch);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al guardar preferencias');
      setPrefs(prefs);
    }
  }

  if (loading) {
    return <p className="text-slate-400 text-sm">Cargando preferencias...</p>;
  }

  if (error) {
    return <p className="text-red-400 text-sm">{error}</p>;
  }

  if (!prefs) return null;

  return (
    <div>
      <h2 className="text-xl font-bold text-slate-100 mb-4">Notificaciones push</h2>
      {!push.supported && (
        <p className="text-sm text-slate-400">Tu navegador no soporta Web Push.</p>
      )}
      {push.supported && (
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-md border border-slate-800 bg-slate-900/60 px-3 py-2">
            <div>
              <p className="text-sm font-medium text-slate-100">Activar push</p>
              <p className="text-xs text-slate-400">Recibe alertas criticas en tu movil</p>
            </div>
            <button
              type="button"
              onClick={() => updatePrefs({ push_enabled: !prefs.push_enabled })}
              className={`px-3 py-1 rounded-full text-xs ${prefs.push_enabled ? 'bg-emerald-500/20 text-emerald-200' : 'bg-slate-800 text-slate-300'}`}
            >
              {prefs.push_enabled ? 'Activo' : 'Inactivo'}
            </button>
          </div>

          <div className="rounded-md border border-slate-800 bg-slate-900/60 p-3 space-y-2">
            {PREF_LABELS.map((pref) => (
              <label key={pref.key} className="flex items-center justify-between text-sm text-slate-200">
                <span>{pref.label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(prefs[pref.key])}
                  onChange={(event) => updatePrefs({ [pref.key]: event.target.checked } as Partial<NotificationPreferences>)}
                />
              </label>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={push.subscribe}
              disabled={push.loading || !prefs.push_enabled || push.permission === 'denied'}
              className="rounded-md bg-sky-500/20 text-sky-200 px-3 py-2 text-sm"
            >
              Activar push
            </button>
            <button
              type="button"
              onClick={push.unsubscribe}
              disabled={push.loading || !push.subscribed}
              className="rounded-md bg-slate-800 text-slate-300 px-3 py-2 text-sm"
            >
              Desactivar push
            </button>
            {push.error && <span className="text-xs text-rose-400">{push.error}</span>}
          </div>
        </div>
      )}
    </div>
  );
}
