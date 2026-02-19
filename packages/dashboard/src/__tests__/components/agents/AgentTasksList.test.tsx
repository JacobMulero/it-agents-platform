import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { AgentTasksList } from '../../../components/agents/AgentTasksList.js';

afterEach(cleanup);

describe('AgentTasksList', () => {
  it('should render tasks with name and schedule', () => {
    const tasks = [
      { id: '1', name: 'backup', schedule: '0 2 * * *', last_result: 'success' },
      { id: '2', name: 'cleanup', schedule: '0 */6 * * *', last_result: 'failure' },
    ];
    render(<AgentTasksList tasks={tasks} />);
    expect(screen.getByText('backup')).toBeDefined();
    expect(screen.getByText('cleanup')).toBeDefined();
  });

  it('should show empty message when no tasks', () => {
    render(<AgentTasksList tasks={[]} />);
    expect(screen.getByText(/no.*task/i)).toBeDefined();
  });
});
