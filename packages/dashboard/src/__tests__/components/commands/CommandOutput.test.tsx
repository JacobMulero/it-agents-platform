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
});
