import { Calendar } from 'lucide-react';
import type { DateRange, PeriodPreset } from '@/domain/types';
import { cn } from '@/utils/id';

const PRESETS: Array<{ value: PeriodPreset; label: string }> = [
  { value: 'month', label: 'Mês' },
  { value: 'quarter', label: 'Trimestre' },
  { value: 'semester', label: 'Semestre' },
  { value: 'year', label: 'Ano' },
  { value: 'custom', label: 'Personalizado' },
];

interface PeriodFilterBarProps {
  preset: PeriodPreset;
  customRange: DateRange;
  onPresetChange: (preset: PeriodPreset) => void;
  onCustomRangeChange: (range: DateRange) => void;
}

export function PeriodFilterBar({
  preset,
  customRange,
  onPresetChange,
  onCustomRangeChange,
}: PeriodFilterBarProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex flex-wrap items-center rounded-xl border border-app-border bg-app-surface p-1 gap-0.5">
        {PRESETS.map((p) => {
          const active = preset === p.value;
          return (
            <button
              key={p.value}
              type="button"
              onClick={() => onPresetChange(p.value)}
              className={cn(
                'rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors',
                active
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'text-app-text-muted hover:bg-app-surface-hover hover:text-app-text',
              )}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      {preset === 'custom' && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-app-border bg-app-surface px-3 py-1.5">
          <Calendar className="h-3.5 w-3.5 text-app-text-subtle" />
          <input
            type="date"
            value={customRange.startDate}
            onChange={(e) =>
              onCustomRangeChange({ ...customRange, startDate: e.target.value })
            }
            className="bg-transparent text-[12px] tabular-nums focus:outline-none"
          />
          <span className="text-[11px] text-app-text-subtle">até</span>
          <input
            type="date"
            value={customRange.endDate}
            onChange={(e) =>
              onCustomRangeChange({ ...customRange, endDate: e.target.value })
            }
            className="bg-transparent text-[12px] tabular-nums focus:outline-none"
          />
        </div>
      )}
    </div>
  );
}
