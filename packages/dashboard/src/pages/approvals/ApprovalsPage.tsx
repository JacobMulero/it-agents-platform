import { useState, useEffect, useCallback } from 'react';
import { PendingApprovalsList } from './PendingApprovalsList.js';
import type { ApprovalRequestItem } from './PendingApprovalsList.js';

type Tab = 'pending' | 'history';

export function ApprovalsPage() {
  const [activeTab, setActiveTab] = useState<Tab>('pending');
  const [requests, setRequests] = useState<ApprovalRequestItem[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchRequests = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/approval-requests?status=pending');
      if (res.ok) {
        const data = (await res.json()) as ApprovalRequestItem[];
        setRequests(data);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchRequests();
  }, [fetchRequests]);

  const handleApprove = async (id: string) => {
    await fetch(`/api/approval-requests/${id}/decide`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'approved' }),
    });
    setRequests((prev) => prev.filter((r) => r.id !== id));
  };

  const handleReject = async (id: string) => {
    await fetch(`/api/approval-requests/${id}/decide`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'rejected' }),
    });
    setRequests((prev) => prev.filter((r) => r.id !== id));
  };

  return (
    <div>
      <h1 style={{ fontSize: 24, marginBottom: 16 }}>Aprobaciones</h1>
      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <button
          role="button"
          aria-pressed={activeTab === 'pending'}
          onClick={() => setActiveTab('pending')}
          style={{
            padding: '8px 16px',
            fontWeight: activeTab === 'pending' ? 700 : 400,
            borderBottom: activeTab === 'pending' ? '2px solid #333' : 'none',
            cursor: 'pointer',
          }}
        >
          Pendientes ({requests.length})
        </button>
        <button
          role="button"
          aria-pressed={activeTab === 'history'}
          onClick={() => setActiveTab('history')}
          style={{
            padding: '8px 16px',
            fontWeight: activeTab === 'history' ? 700 : 400,
            borderBottom: activeTab === 'history' ? '2px solid #333' : 'none',
            cursor: 'pointer',
          }}
        >
          Historial
        </button>
      </div>

      {activeTab === 'pending' && (
        loading ? (
          <p>Cargando...</p>
        ) : (
          <PendingApprovalsList
            requests={requests}
            onApprove={handleApprove}
            onReject={handleReject}
          />
        )
      )}

      {activeTab === 'history' && (
        <p style={{ color: '#888', padding: 16 }}>Historial de decisiones (proximamente)</p>
      )}
    </div>
  );
}
