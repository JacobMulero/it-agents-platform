import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { UsersList } from '../../../pages/settings/components/UsersList.js';

afterEach(cleanup);

const users = [
  { id: 'u1', email: 'admin@co.com', display_name: 'Admin User', role: 'admin', created_at: '2026-01-01T00:00:00Z' },
  { id: 'u2', email: 'op@co.com', display_name: 'Operator', role: 'operator', created_at: '2026-01-02T00:00:00Z' },
  { id: 'u3', email: 'view@co.com', display_name: 'Viewer', role: 'viewer', created_at: '2026-01-03T00:00:00Z' },
];

describe('UsersList', () => {
  it('should render users table with email and role', () => {
    render(<UsersList users={users} currentUserId="u1" onChangeRole={() => {}} onDelete={() => {}} />);

    expect(screen.getByText('admin@co.com')).toBeDefined();
    expect(screen.getByText('op@co.com')).toBeDefined();
    expect(screen.getByText('view@co.com')).toBeDefined();
  });

  it('should show role badges for each user', () => {
    render(<UsersList users={users} currentUserId="u1" onChangeRole={() => {}} onDelete={() => {}} />);

    expect(screen.getByTestId('role-badge-u1').textContent).toBe('admin');
    expect(screen.getByTestId('role-badge-u2').textContent).toBe('operator');
    expect(screen.getByTestId('role-badge-u3').textContent).toBe('viewer');
  });

  it('should show empty state when no users', () => {
    render(<UsersList users={[]} currentUserId="u1" onChangeRole={() => {}} onDelete={() => {}} />);

    expect(screen.getByText(/invite your team/i)).toBeDefined();
  });
});
