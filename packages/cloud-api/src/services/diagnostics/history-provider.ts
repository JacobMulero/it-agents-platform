const MAX_HISTORY_ITEMS = 3;
const MAX_HISTORY_CHARS = 8000; // ~2000 tokens

export interface DiagnosticHistoryEntry {
  id: string;
  root_cause_summary: string | null;
  action_taken: string | null;
  feedback: boolean | null;
}

export interface HistoryProviderDeps {
  findRelevantDiagnostics: (tenantId: string, agentId: string, excludeId: string) => Promise<DiagnosticHistoryEntry[]>;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void };
}

export class HistoryProvider {
  constructor(private readonly deps: HistoryProviderDeps) {}

  async getRelevantHistory(
    tenantId: string,
    agentId: string,
    currentDiagnosticId: string,
  ): Promise<DiagnosticHistoryEntry[]> {
    const candidates = await this.deps.findRelevantDiagnostics(tenantId, agentId, currentDiagnosticId);

    if (candidates.length === 0) return [];

    const selected: DiagnosticHistoryEntry[] = [];
    let totalChars = 0;

    for (const entry of candidates) {
      if (selected.length >= MAX_HISTORY_ITEMS) break;

      const entryChars = (entry.root_cause_summary?.length ?? 0) + (entry.action_taken?.length ?? 0);
      if (totalChars + entryChars > MAX_HISTORY_CHARS) continue;

      selected.push(entry);
      totalChars += entryChars;
    }

    return selected;
  }
}
