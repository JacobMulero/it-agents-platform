import { useState, useRef, useEffect } from 'react';
import type { AgentInfo } from '@it-agents/shared';
import { AgentStatusBadge } from './AgentStatusBadge.js';

interface AgentInfoCardProps {
  agent: AgentInfo;
  onNameChange: (name: string) => Promise<void>;
}

export function AgentInfoCard({ agent, onNameChange }: AgentInfoCardProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(agent.name);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isEditing) inputRef.current?.focus();
  }, [isEditing]);

  function startEditing() {
    setEditValue(agent.name);
    setIsEditing(true);
  }

  function cancelEditing() {
    setIsEditing(false);
    setEditValue(agent.name);
  }

  function submitName() {
    const trimmed = editValue.trim();
    if (!trimmed) return;
    if (trimmed === agent.name) {
      setIsEditing(false);
      return;
    }
    setIsEditing(false);
    onNameChange(trimmed);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter') submitName();
    if (e.key === 'Escape') cancelEditing();
  }

  return (
    <div className="bg-slate-800 border border-slate-700 rounded-lg p-4">
      <div className="flex justify-between items-center mb-3">
        {isEditing ? (
          <input
            ref={inputRef}
            type="text"
            value={editValue}
            onChange={(e) => setEditValue(e.target.value)}
            onKeyDown={handleKeyDown}
            onBlur={submitName}
            className="text-xl font-bold text-slate-100 bg-slate-700 border border-slate-500 rounded px-2 py-0.5 outline-none focus:border-blue-500"
            maxLength={255}
          />
        ) : (
          <h2
            className="text-xl font-bold text-slate-100 cursor-pointer hover:text-blue-400 transition-colors"
            onClick={startEditing}
            title="Click to rename"
          >
            {agent.name}
          </h2>
        )}
        <AgentStatusBadge status={agent.status} />
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-slate-400">Hostname</dt><dd className="text-slate-200">{agent.hostname}</dd>
        <dt className="text-slate-400">OS</dt><dd className="text-slate-200">{agent.os}</dd>
        <dt className="text-slate-400">Version</dt><dd className="text-slate-200">{agent.version}</dd>
        <dt className="text-slate-400">Registered</dt><dd className="text-slate-200">{new Date(agent.registered_at).toLocaleDateString()}</dd>
      </dl>
    </div>
  );
}
