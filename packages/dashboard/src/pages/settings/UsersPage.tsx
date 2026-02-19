import { useState } from 'react';
import { UsersList } from './components/UsersList.js';
import { InviteUserDialog } from './components/InviteUserDialog.js';

interface UserRow {
  id: string;
  email: string;
  display_name: string;
  role: string;
  created_at: string;
}

interface UsersPageProps {
  users: UserRow[];
  currentUserId: string;
  onInvite: (email: string, role: string) => void;
  onChangeRole: (userId: string, newRole: string) => void;
  onDelete: (userId: string) => void;
  inviteError?: string;
}

export function UsersPage({ users, currentUserId, onInvite, onChangeRole, onDelete, inviteError }: UsersPageProps) {
  const [showInvite, setShowInvite] = useState(false);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1>
          Team Members <span>{users.length}</span>
        </h1>
        <button onClick={() => setShowInvite(true)}>Invite User</button>
      </div>

      <UsersList
        users={users}
        currentUserId={currentUserId}
        onChangeRole={onChangeRole}
        onDelete={onDelete}
      />

      <InviteUserDialog
        open={showInvite}
        onClose={() => setShowInvite(false)}
        onSubmit={(email, role) => {
          onInvite(email, role);
          setShowInvite(false);
        }}
        error={inviteError}
      />
    </div>
  );
}
