interface UserRow {
  id: string;
  email: string;
  display_name: string;
  role: string;
  created_at: string;
}

interface UsersListProps {
  users: UserRow[];
  currentUserId: string;
  onChangeRole: (userId: string, newRole: string) => void;
  onDelete: (userId: string) => void;
}

export function UsersList({ users, currentUserId, onChangeRole, onDelete }: UsersListProps) {
  if (users.length === 0) {
    return <div className="text-slate-500 text-center py-8">Invite your team to get started</div>;
  }

  return (
    <table className="responsive-table">
      <thead>
        <tr>
          <th>Email</th>
          <th>Name</th>
          <th>Role</th>
          <th>Joined</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        {users.map((user) => (
          <tr key={user.id}>
            <td data-label="Email">{user.email}</td>
            <td data-label="Name">{user.display_name}</td>
            <td data-label="Role">
              <span data-testid={`role-badge-${user.id}`} className="capitalize">{user.role}</span>
            </td>
            <td data-label="Joined">{new Date(user.created_at).toLocaleDateString()}</td>
            <td data-label="Actions">
              {user.id !== currentUserId && (
                <div className="flex items-center gap-2">
                  <select
                    aria-label={`Change role for ${user.email}`}
                    value={user.role}
                    onChange={(e) => onChangeRole(user.id, e.target.value)}
                    className="text-sm py-1"
                  >
                    <option value="admin">admin</option>
                    <option value="operator">operator</option>
                    <option value="viewer">viewer</option>
                  </select>
                  <button
                    aria-label={`Remove ${user.email}`}
                    onClick={() => onDelete(user.id)}
                    className="text-red-400 hover:text-red-300 text-sm transition-colors"
                  >
                    Remove
                  </button>
                </div>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
