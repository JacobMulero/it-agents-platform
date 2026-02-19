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
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
        {selectedAgents.map((a) => (
          <span key={a.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 8px', background: '#e5e7eb', borderRadius: 12 }}>
            {a.name}
            <button aria-label={`Remove ${a.name}`} onClick={() => onChange(selected.filter((id) => id !== a.id))} style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 0 }}>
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
        style={{ width: '100%', padding: 8, border: '1px solid #d1d5db', borderRadius: 4 }}
      />
      {search && filtered.length > 0 && (
        <ul style={{ listStyle: 'none', padding: 0, margin: '4px 0 0', border: '1px solid #e5e7eb', borderRadius: 4 }}>
          {filtered.map((a) => (
            <li key={a.id} onClick={() => { onChange([...selected, a.id]); setSearch(''); }}
              style={{ padding: '8px 12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8 }}>
              <AgentStatusBadge status={a.status} />
              {a.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
