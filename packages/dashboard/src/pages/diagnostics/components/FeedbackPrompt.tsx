interface FeedbackPromptProps {
  actionExecuted: boolean;
  onFeedback: (resolved: boolean | null) => void;
}

export function FeedbackPrompt({ actionExecuted, onFeedback }: FeedbackPromptProps) {
  if (!actionExecuted) return null;

  return (
    <div className="feedback-prompt">
      <p>El diagnostico resolvio el problema?</p>
      <div className="feedback-buttons">
        <button onClick={() => onFeedback(true)} aria-label="Si">
          Si
        </button>
        <button onClick={() => onFeedback(false)} aria-label="No">
          No
        </button>
        <button onClick={() => onFeedback(null)} aria-label="Omitir">
          Omitir
        </button>
      </div>
    </div>
  );
}
