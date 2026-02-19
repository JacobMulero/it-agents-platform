import { RiskLevelBadge } from '../../components/approvals/RiskLevelBadge.js';
import type { RiskLevel } from '@it-agents/shared';

export interface ApprovalRequestItem {
  id: string;
  agent_id: string;
  agent_name?: string;
  action: string;
  risk_level: RiskLevel;
  status: string;
  timeout_at: string;
  created_at: string;
}

interface PendingApprovalsListProps {
  requests: ApprovalRequestItem[];
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
}

function formatTimeRemaining(timeoutAt: string): string {
  const remaining = new Date(timeoutAt).getTime() - Date.now();
  if (remaining <= 0) return 'Expired';
  const minutes = Math.floor(remaining / 60000);
  const hours = Math.floor(minutes / 60);
  if (hours > 0) return `${hours}h ${minutes % 60}m`;
  return `${minutes}m`;
}

export function PendingApprovalsList({ requests, onApprove, onReject }: PendingApprovalsListProps) {
  if (requests.length === 0) {
    return (
      <div className="text-center py-8 text-slate-500">
        <p>No hay solicitudes pendientes</p>
        <p className="text-sm mt-1">Los agents operan de forma autonoma o no requieren aprobacion.</p>
      </div>
    );
  }

  return (
    <table>
      <thead>
        <tr>
          <th>Riesgo</th>
          <th>Agent</th>
          <th>Accion</th>
          <th>Tiempo</th>
          <th>Acciones</th>
        </tr>
      </thead>
      <tbody>
        {requests.map((req) => (
          <tr key={req.id}>
            <td>
              <RiskLevelBadge level={req.risk_level} />
            </td>
            <td>
              {req.agent_name ?? req.agent_id}
            </td>
            <td>{req.action}</td>
            <td>
              {formatTimeRemaining(req.timeout_at)}
            </td>
            <td>
              <button
                onClick={() => onApprove(req.id)}
                className="text-emerald-400 hover:text-emerald-300 text-sm font-medium mr-3 transition-colors"
              >
                Aprobar
              </button>
              <button
                onClick={() => onReject(req.id)}
                className="text-red-400 hover:text-red-300 text-sm font-medium transition-colors"
              >
                Rechazar
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
