import { useState } from 'react';

interface ApprovalPolicy {
  mode: 'always-ask' | 'allowlist' | 'critical-only' | 'autonomous';
  allowlist: string[];
}

interface ApprovalSettingsSectionProps {
  policy: ApprovalPolicy;
  onSave: (policy: ApprovalPolicy) => void;
}

const POLICIES = [
  { value: 'always-ask', label: 'Always Ask', description: 'Require approval for every action' },
  { value: 'allowlist', label: 'Allowlist', description: 'Only approved actions run without approval' },
  { value: 'critical-only', label: 'Critical Only', description: 'Only critical actions require approval' },
  { value: 'autonomous', label: 'Autonomous', description: 'Agent runs all actions without approval' },
] as const;

export function ApprovalSettingsSection({ policy, onSave }: ApprovalSettingsSectionProps) {
  const [mode, setMode] = useState<ApprovalPolicy['mode']>(policy.mode);
  const [allowlist, setAllowlist] = useState<string[]>(policy.allowlist);

  const handleSave = () => {
    onSave({ mode, allowlist });
  };

  return (
    <div>
      <h2 className="text-xl font-bold text-slate-100 mb-4">Approval Policy</h2>
      {POLICIES.map((p) => (
        <label key={p.value} className="flex items-start gap-3 p-3 rounded-lg hover:bg-slate-800/50 cursor-pointer transition-colors">
          <input
            type="radio"
            name="approval-policy"
            value={p.value}
            aria-label={p.value}
            checked={mode === p.value}
            onChange={() => setMode(p.value)}
            className="mt-0.5"
          />
          <div>
            <span className="text-slate-200 font-medium">{p.label}</span>
            <span className="text-slate-400 text-sm"> - {p.description}</span>
          </div>
        </label>
      ))}

      {mode === 'allowlist' && (
        <div data-testid="allowlist-editor" className="mt-4 bg-slate-800 border border-slate-700 rounded-lg p-4">
          <h3>Allowed Actions</h3>
          {allowlist.map((action, idx) => (
            <div key={idx}>
              <span>{action}</span>
              <button onClick={() => setAllowlist(allowlist.filter((_, i) => i !== idx))}>Remove</button>
            </div>
          ))}
        </div>
      )}

      <button
        onClick={handleSave}
        className="mt-4 bg-blue-600 hover:bg-blue-700 text-white rounded-md px-4 py-2 text-sm font-medium transition-colors"
      >
        Save Changes
      </button>
    </div>
  );
}
