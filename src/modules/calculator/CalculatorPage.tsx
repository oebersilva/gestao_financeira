import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Calculator, TrendingUp } from 'lucide-react';
import { cn } from '@/utils/id';
import { Hp12cView } from './Hp12cView';
import { InvestmentSimulatorView } from './InvestmentSimulatorView';

type CalcTab = 'simulator' | 'hp12c';

export function CalculatorPage() {
  const [searchParams] = useSearchParams();
  const initialTool = searchParams.get('tool') === 'hp12c' ? 'hp12c' : 'simulator';
  const [activeTab, setActiveTab] = useState<CalcTab>(initialTool);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-app-border bg-app-surface p-1 gap-0.5">
          <button
            type="button"
            onClick={() => setActiveTab('simulator')}
            className={cn(
              'inline-flex items-center gap-2 rounded-lg px-4 py-2 text-[12.5px] font-semibold transition-colors',
              activeTab === 'simulator'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : 'text-app-text-muted hover:bg-app-surface-hover',
            )}
          >
            <TrendingUp className="h-4 w-4" />
            Simulador de Investimentos
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('hp12c')}
            className={cn(
              'inline-flex items-center gap-2 rounded-lg px-4 py-2 text-[12.5px] font-semibold transition-colors',
              activeTab === 'hp12c'
                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                : 'text-app-text-muted hover:bg-app-surface-hover',
            )}
          >
            <Calculator className="h-4 w-4" />
            HP12C Virtual
          </button>
        </div>
      </div>

      {activeTab === 'simulator' ? (
        <InvestmentSimulatorView onSendToHp12c={() => setActiveTab('hp12c')} />
      ) : (
        <Hp12cView />
      )}
    </div>
  );
}
