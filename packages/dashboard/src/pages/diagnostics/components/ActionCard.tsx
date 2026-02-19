import type { RiskLevel } from '@it-agents/shared';

const RISK_STYLES: Record<RiskLevel, string> = {
  low: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  medium: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  high: 'bg-orange-500/10 text-orange-400 border-orange-500/20',
  critical: 'bg-red-500/10 text-red-400 border-red-500/20',
};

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
    <div className="bg-slate-800 border border-slate-700 rounded-lg p-4 mb-3">
      <div className="flex justify-between items-center mb-2">
        <span className="text-slate-200">{action.description}</span>
        <span className={`inline-block px-2 py-0.5 rounded text-xs font-semibold border ${RISK_STYLES[action.risk_level]}`}>
          {action.risk_level}
        </span>
      </div>
      {action.command && (
        <code className="block bg-slate-950 text-emerald-400 px-3 py-2 rounded font-mono text-sm my-2">
          {action.command}
        </code>
      )}
      <p className="text-slate-400 text-sm mb-3">{action.expected_outcome}</p>
      <div className="flex gap-2">
        <button
          onClick={onAccept}
          aria-label="Aceptar"
          className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-md px-3 py-1.5 text-sm transition-colors"
        >
          Aceptar
        </button>
        <button
          onClick={onModify}
          aria-label="Modificar"
          className="bg-slate-700 hover:bg-slate-600 text-slate-200 rounded-md px-3 py-1.5 text-sm transition-colors"
        >
          Modificar
        </button>
        <button
          onClick={onDismiss}
          aria-label="Descartar"
          className="text-slate-400 hover:text-slate-200 rounded-md px-3 py-1.5 text-sm transition-colors"
        >
          Descartar
        </button>
      </div>
    </div>
  );
}
