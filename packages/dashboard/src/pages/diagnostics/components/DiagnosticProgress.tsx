interface DiagnosticProgressProps {
  status: 'pending' | 'analyzing';
}

function getStepClasses(state: 'active' | 'completed' | 'inactive') {
  const container = {
    active: 'bg-blue-500/10 border border-blue-500/20',
    completed: 'bg-emerald-500/10 border border-emerald-500/20',
    inactive: 'bg-slate-800 border border-slate-700',
  };
  const dot = {
    active: 'bg-blue-500 animate-pulse',
    completed: 'bg-emerald-500',
    inactive: 'bg-slate-600',
  };
  const label = {
    active: 'text-blue-400',
    completed: 'text-emerald-400',
    inactive: 'text-slate-500',
  };
  return { container: container[state], dot: dot[state], label: label[state] };
}

export function DiagnosticProgress({ status }: DiagnosticProgressProps) {
  const step1State = status === 'pending' ? 'active' : 'completed';
  const step2State = status === 'analyzing' ? 'active' : 'inactive';

  const step1 = getStepClasses(step1State);
  const step2 = getStepClasses(step2State);

  return (
    <div className="space-y-4 py-8">
      <div
        data-testid="step-1"
        className={`flex items-center gap-3 p-3 rounded-lg ${step1.container}`}
      >
        <span className={`w-2 h-2 rounded-full ${step1.dot}`} />
        <span className={`text-sm ${step1.label}`}>Recolectando datos del servidor...</span>
      </div>
      <div
        data-testid="step-2"
        className={`flex items-center gap-3 p-3 rounded-lg ${step2.container}`}
      >
        <span className={`w-2 h-2 rounded-full ${step2.dot}`} />
        <span className={`text-sm ${step2.label}`}>Analizando con inteligencia artificial...</span>
      </div>
    </div>
  );
}
