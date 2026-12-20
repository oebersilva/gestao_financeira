import { CheckCircle2, Info, AlertCircle, X } from 'lucide-react';
import { useAppStore } from '@/stores/useAppStore';
import { cn } from '@/utils/id';

export function ToastContainer() {
  const toasts = useAppStore((s) => s.toasts);
  const dismissToast = useAppStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-20 lg:bottom-5 right-4 z-[60] flex flex-col gap-2 max-w-sm w-[calc(100%-2rem)]">
      {toasts.map((t) => {
        const Icon =
          t.type === 'success' ? CheckCircle2 : t.type === 'error' ? AlertCircle : Info;
        return (
          <div
            key={t.id}
            className={cn(
              'flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-[12.5px] font-medium shadow-lg backdrop-blur-md transition-all',
              t.type === 'success' &&
                'border-emerald-500/30 bg-emerald-950/90 text-emerald-100',
              t.type === 'error' && 'border-rose-500/30 bg-rose-950/90 text-rose-100',
              t.type === 'info' && 'border-sky-500/30 bg-slate-900/95 text-slate-100',
            )}
          >
            <Icon className="h-4 w-4 shrink-0 mt-0.5" />
            <span className="flex-1 leading-snug">{t.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              aria-label="Fechar aviso"
              className="opacity-70 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
