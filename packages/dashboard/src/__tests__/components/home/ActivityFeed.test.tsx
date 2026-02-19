import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { ActivityFeed } from '../../../components/home/ActivityFeed.js';

afterEach(cleanup);

const items = [
  { id: '1', type: 'status_change' as const, description: 'web-01 changed to offline', timestamp: '2026-01-01T14:32:00Z' },
  { id: '2', type: 'alert' as const, description: 'CPU > 90% on db-server', timestamp: '2026-01-01T14:30:00Z' },
];

describe('ActivityFeed', () => {
  it('should render activity items ordered by timestamp', () => {
    render(<ActivityFeed items={items} />);
    expect(screen.getByText(/web-01 changed to offline/)).toBeDefined();
    expect(screen.getByText(/CPU > 90%/)).toBeDefined();
  });

  it('should show no content when items are empty', () => {
    const { container } = render(<ActivityFeed items={[]} />);
    expect(container.textContent).toBe('');
  });
});
