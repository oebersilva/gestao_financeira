import { useNavigate } from 'react-router-dom';
import { Database, ArrowLeft, CheckCircle2, Clock } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';

interface PhasePlaceholderPageProps {
  title: string;
  phase: string;
  description: string;
  preparedTables: string[];
  plannedFeatures: string[];
}

export function PhasePlaceholderPage({
  title,
  phase,
  description,
  preparedTables,
  plannedFeatures,
}: PhasePlaceholderPageProps) {
  const navigate = useNavigate();

  return (
    <div className="max-w-3xl space-y-5">
      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge variant="amber" dot>
            {phase} — Em planejamento
          </Badge>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-1.5 text-[12px] font-medium text-app-text-muted hover:text-app-text"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar ao Dashboard
          </button>
        </div>

        <div>
          <h2 className="text-[20px] font-bold tracking-tight text-app-text">{title}</h2>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-app-text-muted">{description}</p>
        </div>

        <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4 space-y-2">
          <div className="flex items-center gap-2 text-[12.5px] font-semibold text-emerald-700 dark:text-emerald-300">
            <Database className="h-4 w-4" />
            Estrutura de banco e domínio já provisionada na Fase 1
          </div>
          <div className="flex flex-wrap gap-1.5">
            {preparedTables.map((tbl) => (
              <code
                key={tbl}
                className="rounded-md border border-emerald-500/20 bg-app-surface px-2 py-0.5 font-mono text-[11px] text-app-text"
              >
                {tbl}
              </code>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-app-text">
            <Clock className="h-4 w-4 text-app-text-subtle" />
            Escopo real previsto nesta fase (sem telas estáticas ou dados fictícios)
          </div>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {plannedFeatures.map((feat) => (
              <li
                key={feat}
                className="flex items-start gap-2 rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[12px] text-app-text-muted"
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5 text-app-text-subtle" />
                <span>{feat}</span>
              </li>
            ))}
          </ul>
        </div>
      </Card>
    </div>
  );
}
