import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { DiagnosticPage } from './DiagnosticPage.js';
import { DiagnosticHistory } from './components/DiagnosticHistory.js';
import { DiagnosticTriggerButton } from './components/DiagnosticTriggerButton.js';
import { useApiClient } from '../../hooks/useApiClient.js';
import type { RiskLevel } from '@it-agents/shared';

type DiagnosticStatus = 'idle' | 'analyzing' | 'completed' | 'failed' | 'timeout';

interface DiagnosticResultData {
  root_cause: { summary: string; details: string; confidence: number };
  recommended_actions: Array<{
    description: string;
    command: string | null;
    risk_level: RiskLevel;
    expected_outcome: string;
    order: number;
  }>;
}

interface DiagnosticActionRow {
  id: string;
  order: number;
  description: string;
  command: string | null;
  risk_level: string;
  expected_outcome: string | null;
  status: string;
  modified_command: string | null;
}

interface DiagnosticRecord {
  id: string;
  status: string;
  ai_response: {
    summary?: string;
    sections?: Array<{ narrative: string }>;
    partial?: boolean;
  } | null;
  actions: DiagnosticActionRow[];
}

interface HistoryEntry {
  id: string;
  status: string;
  created_at: string;
  trigger: string;
  confidence: number | null;
}

function mapDiagnosticToResult(record: DiagnosticRecord): DiagnosticResultData {
  const ai = record.ai_response;
  const validRiskLevels: RiskLevel[] = ['low', 'medium', 'high', 'critical'];
  return {
    root_cause: {
      summary: ai?.summary ?? 'Diagnóstico completado',
      details: ai?.sections?.map((s) => s.narrative).join('\n') ?? '',
      confidence: ai?.partial === false ? 0.9 : 0.7,
    },
    recommended_actions: record.actions.map((a) => ({
      description: a.description,
      command: a.command,
      risk_level: (validRiskLevels.includes(a.risk_level as RiskLevel)
        ? a.risk_level
        : 'low') as RiskLevel,
      expected_outcome: a.expected_outcome ?? '',
      order: a.order,
    })),
  };
}

const POLL_INTERVAL_MS = 3000;
const MAX_POLL_RETRIES = 40; // ~2 minutes

export function DiagnosticPageWrapper() {
  const { id: agentId } = useParams<{ id: string }>();
  const api = useApiClient();

  const [status, setStatus] = useState<DiagnosticStatus>('idle');
  const [result, setResult] = useState<DiagnosticResultData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [diagnosticId, setDiagnosticId] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  const loadHistory = useCallback(async () => {
    if (!agentId) return;
    try {
      const data = await api.get<HistoryEntry[]>(`/agents/${agentId}/diagnostics`);
      setHistory(Array.isArray(data) ? data : []);
    } catch {
      // history is best-effort
    }
  }, [agentId, api]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const pollDiagnostic = useCallback(
    async (id: string): Promise<void> => {
      let retries = 0;

      const poll = async (): Promise<void> => {
        if (retries >= MAX_POLL_RETRIES) {
          setStatus('timeout');
          setError('Tiempo de espera agotado. El diagnóstico tardó demasiado.');
          void loadHistory();
          return;
        }

        try {
          const record = await api.get<DiagnosticRecord>(`/diagnostics/${id}`);

          if (record.status === 'analyzing') {
            retries++;
            await new Promise<void>((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
            return poll();
          }

          if (record.status === 'completed') {
            setResult(mapDiagnosticToResult(record));
            setStatus('completed');
            void loadHistory();
          } else {
            setStatus(record.status as 'failed' | 'timeout');
            setError('El diagnóstico no pudo completarse');
            void loadHistory();
          }
        } catch (err) {
          setStatus('failed');
          setError(err instanceof Error ? err.message : 'Error al obtener resultado del diagnóstico');
        }
      };

      await poll();
    },
    [api, loadHistory],
  );

  const handleTrigger = useCallback(async () => {
    if (!agentId || status === 'analyzing') return;

    setStatus('analyzing');
    setResult(null);
    setError(null);

    try {
      const res = await api.post<{ diagnostic_id: string }>(`/agents/${agentId}/diagnostics`, {});
      setDiagnosticId(res.diagnostic_id);
      await pollDiagnostic(res.diagnostic_id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al iniciar diagnóstico';
      if (msg.includes('409') || msg.toLowerCase().includes('conflict')) {
        setError('Ya hay un diagnóstico en curso para este agente');
      } else {
        setError(msg);
      }
      setStatus('failed');
    }
  }, [agentId, status, api, pollDiagnostic]);

  const handleRetry = useCallback(() => {
    setStatus('idle');
    setResult(null);
    setError(null);
    setDiagnosticId(null);
  }, []);

  const handleAcceptAction = useCallback(
    async (idx: number) => {
      if (!diagnosticId) return;
      try {
        await api.patch(`/diagnostics/${diagnosticId}/actions/${idx}`, { status: 'accepted' });
      } catch {
        // best-effort
      }
    },
    [diagnosticId, api],
  );

  const handleModifyAction = useCallback(
    async (idx: number) => {
      if (!diagnosticId) return;
      try {
        await api.patch(`/diagnostics/${diagnosticId}/actions/${idx}`, { status: 'modified' });
      } catch {
        // best-effort
      }
    },
    [diagnosticId, api],
  );

  const handleDismissAction = useCallback(
    async (idx: number) => {
      if (!diagnosticId) return;
      try {
        await api.patch(`/diagnostics/${diagnosticId}/actions/${idx}`, { status: 'dismissed' });
      } catch {
        // best-effort
      }
    },
    [diagnosticId, api],
  );

  const pageStatus =
    status === 'idle'
      ? ('pending' as const)
      : (status as 'pending' | 'analyzing' | 'completed' | 'failed' | 'timeout');

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-slate-100">Diagnóstico del Agente</h1>
        <DiagnosticTriggerButton
          agentStatus="online"
          inProgress={status === 'analyzing'}
          onClick={() => void handleTrigger()}
        />
      </div>

      {status !== 'idle' && (
        <div className="mb-6">
          <DiagnosticPage
            status={pageStatus}
            result={result}
            error={error}
            onRetry={handleRetry}
            onAcceptAction={(idx) => void handleAcceptAction(idx)}
            onModifyAction={(idx) => void handleModifyAction(idx)}
            onDismissAction={(idx) => void handleDismissAction(idx)}
          />
        </div>
      )}

      {history.length > 0 && (
        <div className="mt-6">
          <h2 className="text-lg font-semibold text-slate-200 mb-3">Historial de diagnósticos</h2>
          <DiagnosticHistory diagnostics={history} />
        </div>
      )}
    </div>
  );
}
