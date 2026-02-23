import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Group } from '@it-agents/shared';
import { useApiClient } from '../hooks/useApiClient.js';

interface GroupFilterContextValue {
  groups: Group[];
  selectedGroup: string | null;
  setSelectedGroup: (groupName: string | null) => void;
  loading: boolean;
  error: string | null;
}

const GroupFilterContext = createContext<GroupFilterContextValue>({
  groups: [],
  selectedGroup: null,
  setSelectedGroup: () => {},
  loading: false,
  error: null,
});

export function GroupFilterProvider({ children }: { children: ReactNode }) {
  const api = useApiClient();
  const [groups, setGroups] = useState<Group[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const fetchGroups = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await api.get<{ data: Group[] }>('/groups');
        if (!active) return;
        setGroups(res.data ?? []);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Error al cargar grupos');
        setGroups([]);
      } finally {
        if (active) setLoading(false);
      }
    };

    void fetchGroups();
    return () => {
      active = false;
    };
  }, [api]);

  useEffect(() => {
    if (selectedGroup && !groups.some((group) => group.name === selectedGroup)) {
      setSelectedGroup(null);
    }
  }, [groups, selectedGroup]);

  const value = useMemo(
    () => ({ groups, selectedGroup, setSelectedGroup, loading, error }),
    [groups, selectedGroup, loading, error],
  );

  return (
    <GroupFilterContext.Provider value={value}>
      {children}
    </GroupFilterContext.Provider>
  );
}

export function useGroupFilter(): GroupFilterContextValue {
  return useContext(GroupFilterContext);
}
