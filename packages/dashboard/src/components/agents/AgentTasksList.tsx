export interface AgentTask {
  id: string;
  name: string;
  schedule: string;
  last_result: string;
}

interface AgentTasksListProps {
  tasks: AgentTask[];
}

export function AgentTasksList({ tasks }: AgentTasksListProps) {
  if (tasks.length === 0) {
    return <p className="text-slate-500 text-sm">No scheduled tasks</p>;
  }

  return (
    <ul className="divide-y divide-slate-700/50">
      {tasks.map((task) => (
        <li key={task.id} className="flex justify-between py-2">
          <span className="text-slate-300">{task.name}</span>
          <span className="text-slate-500 text-sm">{task.schedule}</span>
        </li>
      ))}
    </ul>
  );
}
