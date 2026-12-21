import { useMemo, useRef, useState } from 'react';
import {
  Calculator,
  ChevronDown,
  ChevronUp,
  Save,
  Trash2,
  ArrowRight,
  Info,
  Compass,
  Wallet,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  buildWithdrawalComparisonTable,
  computeMonthlyWithdrawalAnalysis,
  computeTargetCapitalForMonthlyIncome,
  DEFAULT_WITHDRAWAL_RATES_PCT,
  formatBRL,
  formatCompactBRL,
  formatPercent,
  runInvestmentSimulation,
  type ContributionFrequency,
  type IncomeTaxMode,
  type RateUnit,
  type SimulatorMode,
  type TermUnit,
} from '@/engine';
import { useAppStore } from '@/stores/useAppStore';
import { cn, createId } from '@/utils/id';
import { Card, CardHeader } from '@/components/ui/Card';
import { KpiCard } from '@/components/ui/KpiCard';
import { Badge } from '@/components/ui/Badge';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { HelpTip } from '@/components/ui/HelpTip';

const SCENARIO_COLORS = ['#10B981', '#38BDF8', '#A855F7', '#F59E0B', '#F43F5E'];

const MODE_OPTIONS: Array<{ id: SimulatorMode; title: string; subtitle: string }> = [
  { id: 'future_value', title: 'Quanto terei?', subtitle: 'Valor final do período' },
  { id: 'required_contribution', title: 'Quanto investir?', subtitle: 'Aporte p/ atingir a meta' },
  { id: 'required_term', title: 'Quanto tempo?', subtitle: 'Prazo p/ atingir a meta' },
  { id: 'required_rate', title: 'Qual taxa?', subtitle: 'Rentabilidade necessária' },
];

interface InvestmentSimulatorViewProps {
  onSendToHp12c?: () => void;
}

