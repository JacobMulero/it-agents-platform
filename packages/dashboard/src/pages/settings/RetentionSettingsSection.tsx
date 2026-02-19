import { useState } from 'react';

interface RetentionSettingsSectionProps {
  days: number;
  onSave: (days: number) => void;
}

export function RetentionSettingsSection({ days, onSave }: RetentionSettingsSectionProps) {
  const [value, setValue] = useState(days);

  return (
    <div>
      <h2 className="text-xl font-bold text-slate-100 mb-4">Data Retention</h2>
      <label className="block">
        <span className="text-slate-300 text-sm">Retention (days)</span>
        <input
          type="number"
          aria-label="Retention"
          min={1}
          max={365}
          value={value}
          onChange={(e) => setValue(parseInt(e.target.value) || 0)}
          className="block w-32 mt-1"
        />
      </label>
      <p className="text-slate-400 text-sm mt-2">Metrics older than {value} days will be deleted automatically.</p>
      <button
        onClick={() => onSave(value)}
        className="mt-4 bg-blue-600 hover:bg-blue-700 text-white rounded-md px-4 py-2 text-sm font-medium transition-colors"
      >
        Save Changes
      </button>
    </div>
  );
}
