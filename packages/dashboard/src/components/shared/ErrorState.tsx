interface ErrorStateProps {
  message: string;
  onRetry: () => void;
}

export function ErrorState({ message, onRetry }: ErrorStateProps) {
  return (
    <div style={{ textAlign: 'center', padding: 48 }}>
      <p>{message}</p>
      <button onClick={onRetry}>Retry</button>
    </div>
  );
}
