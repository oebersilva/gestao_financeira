import type { ReactNode } from 'react';
import { cn } from '@/utils/id';

type BadgeVariant = 'neutral' | 'emerald' | 'rose' | 'amber' | 'sky' | 'violet' | 'cyan';

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  neutral:
    'bg-slate-500/10 text-slate-700 border-slate-500/20 dark:text-slate-300 dark:border-slate-500/25',
  emerald:
    'bg-emerald-500/10 text-emerald-700 border-emerald-500/25 dark:text-emerald-400 dark:border-emerald-500/25',
  rose: 'bg-rose-500/10 text-rose-700 border-rose-500/25 dark:text-rose-400 dark:border-rose-500/25',
  amber:
    'bg-amber-500/10 text-amber-800 border-amber-500/25 dark:text-amber-300 dark:border-amber-500/30',
  sky: 'bg-sky-500/10 text-sky-700 border-sky-500/25 dark:text-sky-400 dark:border-sky-500/25',
  violet:
    'bg-violet-500/10 text-violet-700 border-violet-500/25 dark:text-violet-300 dark:border-violet-500/25',
  cyan: 'bg-cyan-500/10 text-cyan-700 border-cyan-500/25 dark:text-cyan-300 dark:border-cyan-500/25',
};

const DOT_CLASSES: Record<BadgeVariant, string> = {
  neutral: 'bg-slate-400',
  emerald: 'bg-emerald-500',
  rose: 'bg-rose-500',
  amber: 'bg-amber-500',
  sky: 'bg-sky-500',
  violet: 'bg-violet-500',
  cyan: 'bg-cyan-500',
};

interface BadgeProps {
  children: ReactNode;
  variant?: BadgeVariant;
  dot?: boolean;
  className?: string;
}

export function Badge({ children, variant = 'neutral', dot = false, className }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap',
        VARIANT_CLASSES[variant],
        className,
      )}
    >
      {dot && <span className={cn('h-1.5 w-1.5 rounded-full', DOT_CLASSES[variant])} />}
      {children}
    </span>
  );
}
