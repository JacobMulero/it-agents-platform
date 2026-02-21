import { useState, useEffect } from 'react';
import { useApiClient } from '../../hooks/useApiClient.js';
import { UsersPage } from './UsersPage.js';

interface UserRow {
  id: string;
  email: string;
  display_name: string;
  role: string;
  created_at: string;
}

export function UsersPageWrapper() {
  const api = useApiClient();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState<string | undefined>(undefined);

  async function fetchUsers() {
    try {
      const res = await api.get<{ data: UserRow[] }>('/users');
      setUsers(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar los usuarios');
    }
  }

  useEffect(() => {
    let cancelled = false;

    async function initialLoad() {
      setLoading(true);
      setError(null);
      try {
        const [usersRes, meRes] = await Promise.all([
          api.get<{ data: UserRow[] }>('/users'),
          api.get<{ data: { id: string } }>('/users/me'),
        ]);
        if (!cancelled) {
          setUsers(usersRes.data);
          setCurrentUserId(meRes.data.id);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Error al cargar los usuarios');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void initialLoad();

    return () => {
      cancelled = true;
    };
  }, [api]);

  async function handleInvite(email: string, role: string) {
    setInviteError(undefined);
    try {
      await api.post('/users', { email, role });
      await fetchUsers();
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : 'Error al invitar al usuario');
    }
  }

  async function handleChangeRole(userId: string, newRole: string) {
    try {
      await api.put(`/users/${userId}`, { role: newRole });
      await fetchUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cambiar el rol');
    }
  }

  async function handleDelete(userId: string) {
    try {
      await api.del(`/users/${userId}`);
      await fetchUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al eliminar el usuario');
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <p className="text-slate-400 text-sm">Cargando usuarios...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center py-12">
        <p className="text-red-400 text-sm">{error}</p>
      </div>
    );
  }

  return (
    <UsersPage
      users={users}
      currentUserId={currentUserId}
      onInvite={handleInvite}
      onChangeRole={handleChangeRole}
      onDelete={handleDelete}
      inviteError={inviteError}
    />
  );
}
