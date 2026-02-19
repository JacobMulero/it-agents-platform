export type TimeRange = '1h' | '6h' | '24h' | '3d' | '7d';

const RANGES: TimeRange[] = ['1h', '6h', '24h', '3d', '7d'];

interface TimeRangeSelectorProps {
  value: TimeRange;
  onChange: (range: TimeRange) => void;
}

export function TimeRangeSelector({ value, onChange }: TimeRangeSelectorProps) {
  return (
    <div className="flex gap-1" role="group" aria-label="Time range selector">
      {RANGES.map((range) => (
        <button
          key={range}
          onClick={() => onChange(range)}
          aria-pressed={value === range}
          className={`px-3 py-1 text-sm rounded-md transition-colors ${
            value === range
              ? 'bg-blue-600 text-white'
              : 'bg-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-700'
          }`}
        >
          {range}
        </button>
      ))}
    </div>
  );
}
