import { UsersPage } from './UsersPage.js';

// Stateful wrapper - will connect to API hooks in future
export function UsersPageWrapper() {
  const mockUsers = [
    { id: 'u1', email: 'admin@example.com', display_name: 'Admin', role: 'admin', created_at: '2026-01-01' },
  ];

  return (
    <UsersPage
      users={mockUsers}
      currentUserId="u1"
      onInvite={() => {}}
      onChangeRole={() => {}}
      onDelete={() => {}}
    />
  );
}
