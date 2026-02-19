import { useState } from 'react';

interface AlertThresholds {
  cpu_threshold: number;
  memory_threshold: number;
  disk_threshold: number;
}

interface AlertSettingsSectionProps {
  thresholds: AlertThresholds;
  onSave: (thresholds: AlertThresholds) => void;
}

export function AlertSettingsSection({ thresholds, onSave }: AlertSettingsSectionProps) {
  const [values, setValues] = useState<AlertThresholds>(thresholds);

  const update = (field: keyof AlertThresholds, val: string) => {
    setValues({ ...values, [field]: parseInt(val) || 0 });
  };

  return (
    <div>
      <h2 className="text-xl font-bold text-slate-100 mb-4">Alert Thresholds</h2>
      <div className="space-y-3">
        <label className="block">
          <span className="text-slate-300 text-sm">CPU (%)</span>
          <input
            type="number"
            aria-label="CPU"
            min={0}
            max={100}
            value={values.cpu_threshold}
            onChange={(e) => update('cpu_threshold', e.target.value)}
            className="block w-32 mt-1"
          />
        </label>
        <label className="block">
          <span className="text-slate-300 text-sm">Memory (%)</span>
          <input
            type="number"
            aria-label="Memory"
            min={0}
            max={100}
            value={values.memory_threshold}
            onChange={(e) => update('memory_threshold', e.target.value)}
            className="block w-32 mt-1"
          />
        </label>
        <label className="block">
          <span className="text-slate-300 text-sm">Disk (%)</span>
          <input
            type="number"
            aria-label="Disk"
            min={0}
            max={100}
            value={values.disk_threshold}
            onChange={(e) => update('disk_threshold', e.target.value)}
            className="block w-32 mt-1"
          />
        </label>
      </div>
      <button
        onClick={() => onSave(values)}
        className="mt-4 bg-blue-600 hover:bg-blue-700 text-white rounded-md px-4 py-2 text-sm font-medium transition-colors"
      >
        Save Changes
      </button>
    </div>
  );
}
