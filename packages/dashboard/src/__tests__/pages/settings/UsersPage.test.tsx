import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { UsersPage } from '../../../pages/settings/UsersPage.js';

afterEach(cleanup);

const users = [
  { id: 'u1', email: 'admin@co.com', display_name: 'Admin', role: 'admin', created_at: '2026-01-01T00:00:00Z' },
  { id: 'u2', email: 'op@co.com', display_name: 'Operator', role: 'operator', created_at: '2026-01-02T00:00:00Z' },
];

describe('UsersPage', () => {
  it('should render title and invite button', () => {
    render(
      <UsersPage
        users={users}
        currentUserId="u1"
        onInvite={() => {}}
        onChangeRole={() => {}}
        onDelete={() => {}}
      />,
    );

    expect(screen.getByText(/team members/i)).toBeDefined();
    expect(screen.getByText(/invite user/i)).toBeDefined();
  });

  it('should show user count in header', () => {
    render(
      <UsersPage
        users={users}
        currentUserId="u1"
        onInvite={() => {}}
        onChangeRole={() => {}}
        onDelete={() => {}}
      />,
    );

    expect(screen.getByText('2')).toBeDefined();
  });

  it('should open invite dialog when clicking invite button', () => {
    render(
      <UsersPage
        users={users}
        currentUserId="u1"
        onInvite={() => {}}
        onChangeRole={() => {}}
        onDelete={() => {}}
      />,
    );

    fireEvent.click(screen.getByText(/invite user/i));
    expect(screen.getByLabelText(/email/i)).toBeDefined();
  });
});
