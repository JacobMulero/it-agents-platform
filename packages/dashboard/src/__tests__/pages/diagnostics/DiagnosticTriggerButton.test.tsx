import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { DiagnosticTriggerButton } from '../../../pages/diagnostics/components/DiagnosticTriggerButton.js';

afterEach(cleanup);

describe('DiagnosticTriggerButton', () => {
  it('should render enabled button when agent is online', () => {
    render(<DiagnosticTriggerButton agentStatus="online" inProgress={false} onClick={vi.fn()} />);
    const button = screen.getByRole('button', { name: /diagnosticar/i });
    expect((button as HTMLButtonElement).disabled).toBe(false);
  });

  it('should render disabled button when agent is offline', () => {
    render(<DiagnosticTriggerButton agentStatus="offline" inProgress={false} onClick={vi.fn()} />);
    const button = screen.getByRole('button');
    expect((button as HTMLButtonElement).disabled).toBe(true);
  });

  it('should render disabled when diagnostic in progress', () => {
    render(<DiagnosticTriggerButton agentStatus="online" inProgress={true} onClick={vi.fn()} />);
    const button = screen.getByRole('button');
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/en curso/i)).toBeDefined();
  });

  it('should call onClick when clicked', () => {
    const onClick = vi.fn();
    render(<DiagnosticTriggerButton agentStatus="online" inProgress={false} onClick={onClick} />);
    fireEvent.click(screen.getByRole('button'));
    expect(onClick).toHaveBeenCalledOnce();
  });
});
