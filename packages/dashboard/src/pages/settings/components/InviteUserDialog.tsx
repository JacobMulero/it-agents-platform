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
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div data-testid="invite-dialog" className="bg-slate-800 border border-slate-700 rounded-lg p-6 w-full max-w-md">
        <h2 className="text-lg font-bold text-slate-100 mb-4">Invite User</h2>
        {error && (
          <div role="alert" className="text-red-400 text-sm mb-3 bg-red-500/10 border border-red-500/20 rounded p-2">
            {error}
          </div>
        )}
        <div className="space-y-3">
          <label className="block">
            <span className="text-slate-300 text-sm">Email</span>
            <input
              type="email"
              aria-label="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="off"
              className="block w-full mt-1"
            />
          </label>
          <label className="block">
            <span className="text-slate-300 text-sm">Role</span>
            <select
              aria-label="Role"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="block w-full mt-1"
            >
              <option value="admin">admin</option>
              <option value="operator">operator</option>
              <option value="viewer">viewer</option>
            </select>
          </label>
        </div>
        <div className="flex gap-2 mt-4 justify-end">
          <button
            onClick={onClose}
            className="bg-slate-700 hover:bg-slate-600 text-slate-200 rounded-md px-4 py-2 text-sm transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            className="bg-blue-600 hover:bg-blue-700 text-white rounded-md px-4 py-2 text-sm font-medium transition-colors"
          >
            Send Invite
          </button>
        </div>
      </div>
    </div>
  );
}
