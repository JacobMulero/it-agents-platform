interface RootCauseCardProps {
  summary: string;
  details: string;
  confidence: number;
}

function getConfidenceColor(confidence: number): string {
  if (confidence >= 0.8) return 'green';
  if (confidence >= 0.5) return 'yellow';
  return 'red';
}

export function RootCauseCard({ summary, details, confidence }: RootCauseCardProps) {
  const color = getConfidenceColor(confidence);
  const percentage = Math.round(confidence * 100);

  return (
    <div className="root-cause-card">
      <h3>{summary}</h3>
      <p>{details}</p>
      <span
        data-testid="confidence-badge"
        className={`confidence-badge ${color}`}
      >
        {percentage}%
      </span>
    </div>
  );
}
