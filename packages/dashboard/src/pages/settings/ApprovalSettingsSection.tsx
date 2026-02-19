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
      <h2>Approval Policy</h2>
      {POLICIES.map((p) => (
        <label key={p.value} style={{ display: 'block', marginBottom: 8 }}>
          <input
            type="radio"
            name="approval-policy"
            value={p.value}
            aria-label={p.value}
            checked={mode === p.value}
            onChange={() => setMode(p.value)}
          />
          <strong>{p.label}</strong> - {p.description}
        </label>
      ))}

      {mode === 'allowlist' && (
        <div data-testid="allowlist-editor">
          <h3>Allowed Actions</h3>
          {allowlist.map((action, idx) => (
            <div key={idx}>
              <span>{action}</span>
              <button onClick={() => setAllowlist(allowlist.filter((_, i) => i !== idx))}>Remove</button>
            </div>
          ))}
        </div>
      )}

      <button onClick={handleSave}>Save Changes</button>
    </div>
  );
}