export function InvestmentSimulatorView({ onSendToHp12c }: InvestmentSimulatorViewProps) {
  const data = useAppStore((s) => s.data);
  const theme = useAppStore((s) => s.theme);
  const saveSimulationScenario = useAppStore((s) => s.saveSimulationScenario);
  const deleteSimulationScenario = useAppStore((s) => s.deleteSimulationScenario);
  const sendToHp12c = useAppStore((s) => s.sendToHp12c);
  const pushToast = useAppStore((s) => s.pushToast);

  const [mode, setMode] = useState<SimulatorMode>('future_value');
  const [hasInitialCapital, setHasInitialCapital] = useState(false);
  const [initialCapital, setInitialCapital] = useState(0);
  const [contributionAmount, setContributionAmount] = useState(300);
  const [frequency, setFrequency] = useState<ContributionFrequency>('monthly');
  const [timing, setTiming] = useState<'begin' | 'end'>('end');
  const [ratePct, setRatePct] = useState(10.5);
  const [rateUnit, setRateUnit] = useState<RateUnit>('annual');
  const [termValue, setTermValue] = useState(5);
  const [termUnit, setTermUnit] = useState<TermUnit>('years');
  const [targetMode, setTargetMode] = useState<'capital' | 'passive_income'>('capital');
  const [targetFV, setTargetFV] = useState(500000);
  const [desiredMonthlyIncome, setDesiredMonthlyIncome] = useState(5000);
  const [targetWithdrawalPct, setTargetWithdrawalPct] = useState(0.8);
  const termInputRef = useRef<HTMLInputElement>(null);

  // Fase de resgates (pós-acumulação)
  const [withdrawalBaseMode, setWithdrawalBaseMode] = useState<'net_fv' | 'real_fv' | 'custom'>('net_fv');
  const [customWithdrawalCapital, setCustomWithdrawalCapital] = useState(500000);
  const [withdrawalInputMode, setWithdrawalInputMode] = useState<'percent' | 'fixed'>('percent');
  const [selectedWithdrawalPct, setSelectedWithdrawalPct] = useState(0.5);
  const [customFixedWithdrawal, setCustomFixedWithdrawal] = useState(3000);
  const [adjustWithdrawalInflation, setAdjustWithdrawalInflation] = useState(true);

  const effectiveTargetFV = useMemo(
    () =>
      targetMode === 'passive_income'
        ? computeTargetCapitalForMonthlyIncome(desiredMonthlyIncome, targetWithdrawalPct)
        : targetFV,
    [targetMode, desiredMonthlyIncome, targetWithdrawalPct, targetFV],
  );

  // Advanced
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [inflationPct, setInflationPct] = useState(
    Number((data.settings.expectedAnnualInflation * 100).toFixed(2)),
  );
  const [taxMode, setTaxMode] = useState<IncomeTaxMode>('regressive_br');
  const [customTaxPct, setCustomTaxPct] = useState(15);
  const [adminFeePct, setAdminFeePct] = useState(0);
  const [scenarioName, setScenarioName] = useState('');
  const [showTable, setShowTable] = useState(false);

  const savedScenarios = useMemo(
    () =>
      data.simulationScenarios
        .filter((s) => s.tool === 'investment_simulator')
        .slice(0, 5),
    [data.simulationScenarios],
  );

  const result = useMemo(() => {
    try {
      return runInvestmentSimulation({
        mode,
        initialCapital,
        contributionAmount,
        contributionFrequency: frequency,
        contributionTiming: timing,
        rateValue: ratePct / 100,
        rateUnit,
        termValue,
        termUnit,
        targetFutureValue: effectiveTargetFV,
        annualInflation: inflationPct / 100,
        incomeTaxMode: taxMode,
        customTaxRate: customTaxPct / 100,
        annualAdminFee: adminFeePct / 100,
      });
    } catch {
      return null;
    }
  }, [
    mode,
    initialCapital,
    contributionAmount,
    frequency,
    timing,
    ratePct,
    rateUnit,
    termValue,
    termUnit,
    effectiveTargetFV,
    inflationPct,
    taxMode,
    customTaxPct,
    adminFeePct,
  ]);

  const withdrawalBaseCapital = useMemo(() => {
    if (withdrawalBaseMode === 'custom') return customWithdrawalCapital;
    if (!result) return customWithdrawalCapital;
    if (withdrawalBaseMode === 'real_fv') return result.realNetFutureValue;
    return mode === 'future_value' ? result.netFutureValue : Math.max(result.netFutureValue, effectiveTargetFV);
  }, [withdrawalBaseMode, customWithdrawalCapital, result, mode, effectiveTargetFV]);

  const annualReturnForWithdrawal = result
    ? result.effectiveAnnualRatePct / 100
    : rateUnit === 'annual'
      ? ratePct / 100
      : Math.pow(1 + ratePct / 100, 12) - 1;

  const withdrawalComparison = useMemo(
    () =>
      buildWithdrawalComparisonTable(
        withdrawalBaseCapital,
        annualReturnForWithdrawal,
        inflationPct / 100,
        DEFAULT_WITHDRAWAL_RATES_PCT,
      ),
    [withdrawalBaseCapital, annualReturnForWithdrawal, inflationPct],
  );

  const selectedWithdrawalAnalysis = useMemo(
    () =>
      computeMonthlyWithdrawalAnalysis({
        capital: withdrawalBaseCapital,
        monthlyWithdrawalPct: withdrawalInputMode === 'percent' ? selectedWithdrawalPct : undefined,
        fixedMonthlyWithdrawal: withdrawalInputMode === 'fixed' ? customFixedWithdrawal : undefined,
        annualReturnRate: annualReturnForWithdrawal,
        annualInflation: inflationPct / 100,
        adjustForInflation: adjustWithdrawalInflation,
      }),
    [
      withdrawalBaseCapital,
      withdrawalInputMode,
      selectedWithdrawalPct,
      customFixedWithdrawal,
      annualReturnForWithdrawal,
      inflationPct,
      adjustWithdrawalInflation,
    ],
  );

  const handleSaveScenario = async () => {
    if (!result) return;
    if (savedScenarios.length >= 5) {
      pushToast('info', 'Limite de 5 cenários atingido. Remova um para salvar outro.');
      return;
    }
    const name =
      scenarioName.trim() || `Cenário ${savedScenarios.length + 1} (${formatPercent(ratePct, 1)})`;
    const now = new Date().toISOString();
    await saveSimulationScenario({
      id: createId('scen'),
      tool: 'investment_simulator',
      name,
      parameters: {
        mode,
        initialCapital,
        contributionAmount,
        frequency,
        ratePct,
        rateUnit,
        termValue,
        termUnit,
        targetFV,
        inflationPct,
        taxMode,
      },
      results: {
        netFutureValue: result.netFutureValue,
        grossFutureValue: result.grossFutureValue,
        realNetFutureValue: result.realNetFutureValue,
        totalInvested: result.totalInvested,
        grossYield: result.grossYield,
        months: result.months,
        effectiveAnnualRatePct: result.effectiveAnnualRatePct,
        series: result.schedule
          .filter((r, i, arr) => i === arr.length - 1 || r.month % Math.max(1, Math.floor(arr.length / 24)) === 0)
          .map((r) => ({ month: r.month, balance: r.netBalance })),
      },
      isBaseline: savedScenarios.length === 0,
      createdAt: now,
      updatedAt: now,
    });
    setScenarioName('');
  };

  const handleTransferToHp12c = () => {
    if (!result) return;
    sendToHp12c(result.hp12cTransferParams);
    onSendToHp12c?.();
  };

  // Overlay chart data for comparing up to 5 saved scenarios
  const comparisonData = useMemo(() => {
    if (savedScenarios.length < 2) return [];
    const monthSet = new Set<number>();
    savedScenarios.forEach((s) => {
      const pts = (s.results.series as Array<{ month: number; balance: number }>) ?? [];
      pts.forEach((p) => monthSet.add(p.month));
    });
    const months = [...monthSet].sort((a, b) => a - b);
    return months.map((m) => {
      const row: Record<string, number> = { month: m };
      savedScenarios.forEach((s, idx) => {
        const pts = (s.results.series as Array<{ month: number; balance: number }>) ?? [];
        const match = pts.find((p) => p.month === m) ?? [...pts].reverse().find((p) => p.month <= m);
        row[`s${idx}`] = match?.balance ?? 0;
      });
      return row;
    });
  }, [savedScenarios]);

  const axisColor = theme === 'dark' ? '#94a3b8' : '#475569';
  const gridColor = theme === 'dark' ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.08)';

  return (
    <div className="space-y-5">
      {/* 4 Modes */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {MODE_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setMode(opt.id)}
            className={cn(
              'rounded-2xl border p-3.5 text-left transition-colors',
              mode === opt.id
                ? 'border-emerald-500 bg-emerald-500/12'
                : 'border-app-border bg-app-surface hover:bg-app-surface-hover',
            )}
          >
            <div className="text-[13.5px] font-bold text-app-text">{opt.title}</div>
            <div className="text-[11.5px] text-app-text-muted">{opt.subtitle}</div>
          </button>
        ))}
      </div>

      {/* Atalho 1-clique: Liberdade Financeira por renda passiva mensal */}
      <button
        type="button"
        onClick={() => {
          setMode('required_contribution');
          setTargetMode('passive_income');
          setDesiredMonthlyIncome(5000);
          setTargetWithdrawalPct(0.8);
          setTermValue(15);
          setTermUnit('years');
        }}
        className="w-full flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-cyan-500/30 bg-cyan-500/8 px-4 py-3 text-left hover:bg-cyan-500/15 transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Compass className="h-5 w-5 shrink-0 text-cyan-500" />
          <div className="text-[12.5px]">
            <strong className="text-app-text">Quero viver de renda (ex.: R$ 5.000/mês)</strong>
            <span className="block sm:inline sm:ml-1.5 text-app-text-muted">
              Calcula automaticamente o patrimônio e quanto investir por mês para pagar suas contas.
            </span>
          </div>
        </div>
        <span className="text-[12px] font-semibold text-cyan-600 dark:text-cyan-300 inline-flex items-center gap-1 shrink-0">
          Simular liberdade <ArrowRight className="h-3.5 w-3.5" />
        </span>
      </button>

      {/* Form Card */}
      <Card className="p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="block text-[12px] font-medium text-app-text-muted">
                Vai fazer aporte inicial?
              </label>
              <div className="inline-flex rounded-lg border border-app-border bg-app-surface-2 p-0.5 text-[10.5px] font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setHasInitialCapital(false);
                    setInitialCapital(0);
                  }}
                  className={cn(
                    'rounded-md px-2 py-0.5 transition-colors',
                    !hasInitialCapital
                      ? 'bg-emerald-600 text-white'
                      : 'text-app-text-muted hover:text-app-text',
                  )}
                >
                  Não (R$ 0)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHasInitialCapital(true);
                    if (initialCapital === 0) setInitialCapital(1000);
                  }}
                  className={cn(
                    'rounded-md px-2 py-0.5 transition-colors',
                    hasInitialCapital
                      ? 'bg-emerald-600 text-white'
                      : 'text-app-text-muted hover:text-app-text',
                  )}
                >
                  Sim
                </button>
              </div>
            </div>
            {hasInitialCapital ? (
              <CurrencyInput value={initialCapital} onChange={setInitialCapital} />
            ) : (
              <div className="rounded-xl border border-dashed border-app-border bg-app-surface-2/60 px-3 py-2 text-[12px] text-app-text-subtle">
                Começando do zero, apenas com aportes periódicos.
              </div>
            )}
          </div>

          {mode !== 'required_contribution' && (
            <div>
              <label className="block text-[12px] font-medium text-app-text-muted mb-1">
                Aporte periódico
              </label>
              <div className="flex gap-1.5">
                <CurrencyInput
                  value={contributionAmount}
                  onChange={setContributionAmount}
                  className="flex-1 min-w-0"
                />
                <select
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value as ContributionFrequency)}
                  className="rounded-xl border border-app-border bg-app-surface-2 px-2 py-2 text-[11.5px]"
                >
                  <option value="weekly">Sem.</option>
                  <option value="monthly">Mês</option>
                  <option value="quarterly">Trim.</option>
                  <option value="semiannual">Semest.</option>
                  <option value="annual">Ano</option>
                </select>
              </div>
            </div>
          )}

          {mode !== 'required_rate' && (
            <div>
              <label className="block text-[12px] font-medium text-app-text-muted mb-1">
                Rentabilidade (%)
              </label>
              <div className="flex gap-1.5">
                <input
                  type="number"
                  step="0.1"
                  value={ratePct}
                  onChange={(e) => setRatePct(Number(e.target.value))}
                  className="flex-1 min-w-0 rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] tabular-nums"
                />
                <select
                  value={rateUnit}
                  onChange={(e) => setRateUnit(e.target.value as RateUnit)}
                  className="rounded-xl border border-app-border bg-app-surface-2 px-2 py-2 text-[11.5px]"
                >
                  <option value="annual">a.a.</option>
                  <option value="monthly">a.m.</option>
                  <option value="daily_252">a.d. (252)</option>
                  <option value="daily_365">a.d. (365)</option>
                </select>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {[
                  { label: 'Poupança 6,2%', pct: 6.2 },
                  { label: 'Selic/CDB 10,5%', pct: 10.5 },
                  { label: 'IPCA+ 11%', pct: 11 },
                ].map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => {
                      setRatePct(chip.pct);
                      setRateUnit('annual');
                    }}
                    className={cn(
                      'rounded-md border px-1.5 py-0.5 text-[10.5px] font-medium transition-colors',
                      rateUnit === 'annual' && Math.abs(ratePct - chip.pct) < 0.05
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'border-app-border text-app-text-subtle hover:bg-app-surface-hover',
                    )}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {mode !== 'required_term' && (
            <div>
              <label className="block text-[12px] font-medium text-app-text-muted mb-1">
                Prazo
              </label>
              <div className="flex gap-1.5">
                <input
                  ref={termInputRef}
                  type="number"
                  min={0}
                  value={termValue}
                  onChange={(e) => setTermValue(Number(e.target.value))}
                  className="flex-1 min-w-0 rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] tabular-nums"
                />
                <select
                  value={termUnit}
                  onChange={(e) => setTermUnit(e.target.value as TermUnit)}
                  className="rounded-xl border border-app-border bg-app-surface-2 px-2 py-2 text-[11.5px]"
                >
                  <option value="years">Anos</option>
                  <option value="months">Meses</option>
                  <option value="days">Dias</option>
                </select>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {[1, 3, 5, 10, 15, 20, 30].map((y) => (
                  <button
                    key={y}
                    type="button"
                    onClick={() => {
                      setTermValue(y);
                      setTermUnit('years');
                    }}
                    className={cn(
                      'rounded-md border px-1.5 py-0.5 text-[10.5px] font-medium transition-colors',
                      termUnit === 'years' && termValue === y
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'border-app-border text-app-text-subtle hover:bg-app-surface-hover',
                    )}
                  >
                    {y}a
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    termInputRef.current?.focus();
                    termInputRef.current?.select();
                  }}
                  className={cn(
                    'rounded-md border px-1.5 py-0.5 text-[10.5px] font-medium transition-colors',
                    !(termUnit === 'years' && [1, 3, 5, 10, 15, 20, 30].includes(termValue))
                      ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                      : 'border-app-border text-app-text-subtle hover:bg-app-surface-hover',
                  )}
                >
                  Personalizado
                </button>
              </div>
            </div>
          )}

          {mode !== 'future_value' && (
            <div className="sm:col-span-2 lg:col-span-4 rounded-xl border border-app-border bg-app-surface-2/60 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-[12px] font-semibold text-app-text">
                  Como você quer definir sua meta?
                </label>
                <div className="inline-flex rounded-lg border border-app-border bg-app-surface p-0.5 text-[11.5px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setTargetMode('capital')}
                    className={cn(
                      'rounded-md px-3 py-1 transition-colors',
                      targetMode === 'capital'
                        ? 'bg-emerald-600 text-white'
                        : 'text-app-text-muted hover:text-app-text',
                    )}
                  >
                    Patrimônio (R$)
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetMode('passive_income')}
                    className={cn(
                      'rounded-md px-3 py-1 transition-colors',
                      targetMode === 'passive_income'
                        ? 'bg-cyan-600 text-white'
                        : 'text-app-text-muted hover:text-app-text',
                    )}
                  >
                    Renda Mensal (Liberdade)
                  </button>
                </div>
              </div>

              {targetMode === 'capital' ? (
                <div className="max-w-xs">
                  <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                    Valor Futuro desejado
                  </label>
                  <CurrencyInput value={targetFV} onChange={setTargetFV} />
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                      Renda passiva mensal desejada
                    </label>
                    <CurrencyInput
                      value={desiredMonthlyIncome}
                      onChange={setDesiredMonthlyIncome}
                    />
                  </div>
                  <div>
                    <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                      Taxa de saque mensal (% a.m.)
                    </label>
                    <input
                      type="number"
                      step="0.05"
                      min={0.1}
                      max={5}
                      value={targetWithdrawalPct}
                      onChange={(e) => setTargetWithdrawalPct(Math.max(0.05, Number(e.target.value) || 0.5))}
                      className="w-full rounded-xl border border-app-border bg-app-surface px-3 py-2 text-[13px] tabular-nums"
                    />
                    <div className="mt-1 flex flex-wrap gap-1">
                      {[0.5, 0.8, 1.0].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => setTargetWithdrawalPct(pct)}
                          className={cn(
                            'rounded-md border px-1.5 py-0.5 text-[10.5px] font-medium',
                            Math.abs(targetWithdrawalPct - pct) < 0.01
                              ? 'border-cyan-500 bg-cyan-500/15 text-cyan-600 dark:text-cyan-300'
                              : 'border-app-border text-app-text-subtle hover:bg-app-surface-hover',
                          )}
                        >
                          {pct.toFixed(1).replace('.', ',')}% a.m.
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/10 p-2.5 text-[12px]">
                    <div className="text-app-text-muted">Patrimônio necessário</div>
                    <div className="text-[16px] font-bold tabular-nums text-cyan-600 dark:text-cyan-300">
                      {formatBRL(effectiveTargetFV)}
                    </div>
                    <div className="text-[10.5px] text-app-text-subtle">
                      Para sacar {formatBRL(desiredMonthlyIncome, false)}/mês a {formatPercent(targetWithdrawalPct, 2)} a.m.
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="inline-flex items-center gap-1.5 text-[12px] font-medium text-app-text-muted hover:text-app-text"
          >
            {showAdvanced ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            {showAdvanced ? 'Ocultar opções avançadas' : 'Opções avançadas (inflação, IR, taxas, início/fim)'}
          </button>

          {result && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={scenarioName}
                onChange={(e) => setScenarioName(e.target.value)}
                placeholder="Nome do cenário..."
                className="w-40 rounded-xl border border-app-border bg-app-surface-2 px-3 py-1.5 text-[12px]"
              />
              <button
                type="button"
                onClick={() => void handleSaveScenario()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-app-border bg-app-surface px-3 py-1.5 text-[12px] font-medium hover:bg-app-surface-hover"
              >
                <Save className="h-3.5 w-3.5" />
                Salvar ({savedScenarios.length}/5)
              </button>
              <button
                type="button"
                onClick={handleTransferToHp12c}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-[12px] font-semibold text-white hover:bg-emerald-500"
              >
                <Calculator className="h-3.5 w-3.5" />
                Enviar para HP12C
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {showAdvanced && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-xl border border-app-border bg-app-surface-2/60 p-3.5">
            <div>
              <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                Momento do aporte
              </label>
              <select
                value={timing}
                onChange={(e) => setTiming(e.target.value as 'begin' | 'end')}
                className="w-full rounded-lg border border-app-border bg-app-surface px-2.5 py-1.5 text-[12px]"
              >
                <option value="end">Final do período (END)</option>
                <option value="begin">Início do período (BEGIN)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                Inflação estimada (% a.a.)
              </label>
              <input
                type="number"
                step="0.1"
                value={inflationPct}
                onChange={(e) => setInflationPct(Number(e.target.value))}
                className="w-full rounded-lg border border-app-border bg-app-surface px-2.5 py-1.5 text-[12px] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                Imposto de Renda
              </label>
              <select
                value={taxMode}
                onChange={(e) => setTaxMode(e.target.value as IncomeTaxMode)}
                className="w-full rounded-lg border border-app-border bg-app-surface px-2.5 py-1.5 text-[12px]"
              >
                <option value="regressive_br">Tabela regressiva BR (22,5%→15%)</option>
                <option value="fixed_15">Alíquota fixa 15%</option>
                <option value="exempt">Isento (LCI/LCA/FII)</option>
                <option value="custom">Personalizado</option>
              </select>
            </div>
            {taxMode === 'custom' ? (
              <div>
                <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                  IR personalizado (%)
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={customTaxPct}
                  onChange={(e) => setCustomTaxPct(Number(e.target.value))}
                  className="w-full rounded-lg border border-app-border bg-app-surface px-2.5 py-1.5 text-[12px] tabular-nums"
                />
              </div>
            ) : (
              <div>
                <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                  Taxa administração (% a.a.)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  value={adminFeePct}
                  onChange={(e) => setAdminFeePct(Number(e.target.value))}
                  className="w-full rounded-lg border border-app-border bg-app-surface px-2.5 py-1.5 text-[12px] tabular-nums"
                />
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Results */}
      {result && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <KpiCard
              label={
                mode === 'required_contribution'
                  ? 'Aporte Mensal Necessário'
                  : mode === 'required_term'
                    ? 'Tempo Estimado'
                    : mode === 'required_rate'
                      ? 'Taxa Mensal Necessária'
                      : 'Patrimônio Líquido Estimado'
              }
              value={
                mode === 'required_contribution'
                  ? formatBRL(result.solvedValue)
                  : mode === 'required_term'
                    ? `${result.months} meses (${(result.months / 12).toFixed(1)} anos)`
                    : mode === 'required_rate'
                      ? `${formatPercent(result.effectiveMonthlyRatePct, 2)} a.m.`
                      : formatBRL(result.netFutureValue)
              }
              subtitle={
                mode === 'required_rate'
                  ? `Equivale a ${formatPercent(result.effectiveAnnualRatePct, 2)} a.a.`
                  : `Bruto: ${formatBRL(result.grossFutureValue, false)} · IR: ${formatBRL(result.estimatedTax, false)}`
              }
              icon={Calculator}
              tone="positive"
            />
            <KpiCard
              label="Total Investido"
              value={formatBRL(result.totalInvested)}
              subtitle={`Inicial ${formatCompactBRL(result.initialCapital)} + Aportes ${formatCompactBRL(result.totalContributions)}`}
              icon={Calculator}
              tone="info"
            />
            <KpiCard
              label="Rendimentos Acumulados"
              value={formatBRL(result.grossYield)}
              subtitle={`Rentab. nominal: +${formatPercent(result.nominalReturnPct, 1)}`}
              icon={Calculator}
              tone={result.grossYield >= 0 ? 'positive' : 'negative'}
            />
            <KpiCard
              label="Poder de Compra Hoje"
              value={formatBRL(result.realNetFutureValue)}
              subtitle={`Real (após inflação): +${formatPercent(result.realReturnPct, 1)}`}
              icon={Calculator}
              tone="accent"
            />
          </div>

          <div className="flex items-center gap-2 text-[11.5px] text-app-text-subtle px-1">
            <Info className="h-3.5 w-3.5 shrink-0" />
            <span>
              Simulações são projeções matemáticas com base nos parâmetros informados e <strong>não representam garantia de rentabilidade futura</strong>.
            </span>
          </div>

          <Card>
            <CardHeader
              title="Evolução patrimonial simulada"
              subtitle="Compare o total aplicado, saldo bruto e poder de compra real descontado da inflação."
            />
            <div className="h-[290px] px-3 pb-4">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={result.schedule}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis
                    dataKey="month"
                    tick={{ fill: axisColor, fontSize: 11 }}
                    tickFormatter={(m) => `M${m}`}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: axisColor, fontSize: 11 }}
                    tickFormatter={(v) => formatCompactBRL(v)}
                    axisLine={false}
                    tickLine={false}
                    width={66}
                  />
                  <Tooltip
                    formatter={(v: number) => formatBRL(v)}
                    labelFormatter={(m) => `Mês ${m}`}
                    contentStyle={{
                      backgroundColor: theme === 'dark' ? '#11192a' : '#ffffff',
                      borderColor: theme === 'dark' ? '#1e293b' : '#e2e8f0',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Area type="monotone" dataKey="netBalance" name="Saldo líquido" stroke="#10B981" fill="#10B981" fillOpacity={0.25} />
                  <Area type="monotone" dataKey="realBalance" name="Poder de compra hoje" stroke="#38BDF8" fill="#38BDF8" fillOpacity={0.18} />
                  <Area type="monotone" dataKey="totalInvested" name="Total aportado" stroke="#94a3b8" fill="#94a3b8" fillOpacity={0.12} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>

          {/* Simulador de Saques Mensais (Pós-Acumulação / Liberdade) */}
          <Card className="p-4 sm:p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h3 className="text-[15px] font-bold text-app-text flex items-center gap-2">
                  <Wallet className="h-4.5 w-4.5 text-cyan-500" />
                  Quanto posso sacar por mês desse patrimônio?
                </h3>
                <p className="text-[12px] text-app-text-muted">
                  Compare diferentes percentuais de retirada mensal (ex.: 0,5%, 1%, 2%) sobre{' '}
                  <strong className="text-app-text tabular-nums">{formatBRL(withdrawalBaseCapital)}</strong>{' '}
                  e veja se o dinheiro dura para sempre ou por quantos anos.
                </p>
              </div>
              <div className="inline-flex flex-wrap rounded-xl border border-app-border bg-app-surface-2 p-0.5 text-[11.5px] font-semibold">
                {(
                  [
                    { id: 'net_fv', label: 'Patrimônio Futuro' },
                    { id: 'real_fv', label: 'Poder de Compra Hoje' },
                    { id: 'custom', label: 'Outro Valor' },
                  ] as const
                ).map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setWithdrawalBaseMode(b.id)}
                    className={cn(
                      'rounded-lg px-2.5 py-1.5 transition-colors',
                      withdrawalBaseMode === b.id
                        ? 'bg-cyan-600 text-white'
                        : 'text-app-text-muted hover:text-app-text',
                    )}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            </div>

            {withdrawalBaseMode === 'custom' && (
              <div className="max-w-xs">
                <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                  Patrimônio acumulado para simular saques
                </label>
                <CurrencyInput
                  value={customWithdrawalCapital}
                  onChange={setCustomWithdrawalCapital}
                />
              </div>
            )}

            {/* Tabela / Cards comparativos: 0,33% / 0,5% / 0,8% / 1,0% / 1,5% / 2,0% */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {withdrawalComparison.map((row) => {
                const isSelected =
                  withdrawalInputMode === 'percent' &&
                  Math.abs(selectedWithdrawalPct - row.monthlyWithdrawalPct) < 0.02;
                const statusLabel = row.preservesPurchasingPower
                  ? 'Perpétuo real'
                  : row.isPerpetual
                    ? 'Perpétuo nominal'
                    : `Dura ${row.yearsUntilDepletion} anos`;
                return (
                  <button
                    key={row.monthlyWithdrawalPct}
                    type="button"
                    onClick={() => {
                      setWithdrawalInputMode('percent');
                      setSelectedWithdrawalPct(row.monthlyWithdrawalPct);
                    }}
                    className={cn(
                      'rounded-xl border p-3 text-left transition-colors space-y-1',
                      isSelected
                        ? 'border-cyan-500 bg-cyan-500/12'
                        : 'border-app-border bg-app-surface-2 hover:bg-app-surface-hover',
                    )}
                  >
                    <div className="text-[11px] font-semibold text-app-text-muted">
                      {formatPercent(row.monthlyWithdrawalPct, 2)} a.m.
                    </div>
                    <div className="text-[14.5px] font-bold tabular-nums text-app-text">
                      {formatBRL(row.monthlyWithdrawal, false)}
                      <span className="text-[10px] font-normal text-app-text-subtle">/mês</span>
                    </div>
                    <div
                      className={cn(
                        'text-[10.5px] font-semibold',
                        row.preservesPurchasingPower
                          ? 'text-emerald-500'
                          : row.isPerpetual
                            ? 'text-sky-500'
                            : 'text-amber-500',
                      )}
                    >
                      {statusLabel}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Controle personalizado de saque */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 rounded-xl border border-app-border bg-app-surface-2/60 p-3.5 items-end">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="text-[11.5px] font-medium text-app-text-muted">
                    Personalizar saque
                  </label>
                  <div className="inline-flex rounded-md border border-app-border bg-app-surface p-0.5 text-[10.5px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setWithdrawalInputMode('percent')}
                      className={cn(
                        'rounded px-2 py-0.5',
                        withdrawalInputMode === 'percent'
                          ? 'bg-cyan-600 text-white'
                          : 'text-app-text-muted',
                      )}
                    >
                      % a.m.
                    </button>
                    <button
                      type="button"
                      onClick={() => setWithdrawalInputMode('fixed')}
                      className={cn(
                        'rounded px-2 py-0.5',
                        withdrawalInputMode === 'fixed'
                          ? 'bg-cyan-600 text-white'
                          : 'text-app-text-muted',
                      )}
                    >
                      R$/mês
                    </button>
                  </div>
                </div>
                {withdrawalInputMode === 'percent' ? (
                  <input
                    type="number"
                    step="0.05"
                    min={0.05}
                    max={10}
                    value={selectedWithdrawalPct}
                    onChange={(e) => setSelectedWithdrawalPct(Math.max(0.05, Number(e.target.value) || 0.5))}
                    className="w-full rounded-xl border border-app-border bg-app-surface px-3 py-2 text-[13px] tabular-nums"
                  />
                ) : (
                  <CurrencyInput
                    value={customFixedWithdrawal}
                    onChange={setCustomFixedWithdrawal}
                  />
                )}
              </div>

              <label className="flex items-center gap-2 text-[12px] text-app-text cursor-pointer py-2">
                <input
                  type="checkbox"
                  checked={adjustWithdrawalInflation}
                  onChange={(e) => setAdjustWithdrawalInflation(e.target.checked)}
                  className="accent-cyan-600"
                />
                Corrigir o valor do saque pela inflação ({formatPercent(inflationPct, 1)} a.a.)
              </label>

              <div className="rounded-xl border border-app-border bg-app-surface px-3 py-2 text-[12px] space-y-0.5">
                <div className="flex justify-between gap-2">
                  <span className="text-app-text-muted">Saque inicial:</span>
                  <strong className="tabular-nums text-cyan-600 dark:text-cyan-300">
                    {formatBRL(selectedWithdrawalAnalysis.monthlyWithdrawal)}/mês
                  </strong>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-app-text-muted">Duração estimada:</span>
                  <strong
                    className={cn(
                      'tabular-nums',
                      selectedWithdrawalAnalysis.isPerpetual ? 'text-emerald-500' : 'text-amber-500',
                    )}
                  >
                    {selectedWithdrawalAnalysis.isPerpetual
                      ? 'Perpétuo (50+ anos)'
                      : `${selectedWithdrawalAnalysis.yearsUntilDepletion} anos`}
                  </strong>
                </div>
                <div className="flex justify-between gap-2 text-[11px] text-app-text-subtle">
                  <span>Saldo após 30 anos:</span>
                  <span className="tabular-nums">
                    {formatBRL(selectedWithdrawalAnalysis.endingBalanceAfter30Years, false)}
                  </span>
                </div>
              </div>
            </div>

            <div className="h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={selectedWithdrawalAnalysis.schedule}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis
                    dataKey="year"
                    tick={{ fill: axisColor, fontSize: 11 }}
                    tickFormatter={(y) => `${y}a`}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: axisColor, fontSize: 11 }}
                    tickFormatter={(v) => formatCompactBRL(v)}
                    axisLine={false}
                    tickLine={false}
                    width={66}
                  />
                  <Tooltip
                    formatter={(v: number) => formatBRL(v)}
                    labelFormatter={(y) => `Ano ${y} de saques`}
                    contentStyle={{
                      backgroundColor: theme === 'dark' ? '#11192a' : '#ffffff',
                      borderColor: theme === 'dark' ? '#1e293b' : '#e2e8f0',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="balance"
                    name="Saldo restante"
                    stroke="#06B6D4"
                    fill="#06B6D4"
                    fillOpacity={0.22}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>

          {/* Comparador de até 5 cenários */}
          {savedScenarios.length > 0 && (
            <Card className="p-4 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-[14px] font-semibold flex items-center">
                  Cenários salvos ({savedScenarios.length}/5)
                  <HelpTip text="Salve até 5 simulações diferentes (ex.: conservador, base e otimista) para comparar lado a lado." />
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                {savedScenarios.map((s, idx) => (
                  <div
                    key={s.id}
                    className="rounded-xl border border-app-border bg-app-surface-2 p-3 space-y-1"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <Badge variant="neutral">
                        <span
                          className="h-2 w-2 rounded-full mr-1"
                          style={{ backgroundColor: SCENARIO_COLORS[idx % SCENARIO_COLORS.length] }}
                        />
                        <span className="truncate max-w-[110px]">{s.name}</span>
                      </Badge>
                      <button
                        type="button"
                        onClick={() => void deleteSimulationScenario(s.id)}
                        className="text-app-text-subtle hover:text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="text-[15px] font-bold tabular-nums text-emerald-500">
                      {formatBRL(Number(s.results.netFutureValue ?? 0), false)}
                    </div>
                    <div className="text-[11px] text-app-text-subtle tabular-nums">
                      Real: {formatBRL(Number(s.results.realNetFutureValue ?? 0), false)} · {String(s.results.months ?? 0)}m
                    </div>
                  </div>
                ))}
              </div>

              {comparisonData.length > 0 && (
                <div className="h-[240px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={comparisonData}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                      <XAxis dataKey="month" tick={{ fill: axisColor, fontSize: 11 }} tickFormatter={(m) => `M${m}`} />
                      <YAxis tick={{ fill: axisColor, fontSize: 11 }} tickFormatter={(v) => formatCompactBRL(v)} width={66} />
                      <Tooltip formatter={(v: number) => formatBRL(v)} labelFormatter={(m) => `Mês ${m}`} />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      {savedScenarios.map((s, idx) => (
                        <Line
                          key={s.id}
                          type="monotone"
                          dataKey={`s${idx}`}
                          name={s.name}
                          stroke={SCENARIO_COLORS[idx % SCENARIO_COLORS.length]}
                          strokeWidth={2}
                          dot={false}
                        />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
          )}

          {/* Tabela mês a mês */}
          <Card className="overflow-hidden">
            <button
              type="button"
              onClick={() => setShowTable((v) => !v)}
              className="w-full px-5 py-3.5 flex items-center justify-between text-[13px] font-semibold hover:bg-app-surface-hover/40"
            >
              <span>Tabela detalhada mês a mês ({result.schedule.length} meses)</span>
              {showTable ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            {showTable && (
              <div className="border-t border-app-border overflow-x-auto max-h-[380px] overflow-y-auto">
                <table className="w-full text-left text-[12px]">
                  <thead className="sticky top-0 bg-app-surface-2 text-[10.5px] uppercase tracking-wider text-app-text-subtle border-b border-app-border">
                    <tr>
                      <th className="px-4 py-2">Mês</th>
                      <th className="px-4 py-2 text-right">Aporte</th>
                      <th className="px-4 py-2 text-right">Rendimento</th>
                      <th className="px-4 py-2 text-right">Total aplicado</th>
                      <th className="px-4 py-2 text-right">Saldo bruto</th>
                      <th className="px-4 py-2 text-right">Saldo líquido</th>
                      <th className="px-4 py-2 text-right">Real hoje</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-app-border tabular-nums">
                    {result.schedule.map((row) => (
                      <tr key={row.month} className="hover:bg-app-surface-hover/40">
                        <td className="px-4 py-2 font-medium">{row.month}</td>
                        <td className="px-4 py-2 text-right">{formatBRL(row.contribution)}</td>
                        <td className="px-4 py-2 text-right text-emerald-500">
                          {formatBRL(row.monthlyYield)}
                        </td>
                        <td className="px-4 py-2 text-right text-app-text-muted">
                          {formatBRL(row.totalInvested)}
                        </td>
                        <td className="px-4 py-2 text-right">{formatBRL(row.grossBalance)}</td>
                        <td className="px-4 py-2 text-right font-semibold">{formatBRL(row.netBalance)}</td>
                        <td className="px-4 py-2 text-right text-sky-500">{formatBRL(row.realBalance)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
