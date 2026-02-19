interface DiagnosticTriggerButtonProps {
  agentStatus: string;
  inProgress: boolean;
  onClick: () => void;
}

export function DiagnosticTriggerButton({ agentStatus, inProgress, onClick }: DiagnosticTriggerButtonProps) {
  const isDisabled = agentStatus === 'offline' || inProgress;

  return (
    <button
      onClick={onClick}
      disabled={isDisabled}
      title={agentStatus === 'offline' ? 'Agent offline' : inProgress ? 'Diagnostico en curso' : ''}
      className="bg-blue-600 hover:bg-blue-700 disabled:bg-slate-700 disabled:text-slate-500 text-white rounded-md px-4 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed"
    >
      {inProgress ? 'Diagnostico en curso' : 'Diagnosticar'}
    </button>
  );
}
