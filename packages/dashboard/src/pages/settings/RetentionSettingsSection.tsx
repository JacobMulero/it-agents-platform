import { useState } from 'react';

interface RetentionSettingsSectionProps {
  days: number;
  onSave: (days: number) => void;
}

export function RetentionSettingsSection({ days, onSave }: RetentionSettingsSectionProps) {
  const [value, setValue] = useState(days);

  return (
    <div>
      <h2>Data Retention</h2>
      <label>
        Retention (days)
        <input
          type="number"
          aria-label="Retention"
          min={1}
          max={365}
          value={value}
          onChange={(e) => setValue(parseInt(e.target.value) || 0)}
        />
      </label>
      <p>Metrics older than {value} days will be deleted automatically.</p>
      <button onClick={() => onSave(value)}>Save Changes</button>
    </div>
  );
}
