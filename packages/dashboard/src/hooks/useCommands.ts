import { useState, useCallback, useRef, useEffect } from 'react';
import { useApiClient } from './useApiClient.js';
import type { CommandStatus, CommandType } from '@it-agents/shared';

interface CommandRow {
  id: string;
  agent_id: string;
  command: string;
  status: CommandStatus;
  output: string | null;
  exit_code: number | null;
  error_message: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  type?: CommandType;
}

export interface ActiveCommand {
  id: string;
  command: string;
  agentId: string;
  agentName: string;
  status: 'running' | 'success' | 'failure' | 'timeout';
  output: string;
  exitCode?: number;
  duration?: number;
  errorMessage?: string;
  type: CommandType;
}

export interface HistoryEntry {
  id: string;
  command: string;
  agentName: string;
  status: string;
  created_at: string;
  duration_ms: number;
  output: string;
  type: CommandType;
}

const TERMINAL_STATUSES: CommandStatus[] = ['success', 'failure', 'timeout', 'expired', 'cancelled'];
const POLL_INTERVAL_MS = 2000;

function mapApiStatus(status: CommandStatus): ActiveCommand['status'] {
  if (status === 'success') return 'success';
  if (status === 'timeout') return 'timeout';
  if (status === 'failure' || status === 'expired' || status === 'cancelled') return 'failure';
  return 'running';
}

function computeDurationMs(row: CommandRow): number {
  if (row.started_at && row.completed_at) {
    return new Date(row.completed_at).getTime() - new Date(row.started_at).getTime();
  }
  return 0;
}

interface UseCommandsResult {
  activeCommands: ActiveCommand[];
  history: HistoryEntry[];
  historyLoading: boolean;
  submitting: boolean;
  submitError: string | null;
  submitCommand: (agentId: string, agentName: string, command: string, timeout: number, type?: CommandType) => Promise<void>;
  submitBulk: (agents: Array<{ id: string; name: string }>, command: string, timeout: number, type?: CommandType) => Promise<void>;
  loadHistory: (agentId: string, agentNames: Map<string, string>) => Promise<void>;
}

export function useCommands(): UseCommandsResult {
  const api = useApiClient();
  const [activeCommands, setActiveCommands] = useState<ActiveCommand[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const pollTimers = useRef<Map<string, ReturnType<typeof setInterval>>>(new Map());

  // Cleanup poll timers on unmount
  useEffect(() => {
    return () => {
      for (const timer of pollTimers.current.values()) {
        clearInterval(timer);
      }
    };
  }, []);

  const pollCommand = useCallback(
    (commandId: string) => {
      let retries = 0;
      const timer = setInterval(async () => {
        try {
          const res = await api.get<{ data: CommandRow }>(`/commands/${commandId}`);
          const row = res.data;
          const uiStatus = mapApiStatus(row.status);

          setActiveCommands((prev) =>
            prev.map((cmd) =>
              cmd.id === commandId
                ? {
                    ...cmd,
                    status: uiStatus,
                    output: row.output ?? '',
                    exitCode: row.exit_code ?? undefined,
                    duration: computeDurationMs(row) || undefined,
                    errorMessage: row.error_message ?? undefined,
                  }
                : cmd,
            ),
          );

          if (TERMINAL_STATUSES.includes(row.status)) {
            clearInterval(timer);
            pollTimers.current.delete(commandId);
          }
        } catch {
          retries++;
          if (retries >= 30) {
            clearInterval(timer);
            pollTimers.current.delete(commandId);
            setActiveCommands((prev) =>
              prev.map((cmd) =>
                cmd.id === commandId
                  ? { ...cmd, status: 'failure', errorMessage: 'Error de conexión: timeout de polling' }
                  : cmd,
              ),
            );
          }
        }
      }, POLL_INTERVAL_MS);

      pollTimers.current.set(commandId, timer);
    },
    [api],
  );

  const submitCommand = useCallback(
    async (agentId: string, agentName: string, command: string, timeout: number, type: CommandType = 'command') => {
      setSubmitting(true);
      try {
        setSubmitError(null);
        const res = await api.post<{ data: { command_id: string; status: string } }>(
          `/agents/${agentId}/commands`,
          { command, timeout_seconds: timeout, type },
        );

        const newCmd: ActiveCommand = {
          id: res.data.command_id,
          command,
          agentId,
          agentName,
          status: 'running',
          output: '',
          type,
        };

        setActiveCommands((prev) => [newCmd, ...prev]);
        pollCommand(res.data.command_id);
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : 'Error al enviar el comando';
        setSubmitError(msg);
      } finally {
        setSubmitting(false);
      }
    },
    [api, pollCommand],
  );

  const submitBulk = useCallback(
    async (agents: Array<{ id: string; name: string }>, command: string, timeout: number, type: CommandType = 'command') => {
      setSubmitting(true);
      try {
        setSubmitError(null);
        const res = await api.post<{
          data: Array<{ agent_id: string; command_id?: string; status?: string; error?: string }>;
        }>('/commands/bulk', {
          agent_ids: agents.map((a) => a.id),
          command,
          timeout_seconds: timeout,
          type,
        });

        for (const result of res.data) {
          if (result.command_id) {
            const agent = agents.find((a) => a.id === result.agent_id);
            const newCmd: ActiveCommand = {
              id: result.command_id,
              command,
              agentId: result.agent_id,
              agentName: agent?.name ?? 'Unknown',
              status: 'running',
              output: '',
              type,
            };
            setActiveCommands((prev) => [newCmd, ...prev]);
            pollCommand(result.command_id);
          }
        }
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : 'Error al enviar el comando';
        setSubmitError(msg);
      } finally {
        setSubmitting(false);
      }
    },
    [api, pollCommand],
  );

  const loadHistory = useCallback(
    async (agentId: string, agentNames: Map<string, string>) => {
      setHistoryLoading(true);
      try {
        const res = await api.get<{ data: CommandRow[]; meta: { total: number } }>(
          `/agents/${agentId}/commands?limit=50`,
        );

        setHistory(
          res.data.map((row) => ({
            id: row.id,
            command: row.command,
            agentName: agentNames.get(row.agent_id) ?? 'Unknown',
            status: row.status,
            created_at: row.created_at,
            duration_ms: computeDurationMs(row),
            output: row.output ?? '',
            type: row.type ?? 'command',
          })),
        );
      } catch {
        setHistory([]);
      } finally {
        setHistoryLoading(false);
      }
    },
    [api],
  );

  return {
    activeCommands,
    history,
    historyLoading,
    submitting,
    submitError,
    submitCommand,
    submitBulk,
    loadHistory,
  };
}
