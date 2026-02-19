import { useState } from 'react';
import type { AgentInfo } from '@it-agents/shared';
import { AgentStatusBadge } from '../agents/AgentStatusBadge.js';

interface AgentSelectorProps {
  agents: AgentInfo[];
  selected: string[];
  onChange: (ids: string[]) => void;
}

export function AgentSelector({ agents, selected, onChange }: AgentSelectorProps) {
  const [search, setSearch] = useState('');

  const filtered = agents.filter(
    (a) => !selected.includes(a.id) && a.name.toLowerCase().includes(search.toLowerCase()),
  );
  const selectedAgents = agents.filter((a) => selected.includes(a.id));

  return (
    <div>
      <div className="flex flex-wrap gap-1 mb-2">
        {selectedAgents.map((a) => (
          <span key={a.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-700 text-slate-200 rounded-full text-sm">
            {a.name}
            <button aria-label={`Remove ${a.name}`} onClick={() => onChange(selected.filter((id) => id !== a.id))} className="text-slate-400 hover:text-slate-200">
              &times;
            </button>
          </span>
        ))}
      </div>
      <input
        type="text"
        placeholder="Search agents..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="w-full"
      />
      {search && filtered.length > 0 && (
        <ul className="list-none p-0 border border-slate-700 rounded-md mt-1 overflow-hidden">
          {filtered.map((a) => (
            <li key={a.id} onClick={() => { onChange([...selected, a.id]); setSearch(''); }}
              className="px-3 py-2 flex items-center gap-2 cursor-pointer hover:bg-slate-800 text-slate-300">
              <AgentStatusBadge status={a.status} />
              {a.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
