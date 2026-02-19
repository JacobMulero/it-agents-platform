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
      <div style={{ textAlign: 'center', padding: 32, color: '#888' }}>
        <p>No hay solicitudes pendientes</p>
        <p style={{ fontSize: 14 }}>Los agents operan de forma autonoma o no requieren aprobacion.</p>
      </div>
    );
  }

  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead>
        <tr>
          <th style={{ textAlign: 'left', padding: 8, borderBottom: '1px solid #ddd' }}>Riesgo</th>
          <th style={{ textAlign: 'left', padding: 8, borderBottom: '1px solid #ddd' }}>Agent</th>
          <th style={{ textAlign: 'left', padding: 8, borderBottom: '1px solid #ddd' }}>Accion</th>
          <th style={{ textAlign: 'left', padding: 8, borderBottom: '1px solid #ddd' }}>Tiempo</th>
          <th style={{ textAlign: 'left', padding: 8, borderBottom: '1px solid #ddd' }}>Acciones</th>
        </tr>
      </thead>
      <tbody>
        {requests.map((req) => (
          <tr key={req.id}>
            <td style={{ padding: 8, borderBottom: '1px solid #eee' }}>
              <RiskLevelBadge level={req.risk_level} />
            </td>
            <td style={{ padding: 8, borderBottom: '1px solid #eee' }}>
              {req.agent_name ?? req.agent_id}
            </td>
            <td style={{ padding: 8, borderBottom: '1px solid #eee' }}>{req.action}</td>
            <td style={{ padding: 8, borderBottom: '1px solid #eee' }}>
              {formatTimeRemaining(req.timeout_at)}
            </td>
            <td style={{ padding: 8, borderBottom: '1px solid #eee' }}>
              <button
                onClick={() => onApprove(req.id)}
                style={{ marginRight: 8, color: '#22c55e', cursor: 'pointer' }}
              >
                Aprobar
              </button>
              <button
                onClick={() => onReject(req.id)}
                style={{ color: '#ef4444', cursor: 'pointer' }}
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
