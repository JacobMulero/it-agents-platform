import { useState } from 'react';

interface InviteUserDialogProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (email: string, role: string) => void;
  error?: string;
}

export function InviteUserDialog({ open, onClose, onSubmit, error }: InviteUserDialogProps) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('operator');

  if (!open) return null;

  const handleSubmit = () => {
    onSubmit(email, role);
  };

  return (
    <div data-testid="invite-dialog">
      <h2>Invite User</h2>
      {error && <div role="alert">{error}</div>}
      <label>
        Email
        <input
          type="email"
          aria-label="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="off"
        />
      </label>
      <label>
        Role
        <select aria-label="Role" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="admin">admin</option>
          <option value="operator">operator</option>
          <option value="viewer">viewer</option>
        </select>
      </label>
      <button onClick={handleSubmit}>Send Invite</button>
      <button onClick={onClose}>Cancel</button>
    </div>
  );
}
