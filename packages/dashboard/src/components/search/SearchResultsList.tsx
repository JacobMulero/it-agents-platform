import { Link } from 'react-router-dom';
import type {
  GlobalSearchResults,
  SearchType,
  SearchResultGroup,
  SearchAgentResult,
  SearchAlertResult,
  SearchCommandResult,
  SearchRunbookResult,
  SearchDiagnosticResult,
} from '@it-agents/shared';

const TYPE_LABELS: Record<SearchType, string> = {
  agents: 'Agents',
  alerts: 'Alertas',
  commands: 'Comandos',
  runbooks: 'Runbooks',
  diagnostics: 'Diagnosticos',
};

function getGroup(results: GlobalSearchResults, type: SearchType): SearchResultGroup<unknown> | undefined {
  switch (type) {
    case 'agents':
      return results.agents;
    case 'alerts':
      return results.alerts;
    case 'commands':
      return results.commands;
    case 'runbooks':
      return results.runbooks;
    case 'diagnostics':
      return results.diagnostics;
    default:
      return undefined;
  }
}

function renderHighlight(text: string | null, fallback: string) {
  if (text) {
    return (
      <span
        className="text-slate-100"
        // eslint-disable-next-line react/no-danger
        dangerouslySetInnerHTML={{ __html: text }}
      />
    );
  }
  return <span className="text-slate-100">{fallback}</span>;
}

function getItemLink(type: SearchType, item: unknown): string | null {
  switch (type) {
    case 'agents':
      return `/agents/${(item as SearchAgentResult).id}`;
    case 'alerts':
      return `/agents/${(item as SearchAlertResult).agent_id}`;
    case 'commands':
      return '/commands';
    case 'runbooks':
      return null;
    case 'diagnostics':
      return `/agents/${(item as SearchDiagnosticResult).agent_id}/diagnostics`;
    default:
      return null;
  }
}

function renderItem(type: SearchType, item: unknown) {
  switch (type) {
    case 'agents': {
      const agent = item as SearchAgentResult;
      const subtitle = [agent.hostname, agent.ip_address].filter(Boolean).join(' · ');
      return (
        <div className="flex flex-col">
          {renderHighlight(agent.highlight, agent.name)}
          {subtitle && <span className="text-xs text-slate-400">{subtitle}</span>}
        </div>
      );
    }
    case 'alerts': {
      const alert = item as SearchAlertResult;
      return (
        <div className="flex flex-col">
          {renderHighlight(alert.highlight, alert.message)}
          <span className="text-xs text-slate-400">
            {alert.severity} · {alert.status}
          </span>
        </div>
      );
    }
    case 'commands': {
      const command = item as SearchCommandResult;
      return (
        <div className="flex flex-col">
          {renderHighlight(command.highlight, command.command)}
          <span className="text-xs text-slate-400">{command.status}</span>
        </div>
      );
    }
    case 'runbooks': {
      const runbook = item as SearchRunbookResult;
      return (
        <div className="flex flex-col">
          {renderHighlight(runbook.highlight, runbook.name)}
          {runbook.description && <span className="text-xs text-slate-400">{runbook.description}</span>}
        </div>
      );
    }
    case 'diagnostics': {
      const diagnostic = item as SearchDiagnosticResult;
      return (
        <div className="flex flex-col">
          {renderHighlight(diagnostic.highlight, diagnostic.summary ?? 'Diagnostic')}
          <span className="text-xs text-slate-400">{diagnostic.status}</span>
        </div>
      );
    }
    default:
      return null;
  }
}

interface SearchResultsListProps {
  results: GlobalSearchResults;
  query: string;
  types: SearchType[];
  compact?: boolean;
  showViewAll?: boolean;
  onSelect?: () => void;
}

export function SearchResultsList({
  results,
  query,
  types,
  compact,
  showViewAll,
  onSelect,
}: SearchResultsListProps) {
  return (
    <div className={compact ? 'space-y-4' : 'space-y-6'}>
      {types.map((type) => {
        const group = getGroup(results, type);
        if (!group) return null;
        const total = group.total ?? 0;
        const items = group.items ?? [];
        const label = TYPE_LABELS[type];
        const showEmpty = !query && items.length === 0;

        if (!showEmpty && items.length === 0) return null;

        return (
          <div key={type} className="space-y-2">
            <div className="flex items-center justify-between text-xs uppercase tracking-wide text-slate-400">
              <span>{label} ({total})</span>
              {showViewAll && query && total > items.length && (
                <Link
                  to={`/search?type=${type}&q=${encodeURIComponent(query)}`}
                  className="text-[11px] text-slate-400 hover:text-slate-100"
                  onClick={onSelect}
                >
                  Ver todos
                </Link>
              )}
            </div>
            {items.length === 0 ? (
              <p className="text-sm text-slate-500">Sin resultados recientes.</p>
            ) : (
              <div className={compact ? 'space-y-2' : 'space-y-3'}>
                {items.map((item, index) => {
                  const link = getItemLink(type, item);
                  const key = (item as { id?: string }).id ?? `${type}-${index}`;
                  const content = (
                    <div className="rounded-md border border-slate-800 bg-slate-900/60 px-3 py-2 hover:border-slate-700">
                      {renderItem(type, item)}
                    </div>
                  );
                  if (!link) return <div key={key}>{content}</div>;
                  return (
                    <Link key={key} to={link} onClick={onSelect}>
                      {content}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
