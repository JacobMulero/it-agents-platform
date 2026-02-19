interface ErrorStateProps {
  message: string;
  onRetry: () => void;
}

export function ErrorState({ message, onRetry }: ErrorStateProps) {
  return (
    <div className="text-center py-16">
      <p className="text-red-400">{message}</p>
      <button
        onClick={onRetry}
        className="mt-4 bg-slate-700 hover:bg-slate-600 text-slate-200 rounded-md px-4 py-2 text-sm transition-colors"
      >
        Retry
      </button>
    </div>
  );
}
