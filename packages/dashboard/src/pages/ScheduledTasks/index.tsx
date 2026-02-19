import { useScheduledTasks } from '../../hooks/useScheduledTasks.js';
import { ScheduledTasksList } from './ScheduledTasksList.js';
import { LoadingSpinner } from '../../components/LoadingSpinner.js';

export function ScheduledTasksPage() {
  const { tasks, loading, error } = useScheduledTasks();

  return (
    <div>
      <h1 className="text-2xl font-bold text-slate-100 mb-6">Scheduled Tasks</h1>
      {loading && <LoadingSpinner />}
      {error && (
        <div role="alert" className="text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg p-4">
          Error: {error}
        </div>
      )}
      {!loading && !error && (
        <ScheduledTasksList tasks={tasks} onCreateClick={() => {}} />
      )}
    </div>
  );
}
