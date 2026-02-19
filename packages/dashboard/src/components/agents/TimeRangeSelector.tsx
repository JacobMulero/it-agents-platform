export type TimeRange = '1h' | '6h' | '24h' | '3d' | '7d';

const RANGES: TimeRange[] = ['1h', '6h', '24h', '3d', '7d'];

interface TimeRangeSelectorProps {
  value: TimeRange;
  onChange: (range: TimeRange) => void;
}

export function TimeRangeSelector({ value, onChange }: TimeRangeSelectorProps) {
  return (
    <div style={{ display: 'flex', gap: 4 }} role="group" aria-label="Time range selector">
      {RANGES.map((range) => (
        <button
          key={range}
          onClick={() => onChange(range)}
          aria-pressed={value === range}
          style={{
            padding: '4px 12px',
            border: '1px solid #d1d5db',
            borderRadius: 4,
            background: value === range ? '#3b82f6' : '#fff',
            color: value === range ? '#fff' : '#374151',
            cursor: 'pointer',
          }}
        >
          {range}
        </button>
      ))}
    </div>
  );
}
