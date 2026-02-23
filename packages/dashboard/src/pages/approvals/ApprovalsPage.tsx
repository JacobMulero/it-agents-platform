import { useState, useEffect, useCallback } from 'react';
import { PendingApprovalsList } from './PendingApprovalsList.js';
import type { ApprovalRequestItem } from './PendingApprovalsList.js';
import { useApiClient } from '../../hooks/useApiClient.js';

type Tab = 'pending' | 'history';

interface AuditEntry {
  id: string;
  event_type: string;
  actor_id: string;
  created_at: string;
  details: Record<string, unknown>;
}

export function ApprovalsPage() {
  const api = useApiClient();
  const [activeTab, setActiveTab] = useState<Tab>('pending');
  const [requests, setRequests] = useState<ApprovalRequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const fetchRequests = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const data = await api.get<ApprovalRequestItem[]>('/approval-requests?status=pending');
      setRequests(Array.isArray(data) ? data : []);
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : 'Error al cargar aprobaciones');
    } finally {
      setLoading(false);
    }
  }, [api]);

  const fetchAuditLogs = useCallback(async () => {
    setAuditLoading(true);
    try {
      const data = await api.get<AuditEntry[]>('/audit/approvals?limit=50');
      setAuditLogs(Array.isArray(data) ? data : []);
    } catch {
      setAuditLogs([]);
    } finally {
      setAuditLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void fetchRequests();
  }, [fetchRequests]);

  useEffect(() => {
    if (activeTab === 'history') {
      void fetchAuditLogs();
    }
  }, [activeTab, fetchAuditLogs]);

  const handleApprove = async (id: string) => {
    setActionError(null);
    try {
      await api.put(`/approval-requests/${id}/decide`, { decision: 'approved' });
      setRequests((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Error al aprobar la solicitud');
    }
  };

  const handleReject = async (id: string) => {
    setActionError(null);
    try {
      await api.put(`/approval-requests/${id}/decide`, { decision: 'rejected' });
      setRequests((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Error al rechazar la solicitud');
    }
  };

  return (
    <div>
      <h1 className="text-2xl font-bold text-slate-100 mb-4">Aprobaciones</h1>
      <div className="flex gap-1 mb-4">
        <button
          role="button"
          aria-pressed={activeTab === 'pending'}
          onClick={() => setActiveTab('pending')}
          className={`px-4 py-2 text-sm rounded-md transition-colors ${
            activeTab === 'pending'
              ? 'bg-slate-800 text-slate-100 font-medium'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          Pendientes ({requests.length})
        </button>
        <button
          role="button"
          aria-pressed={activeTab === 'history'}
          onClick={() => setActiveTab('history')}
          className={`px-4 py-2 text-sm rounded-md transition-colors ${
            activeTab === 'history'
              ? 'bg-slate-800 text-slate-100 font-medium'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          Historial
        </button>
      </div>

      {actionError && (
        <div className="mb-3 p-3 bg-red-900/30 border border-red-700 rounded-md text-red-300 text-sm">
          {actionError}
        </div>
      )}

      {activeTab === 'pending' && (
        loading ? (
          <p className="text-slate-400">Cargando...</p>
        ) : fetchError ? (
          <div className="text-center py-8">
            <p className="text-red-400 mb-3">{fetchError}</p>
            <button
              onClick={() => void fetchRequests()}
              className="bg-slate-700 hover:bg-slate-600 text-slate-200 rounded-md px-4 py-2 text-sm transition-colors"
            >
              Reintentar
            </button>
          </div>
        ) : (
          <PendingApprovalsList
            requests={requests}
            onApprove={handleApprove}
            onReject={handleReject}
          />
        )
      )}

      {activeTab === 'history' && (
        auditLoading ? (
          <p className="text-slate-400">Cargando historial...</p>
        ) : auditLogs.length === 0 ? (
          <p className="text-slate-500 p-4">No hay decisiones registradas</p>
        ) : (
          <table role="grid" className="w-full text-sm responsive-table">
            <thead>
              <tr className="text-slate-400 border-b border-slate-700">
                <th className="text-left py-2 px-3">Evento</th>
                <th className="text-left py-2 px-3">Actor</th>
                <th className="text-left py-2 px-3">Fecha</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.map((log) => (
                <tr key={log.id} className="border-b border-slate-800 text-slate-300">
                  <td data-label="Evento" className="py-2 px-3">{log.event_type}</td>
                  <td data-label="Actor" className="py-2 px-3 font-mono text-xs">{log.actor_id}</td>
                  <td data-label="Fecha" className="py-2 px-3">{new Date(log.created_at).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )
      )}
    </div>
  );
}
