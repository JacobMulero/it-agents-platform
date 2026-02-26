import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { CommandOutput } from '../../../components/commands/CommandOutput.js';

afterEach(cleanup);

describe('CommandOutput', () => {
  it('should show executing state when status is running', () => {
    render(<CommandOutput command="uptime" agentName="srv1" status="running" output="" />);
    expect(screen.getByText(/executing/i)).toBeDefined();
  });

  it('should show success badge and output when completed', () => {
    render(<CommandOutput command="uptime" agentName="srv1" status="success" output="10:00 up 15 days" exitCode={0} duration={1200} />);
    expect(screen.getByText(/success/i)).toBeDefined();
    expect(screen.getByText(/10:00 up 15 days/)).toBeDefined();
  });

  it('shows Prompt IA badge when type is prompt', () => {
    render(<CommandOutput command="Analyze disk" agentName="srv1" status="success" output="ok" type="prompt" />);
    expect(screen.getByText('Prompt IA')).toBeDefined();
  });

  it('does not show Prompt IA badge when type is command', () => {
    render(<CommandOutput command="ls" agentName="srv1" status="success" output="ok" type="command" />);
    expect(screen.queryByText('Prompt IA')).toBeNull();
  });

  it('hides exit code for prompt type', () => {
    render(<CommandOutput command="Analyze" agentName="srv1" status="success" output="ok" exitCode={0} duration={500} type="prompt" />);
    expect(screen.queryByText(/exit code/i)).toBeNull();
    expect(screen.getByText(/500ms/)).toBeDefined();
  });

  it('shows exit code for command type', () => {
    render(<CommandOutput command="ls" agentName="srv1" status="success" output="ok" exitCode={0} duration={500} type="command" />);
    expect(screen.getByText(/exit code/i)).toBeDefined();
  });
});
