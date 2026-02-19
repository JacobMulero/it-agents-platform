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
      <h2>Alert Thresholds</h2>
      <label>
        CPU (%)
        <input
          type="number"
          aria-label="CPU"
          min={0}
          max={100}
          value={values.cpu_threshold}
          onChange={(e) => update('cpu_threshold', e.target.value)}
        />
      </label>
      <label>
        Memory (%)
        <input
          type="number"
          aria-label="Memory"
          min={0}
          max={100}
          value={values.memory_threshold}
          onChange={(e) => update('memory_threshold', e.target.value)}
        />
      </label>
      <label>
        Disk (%)
        <input
          type="number"
          aria-label="Disk"
          min={0}
          max={100}
          value={values.disk_threshold}
          onChange={(e) => update('disk_threshold', e.target.value)}
        />
      </label>
      <button onClick={() => onSave(values)}>Save Changes</button>
    </div>
  );
}
