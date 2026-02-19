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
    return <p style={{ color: '#9ca3af' }}>No scheduled tasks</p>;
  }

  return (
    <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
      {tasks.map((task) => (
        <li key={task.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #f3f4f6' }}>
          <span>{task.name}</span>
          <span style={{ color: '#6b7280', fontSize: 14 }}>{task.schedule}</span>
        </li>
      ))}
    </ul>
  );
}
