import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ScheduledTaskForm } from '../../../pages/ScheduledTasks/ScheduledTaskForm.js';

afterEach(cleanup);

const mockAgents = [
  { id: 'a1', name: 'Server-01' },
  { id: 'a2', name: 'Server-02' },
];

describe('ScheduledTaskForm', () => {
  it('should render all form fields', () => {
    render(
      <MemoryRouter>
        <ScheduledTaskForm agents={mockAgents} onSubmit={vi.fn()} onCancel={vi.fn()} />
      </MemoryRouter>,
    );
    expect(screen.getByLabelText(/name/i)).toBeDefined();
    expect(screen.getByLabelText(/agent/i)).toBeDefined();
    expect(screen.getByLabelText(/prompt/i)).toBeDefined();
    expect(screen.getByLabelText(/schedule type/i)).toBeDefined();
    expect(screen.getByLabelText(/timeout/i)).toBeDefined();
  });

  it('should call onSubmit with form data', () => {
    const onSubmit = vi.fn();
    render(
      <MemoryRouter>
        <ScheduledTaskForm agents={mockAgents} onSubmit={onSubmit} onCancel={vi.fn()} />
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: 'Test Task' } });
    fireEvent.change(screen.getByLabelText(/agent/i), { target: { value: 'a1' } });
    fireEvent.change(screen.getByLabelText(/prompt/i), { target: { value: 'Do something' } });
    fireEvent.change(screen.getByLabelText(/schedule value/i), { target: { value: '0 2 * * *' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    expect(onSubmit).toHaveBeenCalledOnce();
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      name: 'Test Task',
      agent_id: 'a1',
      prompt: 'Do something',
    });
  });

  it('should show cron preview for cron schedule type', () => {
    render(
      <MemoryRouter>
        <ScheduledTaskForm agents={mockAgents} onSubmit={vi.fn()} onCancel={vi.fn()} />
      </MemoryRouter>,
    );
    // Default schedule type is cron
    fireEvent.change(screen.getByLabelText(/schedule value/i), { target: { value: '0 2 * * *' } });
    // Should show some schedule preview text
    expect(screen.getByTestId('cron-preview')).toBeDefined();
  });

  it('should call onCancel when cancel clicked', () => {
    const onCancel = vi.fn();
    render(
      <MemoryRouter>
        <ScheduledTaskForm agents={mockAgents} onSubmit={vi.fn()} onCancel={onCancel} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
    expect(onCancel).toHaveBeenCalledOnce();
  });
});
