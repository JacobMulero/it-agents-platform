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
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold text-slate-100">
          Team Members <span className="text-slate-400 text-lg font-normal ml-2">{users.length}</span>
        </h1>
        <button
          onClick={() => setShowInvite(true)}
          className="bg-blue-600 hover:bg-blue-700 text-white rounded-md px-4 py-2 text-sm font-medium transition-colors"
        >
          Invite User
        </button>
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
