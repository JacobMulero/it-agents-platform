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
    return <div>Invite your team to get started</div>;
  }

  return (
    <table>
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
            <td>{user.email}</td>
            <td>{user.display_name}</td>
            <td>
              <span data-testid={`role-badge-${user.id}`}>{user.role}</span>
            </td>
            <td>{new Date(user.created_at).toLocaleDateString()}</td>
            <td>
              {user.id !== currentUserId && (
                <>
                  <select
                    aria-label={`Change role for ${user.email}`}
                    value={user.role}
                    onChange={(e) => onChangeRole(user.id, e.target.value)}
                  >
                    <option value="admin">admin</option>
                    <option value="operator">operator</option>
                    <option value="viewer">viewer</option>
                  </select>
                  <button
                    aria-label={`Remove ${user.email}`}
                    onClick={() => onDelete(user.id)}
                  >
                    Remove
                  </button>
                </>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
