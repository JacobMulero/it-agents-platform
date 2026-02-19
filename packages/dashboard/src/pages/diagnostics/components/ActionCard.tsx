import type { RiskLevel } from '@it-agents/shared';

interface ActionProps {
  description: string;
  command: string | null;
  risk_level: RiskLevel;
  expected_outcome: string;
  order: number;
}

interface ActionCardProps {
  action: ActionProps;
  onAccept: () => void;
  onModify: () => void;
  onDismiss: () => void;
}

export function ActionCard({ action, onAccept, onModify, onDismiss }: ActionCardProps) {
  return (
    <div className="action-card">
      <div className="action-header">
        <span className="action-description">{action.description}</span>
        <span className={`risk-badge risk-${action.risk_level}`}>{action.risk_level}</span>
      </div>
      {action.command && <code className="action-command">{action.command}</code>}
      <p className="action-outcome">{action.expected_outcome}</p>
      <div className="action-buttons">
        <button onClick={onAccept} aria-label="Aceptar">
          Aceptar
        </button>
        <button onClick={onModify} aria-label="Modificar">
          Modificar
        </button>
        <button onClick={onDismiss} aria-label="Descartar">
          Descartar
        </button>
      </div>
    </div>
  );
}
