interface DiagnosticProgressProps {
  status: 'pending' | 'analyzing';
}

export function DiagnosticProgress({ status }: DiagnosticProgressProps) {
  return (
    <div className="diagnostic-progress">
      <div
        data-testid="step-1"
        className={`step ${status === 'pending' ? 'active' : 'completed'}`}
      >
        <span className="step-label">Recolectando datos del servidor...</span>
      </div>
      <div
        data-testid="step-2"
        className={`step ${status === 'analyzing' ? 'active' : ''}`}
      >
        <span className="step-label">Analizando con inteligencia artificial...</span>
      </div>
    </div>
  );
}
