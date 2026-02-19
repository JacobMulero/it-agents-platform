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
    >
      {inProgress ? 'Diagnostico en curso' : 'Diagnosticar'}
    </button>
  );
}
