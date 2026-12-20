import type { LucideIcon } from 'lucide-react';
import { cn } from '@/utils/id';

type KpiTone = 'neutral' | 'positive' | 'negative' | 'warning' | 'info' | 'accent';

const ICON_TONE: Record<KpiTone, string> = {
  neutral: 'bg-slate-500/12 text-slate-600 dark:text-slate-300',
  positive: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400',
  negative: 'bg-rose-500/12 text-rose-600 dark:text-rose-400',
  warning: 'bg-amber-500/12 text-amber-600 dark:text-amber-400',
  info: 'bg-sky-500/12 text-sky-600 dark:text-sky-400',
  accent: 'bg-cyan-500/12 text-cyan-600 dark:text-cyan-400',
};

const VALUE_TONE: Record<KpiTone, string> = {
  neutral: 'text-app-text',
  positive: 'text-emerald-600 dark:text-emerald-400',
  negative: 'text-rose-600 dark:text-rose-400',
  warning: 'text-amber-600 dark:text-amber-400',
  info: 'text-app-text',
  accent: 'text-cyan-600 dark:text-cyan-300',
};

interface KpiCardProps {
  label: string;
  value: string;
  subtitle?: string;
  icon: LucideIcon;
  tone?: KpiTone;
  progressPct?: number;
  className?: string;
}

export function KpiCard({
  label,
  value,
  subtitle,
  icon: Icon,
  tone = 'neutral',
  progressPct,
  className,
}: KpiCardProps) {
  const clampedPct = progressPct !== undefined ? Math.min(100, Math.max(0, progressPct)) : undefined;

  return (
    <div
      className={cn(
        'group rounded-2xl border border-app-border bg-app-surface p-4 transition-colors hover:border-app-border-strong',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[12px] font-medium text-app-text-muted leading-tight">{label}</span>
        <div
          className={cn(
            'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-transform group-hover:scale-105',
            ICON_TONE[tone],
          )}
        >
          <Icon className="h-4 w-4" />
        </div>
      </div>

      <div
        className={cn(
          'mt-2.5 text-[20px] sm:text-[22px] font-bold tracking-tight tabular-nums leading-none',
          VALUE_TONE[tone],
        )}
      >
        {value}
      </div>

      {clampedPct !== undefined && (
        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-app-surface-hover">
          <div
            className="h-full rounded-full bg-emerald-500 transition-all duration-500"
            style={{ width: `${clampedPct}%` }}
          />
        </div>
      )}

      {subtitle && (
        <p className="mt-2 text-[11px] text-app-text-subtle leading-snug line-clamp-2 tabular-nums">
          {subtitle}
        </p>
      )}
    </div>
  );
}
