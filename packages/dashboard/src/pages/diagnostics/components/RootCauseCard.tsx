interface RootCauseCardProps {
  summary: string;
  details: string;
  confidence: number;
}

function getConfidenceStyles(confidence: number): string {
  if (confidence >= 0.8) return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
  if (confidence >= 0.5) return 'bg-amber-500/10 text-amber-400 border-amber-500/20';
  return 'bg-red-500/10 text-red-400 border-red-500/20';
}

export function RootCauseCard({ summary, details, confidence }: RootCauseCardProps) {
  const percentage = Math.round(confidence * 100);

  return (
    <div className="bg-slate-800 border border-slate-700 rounded-lg p-4 mb-4">
      <div className="flex justify-between items-start">
        <h3 className="text-slate-100 font-semibold">{summary}</h3>
        <span
          data-testid="confidence-badge"
          className={`inline-block px-2 py-0.5 rounded text-xs font-semibold border ${getConfidenceStyles(confidence)}`}
        >
          {percentage}%
        </span>
      </div>
      <p className="text-slate-400 text-sm mt-2">{details}</p>
    </div>
  );
}
