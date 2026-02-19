import type { RiskLevel } from '@it-agents/shared';
import { DiagnosticProgress } from './components/DiagnosticProgress.js';
import { RootCauseCard } from './components/RootCauseCard.js';
import { ActionCard } from './components/ActionCard.js';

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

interface DiagnosticPageProps {
  status: 'pending' | 'analyzing' | 'completed' | 'failed' | 'timeout';
  result: DiagnosticResultData | null;
  error: string | null;
  onRetry: () => void;
  onAcceptAction: (idx: number) => void;
  onModifyAction: (idx: number) => void;
  onDismissAction: (idx: number) => void;
}

export function DiagnosticPage({
  status,
  result,
  error,
  onRetry,
  onAcceptAction,
  onModifyAction,
  onDismissAction,
}: DiagnosticPageProps) {
  if (status === 'pending' || status === 'analyzing') {
    return <DiagnosticProgress status={status} />;
  }

  if (status === 'failed' || status === 'timeout') {
    return (
      <div className="diagnostic-error">
        <p className="error-message">{error ?? 'Diagnostico fallido'}</p>
        <button onClick={onRetry} aria-label="Reintentar">
          Reintentar
        </button>
      </div>
    );
  }

  if (status === 'completed' && result) {
    return (
      <div className="diagnostic-results">
        <RootCauseCard
          summary={result.root_cause.summary}
          details={result.root_cause.details}
          confidence={result.root_cause.confidence}
        />
        <h3>Acciones Recomendadas</h3>
        {result.recommended_actions.map((action, idx) => (
          <ActionCard
            key={idx}
            action={action}
            onAccept={() => onAcceptAction(idx)}
            onModify={() => onModifyAction(idx)}
            onDismiss={() => onDismissAction(idx)}
          />
        ))}
      </div>
    );
  }

  return null;
}
