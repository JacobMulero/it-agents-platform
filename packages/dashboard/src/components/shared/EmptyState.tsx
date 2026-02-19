interface EmptyStateProps {
  title: string;
  subtitle: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({ title, subtitle, actionLabel, onAction }: EmptyStateProps) {
  return (
    <div className="text-center py-16">
      <h2 className="text-lg font-semibold text-slate-200">{title}</h2>
      <p className="text-slate-400 mt-1">{subtitle}</p>
      {actionLabel && onAction && (
        <button
          onClick={onAction}
          className="mt-4 bg-blue-600 hover:bg-blue-700 text-white rounded-md px-4 py-2 text-sm transition-colors"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
