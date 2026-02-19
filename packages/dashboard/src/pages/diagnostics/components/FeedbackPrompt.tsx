interface FeedbackPromptProps {
  actionExecuted: boolean;
  onFeedback: (resolved: boolean | null) => void;
}

export function FeedbackPrompt({ actionExecuted, onFeedback }: FeedbackPromptProps) {
  if (!actionExecuted) return null;

  return (
    <div className="bg-slate-800 border border-slate-700 rounded-lg p-4 mt-4">
      <p className="text-slate-200 mb-3">El diagnostico resolvio el problema?</p>
      <div className="flex gap-2">
        <button
          onClick={() => onFeedback(true)}
          aria-label="Si"
          className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-md px-4 py-2 text-sm transition-colors"
        >
          Si
        </button>
        <button
          onClick={() => onFeedback(false)}
          aria-label="No"
          className="bg-red-600 hover:bg-red-700 text-white rounded-md px-4 py-2 text-sm transition-colors"
        >
          No
        </button>
        <button
          onClick={() => onFeedback(null)}
          aria-label="Omitir"
          className="bg-slate-700 hover:bg-slate-600 text-slate-200 rounded-md px-4 py-2 text-sm transition-colors"
        >
          Omitir
        </button>
      </div>
    </div>
  );
}
