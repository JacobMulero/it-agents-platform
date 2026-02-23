import { useMemo, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { AgentInfo, AlertSeverity } from '@it-agents/shared';
import type { ApprovalRequestItem } from '../approvals/PendingApprovalsList.js';
import { AgentStatusBadge } from '../../components/agents/AgentStatusBadge.js';

interface MobileAlertItem {
  id: string;
  severity: AlertSeverity;
  status: string;
  message: string;
  fired_at: string;
}

interface MobileOnCallPanelProps {
  alerts: MobileAlertItem[];
  approvals: ApprovalRequestItem[];
  agents: AgentInfo[];
  onAcknowledge: (id: string) => void;
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
  onViewAgent: (id: string) => void;
}

function useSwipeAction(onSwipe: () => void) {
  const startX = useRef<number | null>(null);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    startX.current = event.clientX;
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (startX.current == null) return;
    const deltaX = event.clientX - startX.current;
    if (deltaX > 80) {
      onSwipe();
    }
    startX.current = null;
  };

  return { onPointerDown, onPointerUp };
}

function formatTime(value: string) {
  try {
    return new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return value;
  }
}

export function MobileOnCallPanel({
  alerts,
  approvals,
  agents,
  onAcknowledge,
  onApprove,
  onReject,
  onViewAgent,
}: MobileOnCallPanelProps) {
  const activeAlerts = useMemo(() => alerts.filter((alert) => alert.status === 'active'), [alerts]);

  return (
    <div className="space-y-6">
      <section>
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-lg font-semibold text-slate-100">Alertas activas</h2>
          <span className="text-xs text-slate-400">Swipe para acknowledge</span>
        </div>
        {activeAlerts.length === 0 ? (
          <p className="text-sm text-slate-500">Sin alertas activas</p>
        ) : (
          <div className="space-y-3">
            {activeAlerts.map((alert) => {
              const swipeHandlers = useSwipeAction(() => onAcknowledge(alert.id));
              return (
                <div
                  key={alert.id}
                  className="rounded-lg border border-slate-800 bg-slate-900/60 p-3"
                  {...swipeHandlers}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs uppercase tracking-wide text-slate-400">{alert.severity}</span>
                    <span className="text-xs text-slate-500">{formatTime(alert.fired_at)}</span>
                  </div>
                  <p className="text-sm text-slate-200 mt-2">{alert.message}</p>
                  <button
                    type="button"
                    aria-label="Acknowledge alert"
                    onClick={() => onAcknowledge(alert.id)}
                    className="mt-3 w-full rounded-md bg-amber-500/20 text-amber-200 text-sm py-2"
                  >
                    Acknowledge
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <h2 className="text-lg font-semibold text-slate-100 mb-2">Aprobaciones pendientes</h2>
        {approvals.length === 0 ? (
          <p className="text-sm text-slate-500">Sin approvals pendientes</p>
        ) : (
          <div className="space-y-3">
            {approvals.map((req) => (
              <div key={req.id} className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-slate-100">{req.agent_name ?? req.agent_id}</span>
                  <span className="text-xs text-slate-500">{formatTime(req.created_at)}</span>
                </div>
                <p className="text-sm text-slate-300 mt-2">{req.action}</p>
                <div className="grid grid-cols-2 gap-2 mt-3">
                  <button
                    type="button"
                    onClick={() => onApprove(req.id)}
                    className="rounded-md bg-emerald-500/20 text-emerald-200 text-sm py-2"
                  >
                    Aprobar
                  </button>
                  <button
                    type="button"
                    onClick={() => onReject(req.id)}
                    className="rounded-md bg-rose-500/20 text-rose-200 text-sm py-2"
                  >
                    Rechazar
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="text-lg font-semibold text-slate-100 mb-2">Estado de agents</h2>
        {agents.length === 0 ? (
          <p className="text-sm text-slate-500">Sin agents registrados</p>
        ) : (
          <div className="space-y-2">
            {agents.map((agent) => (
              <div key={agent.id} className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/60 p-3">
                <div>
                  <p className="text-sm text-slate-100 font-medium">{agent.name}</p>
                  <p className="text-xs text-slate-500">{agent.hostname}</p>
                </div>
                <div className="flex items-center gap-3">
                  <AgentStatusBadge status={agent.status} />
                  <button
                    type="button"
                    aria-label="Ver detalle"
                    onClick={() => onViewAgent(agent.id)}
                    className="text-xs text-sky-300 hover:text-sky-200"
                  >
                    Ver detalle
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
