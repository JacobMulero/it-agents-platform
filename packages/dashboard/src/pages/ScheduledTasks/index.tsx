import { useScheduledTasks } from '../../hooks/useScheduledTasks.js';
import { ScheduledTasksList } from './ScheduledTasksList.js';
import { LoadingSpinner } from '../../components/LoadingSpinner.js';

export function ScheduledTasksPage() {
  const { tasks, loading, error } = useScheduledTasks();

  return (
    <div>
      <h1>Scheduled Tasks</h1>
      {loading && <LoadingSpinner />}
      {error && (
        <div role="alert" style={{ color: '#ef4444', padding: 16 }}>
          Error: {error}
        </div>
      )}
      {!loading && !error && (
        <ScheduledTasksList tasks={tasks} onCreateClick={() => {}} />
      )}
    </div>
  );
}
