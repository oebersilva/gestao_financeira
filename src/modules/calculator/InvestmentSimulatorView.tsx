import { useMemo, useRef, useState } from 'react';
import {
  Calculator,
  ChevronDown,
  ChevronUp,
  Save,
  Trash2,
  ArrowRight,
  Info,
  Wallet,
  Plus,
  PauseCircle,
  PlayCircle,
  PencilLine,
  X,
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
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
  formatBRL,
  formatCompactBRL,
  formatPercent,
  runInvestmentSimulation,
  type ContributionFrequency,
  type RateUnit,
  type SimulatorMode,
  type TermUnit,
  type VariableContributionRule,
} from '@/engine';
import { useAppStore } from '@/stores/useAppStore';
import { cn, createId } from '@/utils/id';
import { Card, CardHeader } from '@/components/ui/Card';
import { KpiCard } from '@/components/ui/KpiCard';
import { Badge } from '@/components/ui/Badge';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { HelpTip } from '@/components/ui/HelpTip';

const SCENARIO_COLORS = ['#10B981', '#38BDF8', '#A855F7', '#F59E0B', '#F43F5E'];
const WITHDRAWAL_PRESET_RATES = [0.5, 1.0, 1.5] as const;

function parseDecimalInput(raw: string): number {
  const normalized = raw.replace(/\s+/g, '').replace(',', '.');
  if (!normalized || normalized === '.' || normalized === '-') return 0;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : 0;
}

function formatPtDecimal(value: number): string {
  return String(value).replace('.', ',');
}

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
  const timing = 'end' as const;
  const [rateText, setRateText] = useState('1');
  const [rateUnit, setRateUnit] = useState<RateUnit>('monthly');
  const [termText, setTermText] = useState('5');
  const [termUnit, setTermUnit] = useState<TermUnit>('years');
  const [targetMode, setTargetMode] = useState<'capital' | 'passive_income'>('capital');
  const [targetFV, setTargetFV] = useState(500000);
  const [desiredMonthlyIncome, setDesiredMonthlyIncome] = useState(5000);
  const [targetWithdrawalText, setTargetWithdrawalText] = useState('0,8');

  // Fase de resgates (pós-acumulação)
  const [withdrawalBaseMode, setWithdrawalBaseMode] = useState<'net_fv' | 'real_fv' | 'custom'>('net_fv');
  const [customWithdrawalCapital, setCustomWithdrawalCapital] = useState(500000);
  const [withdrawalInputMode, setWithdrawalInputMode] = useState<'percent' | 'fixed'>('percent');
  const [selectedWithdrawalText, setSelectedWithdrawalText] = useState('0,5');
  const [customFixedWithdrawal, setCustomFixedWithdrawal] = useState(3000);
  const [adjustWithdrawalInflation, setAdjustWithdrawalInflation] = useState(true);

  const ratePct = parseDecimalInput(rateText);
  const termValue = Math.max(0, parseDecimalInput(termText));
  const targetWithdrawalPct = Math.max(0, parseDecimalInput(targetWithdrawalText));
  const selectedWithdrawalPct = Math.max(0, parseDecimalInput(selectedWithdrawalText));

  const effectiveTargetFV = useMemo(
    () =>
      targetMode === 'passive_income'
        ? computeTargetCapitalForMonthlyIncome(desiredMonthlyIncome, targetWithdrawalPct)
        : targetFV,
    [targetMode, desiredMonthlyIncome, targetWithdrawalPct, targetFV],
  );

  // Defaults internos de projeção (inflação do perfil, IR regressivo BR e taxa zero)
  const inflationPct = Number((data.settings.expectedAnnualInflation * 100).toFixed(2));
  const taxMode = 'regressive_br' as const;
  const adminFeePct = 0;
  const [scenarioName, setScenarioName] = useState('');
  const [showTable, setShowTable] = useState(true);
  const [tableViewMode, setTableViewMode] = useState<'all' | 'annual' | 'adjusted'>('all');
  const [contributionRules, setContributionRules] = useState<VariableContributionRule[]>([]);
  const [ruleFormOpen, setRuleFormOpen] = useState(false);
  const [ruleMode, setRuleMode] = useState<'override' | 'extra' | 'skip'>('extra');
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [ruleFromMonthText, setRuleFromMonthText] = useState('');
  const [ruleToMonthText, setRuleToMonthText] = useState('');
  const [ruleExtraAmount, setRuleExtraAmount] = useState(0);
  const [ruleLabel, setRuleLabel] = useState('');
  const ruleBarRef = useRef<HTMLDivElement>(null);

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
        annualAdminFee: adminFeePct / 100,
        variableContributions: contributionRules.length > 0 ? contributionRules : undefined,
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
    adminFeePct,
    contributionRules,
  ]);

  const filteredScheduleRows = useMemo(() => {
    if (!result) return [];
    if (tableViewMode === 'all') return result.schedule;
    if (tableViewMode === 'adjusted') {
      return result.schedule.filter(
        (r) => r.isSkipped || r.extraContribution > 0 || r.isOverridden,
      );
    }
    const lastMonth = result.schedule.length;
    return result.schedule.filter(
      (r) =>
        r.month === 1 ||
        r.month % 12 === 0 ||
        r.month === lastMonth ||
        r.isSkipped ||
        r.extraContribution > 0 ||
        r.isOverridden,
    );
  }, [result, tableViewMode]);

  const handleAddContributionRule = (e: React.FormEvent) => {
    e.preventDefault();
    const maxMonth = Math.max(1, result?.months ?? 1200);
    const parsedFrom = Math.round(parseDecimalInput(ruleFromMonthText));
    if (!parsedFrom || parsedFrom < 1) {
      pushToast('error', 'Informe um mês inicial válido (a partir do mês 1).');
      return;
    }
    const fromMonth = Math.min(maxMonth, parsedFrom);
    const parsedTo = ruleToMonthText.trim()
      ? Math.round(parseDecimalInput(ruleToMonthText))
      : fromMonth;
    const toMonth = Math.min(maxMonth, Math.max(fromMonth, parsedTo || fromMonth));

    if (ruleMode === 'extra' && ruleExtraAmount <= 0) {
      pushToast('error', 'Informe um valor adicional maior que zero.');
      return;
    }

    if (ruleMode === 'override' && ruleExtraAmount < 0) {
      pushToast('error', 'Informe um valor de aporte igual ou maior que zero.');
      return;
    }

    const nextRule: VariableContributionRule = {
      id: editingRuleId ?? createId('rule'),
      fromMonth,
      toMonth,
      amount: ruleMode === 'skip' ? 0 : ruleExtraAmount,
      kind: ruleMode,
      label: ruleLabel.trim() || undefined,
    };

    const wasEditing = Boolean(editingRuleId);
    setContributionRules((prev) =>
      wasEditing
        ? prev.map((r) => (r.id === editingRuleId ? nextRule : r))
        : [...prev, nextRule],
    );
    setEditingRuleId(null);
    setRuleFromMonthText('');
    setRuleToMonthText('');
    setRuleExtraAmount(0);
    setRuleLabel('');
    setRuleFormOpen(false);
    setShowTable(true);
    const periodText = `M${fromMonth}${toMonth > fromMonth ? `–M${toMonth}` : ''}`;
    pushToast(
      'success',
      wasEditing
        ? `Ajuste atualizado no período ${periodText}.`
        : ruleMode === 'extra'
          ? `Aporte extra adicionado no período ${periodText}.`
          : ruleMode === 'override'
            ? `Aporte alterado para ${formatBRL(nextRule.amount)} no período ${periodText}.`
            : `Aporte pausado no período ${periodText}.`,
    );
  };

  const handleRemoveContributionRule = (id: string) => {
    setContributionRules((prev) => prev.filter((r) => r.id !== id));
    if (editingRuleId === id) {
      setEditingRuleId(null);
      setRuleFormOpen(false);
    }
  };

  const handleEditContributionRule = (rule: VariableContributionRule) => {
    setEditingRuleId(rule.id ?? null);
    setRuleMode(rule.kind ?? 'override');
    setRuleFromMonthText(String(rule.fromMonth));
    setRuleToMonthText(rule.toMonth > rule.fromMonth ? String(rule.toMonth) : '');
    setRuleExtraAmount(rule.amount);
    setRuleLabel(rule.label ?? '');
    setRuleFormOpen(true);
    setShowTable(true);
    ruleBarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleQuickEditMonth = (month: number, currentContribution: number) => {
    const singleMonthRules = contributionRules.filter(
      (r) => r.fromMonth === month && r.toMonth === month && r.id,
    );
    const existing =
      singleMonthRules.find((r) => !r.kind || r.kind === 'override') ??
      singleMonthRules.find((r) => r.kind === 'extra') ??
      singleMonthRules.find((r) => r.kind === 'skip');
    if (existing) {
      handleEditContributionRule(existing);
      return;
    }
    setEditingRuleId(null);
    setRuleMode('override');
    setRuleFromMonthText(String(month));
    setRuleToMonthText('');
    setRuleExtraAmount(currentContribution);
    setRuleLabel('');
    setRuleFormOpen(true);
    setShowTable(true);
    ruleBarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleToggleSkipMonth = (month: number) => {
    setContributionRules((prev) => {
      const exactIdx = prev.findIndex(
        (r) => r.kind === 'skip' && r.fromMonth === month && r.toMonth === month,
      );
      if (exactIdx >= 0) {
        return prev.filter((_, idx) => idx !== exactIdx);
      }
      const coveringRangeIdx = prev.findIndex(
        (r) => r.kind === 'skip' && month >= r.fromMonth && month <= r.toMonth,
      );
      if (coveringRangeIdx >= 0) {
        const range = prev[coveringRangeIdx];
        const next = prev.filter((_, idx) => idx !== coveringRangeIdx);
        if (range.fromMonth < month) {
          next.push({
            ...range,
            id: createId('rule'),
            toMonth: month - 1,
          });
        }
        if (range.toMonth > month) {
          next.push({
            ...range,
            id: createId('rule'),
            fromMonth: month + 1,
          });
        }
        return next;
      }
      return [
        ...prev,
        {
          id: createId('rule'),
          fromMonth: month,
          toMonth: month,
          amount: 0,
          kind: 'skip',
          label: 'Mês sem aporte',
        },
      ];
    });
  };

  const handleQuickExtraForMonth = (month: number) => {
    setEditingRuleId(null);
    setRuleMode('extra');
    setRuleFromMonthText(String(month));
    setRuleToMonthText('');
    setRuleExtraAmount(0);
    setRuleLabel('');
    setRuleFormOpen(true);
    setShowTable(true);
    ruleBarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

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
        WITHDRAWAL_PRESET_RATES,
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
        contributionRules,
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
                  type="text"
                  inputMode="decimal"
                  placeholder="Ex.: 1,0"
                  value={rateText}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (/^-?\d*[.,]?\d*$/.test(v)) setRateText(v);
                  }}
                  className="flex-1 min-w-0 rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] tabular-nums"
                />
                <select
                  value={rateUnit}
                  onChange={(e) => setRateUnit(e.target.value as RateUnit)}
                  className="rounded-xl border border-app-border bg-app-surface-2 px-2 py-2 text-[11.5px]"
                >
                  <option value="monthly">a.m.</option>
                  <option value="annual">a.a.</option>
                  <option value="daily_252">a.d. (252)</option>
                  <option value="daily_365">a.d. (365)</option>
                </select>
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
                  type="text"
                  inputMode="numeric"
                  placeholder="Ex.: 5"
                  value={termText}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (/^\d*[.,]?\d*$/.test(v)) setTermText(v);
                  }}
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
                      type="text"
                      inputMode="decimal"
                      placeholder="Ex.: 0,8"
                      value={targetWithdrawalText}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (/^\d*[.,]?\d*$/.test(v)) setTargetWithdrawalText(v);
                      }}
                      className="w-full rounded-xl border border-app-border bg-app-surface px-3 py-2 text-[13px] tabular-nums"
                    />
                    <div className="mt-1 flex flex-wrap gap-1">
                      {[0.5, 0.8, 1.0].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => setTargetWithdrawalText(formatPtDecimal(pct))}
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

        {result && (
          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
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
              subtitle="Compare o total aportado, saldo líquido, poder de compra hoje e os juros gerados mês a mês (eixo direito)."
            />
            <div className="h-[290px] px-3 pb-4">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={result.schedule}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis
                    dataKey="month"
                    tick={{ fill: axisColor, fontSize: 11 }}
                    tickFormatter={(m) => `M${m}`}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="wealth"
                    tick={{ fill: axisColor, fontSize: 11 }}
                    tickFormatter={(v) => formatCompactBRL(v)}
                    axisLine={false}
                    tickLine={false}
                    width={66}
                  />
                  <YAxis
                    yAxisId="yield"
                    orientation="right"
                    tick={{ fill: '#f59e0b', fontSize: 11 }}
                    tickFormatter={(v) => formatCompactBRL(v)}
                    axisLine={false}
                    tickLine={false}
                    width={60}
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
                  <Area yAxisId="wealth" type="monotone" dataKey="netBalance" name="Saldo líquido" stroke="#10B981" fill="#10B981" fillOpacity={0.25} />
                  <Area yAxisId="wealth" type="monotone" dataKey="realBalance" name="Poder de compra hoje" stroke="#38BDF8" fill="#38BDF8" fillOpacity={0.18} />
                  <Area yAxisId="wealth" type="monotone" dataKey="totalInvested" name="Total aportado" stroke="#94a3b8" fill="#94a3b8" fillOpacity={0.12} />
                  <Line yAxisId="yield" type="monotone" dataKey="monthlyYield" name="Juros gerados no mês" stroke="#F59E0B" strokeWidth={2.2} dot={false} activeDot={{ r: 4 }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </Card>

          {/* Tabela descritiva dos aportes e evolução + ajustes pontuais (logo abaixo do gráfico) */}
          <Card className="overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-2.5">
              <div>
                <h3 className="text-[14.5px] font-bold text-app-text">
                  Evolução detalhada dos aportes e rendimentos ({result.schedule.length} meses)
                </h3>
                <p className="text-[11.5px] text-app-text-muted">
                  Adicione aportes pontuais extras (ex.: 13º, comissão) ou pause meses apertados direto na tabela.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-lg border border-app-border bg-app-surface-2 p-0.5 text-[11px] font-semibold">
                  {(
                    [
                      { id: 'all', label: 'Todos' },
                      { id: 'annual', label: 'Anual' },
                      { id: 'adjusted', label: `Alterados (${contributionRules.length})` },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setTableViewMode(opt.id);
                        setShowTable(true);
                      }}
                      className={cn(
                        'rounded-md px-2.5 py-1 transition-colors whitespace-nowrap',
                        tableViewMode === opt.id
                          ? 'bg-emerald-600 text-white'
                          : 'text-app-text-muted hover:text-app-text',
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setShowTable((v) => !v)}
                  aria-label={showTable ? 'Recolher tabela' : 'Expandir tabela'}
                  className="rounded-lg border border-app-border bg-app-surface-2 p-1.5 text-app-text-muted hover:bg-app-surface-hover hover:text-app-text"
                >
                  {showTable ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {showTable && (
              <>
                {/* Barra de ajustes pontuais: aporte extra ou pular mês */}
                <div
                  ref={ruleBarRef}
                  className="border-t border-app-border bg-app-surface-2/50 px-4 sm:px-5 py-3.5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex flex-wrap rounded-xl border border-app-border bg-app-surface p-0.5 text-[11.5px] font-semibold">
                      <button
                        type="button"
                        onClick={() => {
                          if (ruleFormOpen && ruleMode === 'override' && !editingRuleId) {
                            setRuleFormOpen(false);
                          } else {
                            setEditingRuleId(null);
                            setRuleMode('override');
                            setRuleFormOpen(true);
                          }
                        }}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors',
                          ruleFormOpen && ruleMode === 'override'
                            ? 'bg-sky-600 text-white'
                            : 'text-app-text-muted hover:text-app-text',
                        )}
                      >
                        <PencilLine className="h-3.5 w-3.5" />
                        Editar aporte
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (ruleFormOpen && ruleMode === 'extra' && !editingRuleId) {
                            setRuleFormOpen(false);
                          } else {
                            setEditingRuleId(null);
                            setRuleMode('extra');
                            setRuleFormOpen(true);
                          }
                        }}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors',
                          ruleFormOpen && ruleMode === 'extra'
                            ? 'bg-emerald-600 text-white'
                            : 'text-app-text-muted hover:text-app-text',
                        )}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Aporte pontual (extra)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (ruleFormOpen && ruleMode === 'skip' && !editingRuleId) {
                            setRuleFormOpen(false);
                          } else {
                            setEditingRuleId(null);
                            setRuleMode('skip');
                            setRuleFormOpen(true);
                          }
                        }}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors',
                          ruleFormOpen && ruleMode === 'skip'
                            ? 'bg-amber-500 text-slate-950'
                            : 'text-app-text-muted hover:text-app-text',
                        )}
                      >
                        <PauseCircle className="h-3.5 w-3.5" />
                        Pausar aporte (mês apertado)
                      </button>
                    </div>

                    {contributionRules.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setContributionRules([])}
                        className="text-[11px] font-medium text-rose-500 hover:underline"
                      >
                        Limpar ajustes ({contributionRules.length})
                      </button>
                    )}
                  </div>

                  {ruleFormOpen && (
                  <form
                    onSubmit={handleAddContributionRule}
                    className="grid grid-cols-2 md:grid-cols-12 gap-2.5 items-end"
                  >
                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-medium text-app-text-muted mb-1">
                        Mês inicial
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="Ex.: 12"
                        value={ruleFromMonthText}
                        onChange={(e) => {
                          if (/^\d*$/.test(e.target.value)) setRuleFromMonthText(e.target.value);
                        }}
                        className="w-full rounded-xl border border-app-border bg-app-surface px-3 py-2 text-[12.5px] tabular-nums"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-medium text-app-text-muted mb-1">
                        Até o mês (opcional)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="Mesmo mês"
                        value={ruleToMonthText}
                        onChange={(e) => {
                          if (/^\d*$/.test(e.target.value)) setRuleToMonthText(e.target.value);
                        }}
                        className="w-full rounded-xl border border-app-border bg-app-surface px-3 py-2 text-[12.5px] tabular-nums"
                      />
                    </div>
                    {(ruleMode === 'extra' || ruleMode === 'override') && (
                      <div className="col-span-2 md:col-span-3">
                        <label className="block text-[11px] font-medium text-app-text-muted mb-1">
                          {ruleMode === 'override' ? 'Novo valor do aporte' : 'Valor adicional'}
                        </label>
                        <CurrencyInput value={ruleExtraAmount} onChange={setRuleExtraAmount} />
                      </div>
                    )}
                    <div
                      className={cn(
                        'col-span-2',
                        ruleMode === 'extra' || ruleMode === 'override' ? 'md:col-span-3' : 'md:col-span-6',
                      )}
                    >
                      <label className="block text-[11px] font-medium text-app-text-muted mb-1">
                        Motivo (opcional)
                      </label>
                      <input
                        type="text"
                        value={ruleLabel}
                        onChange={(e) => setRuleLabel(e.target.value)}
                        placeholder={
                          ruleMode === 'override'
                            ? 'Ex.: Ajuste de aporte, promoção...'
                            : ruleMode === 'extra'
                              ? 'Ex.: 13º salário, bônus, venda...'
                              : 'Ex.: Mês apertado, IPVA, viagem...'
                        }
                        className="w-full rounded-xl border border-app-border bg-app-surface px-3 py-2 text-[12.5px]"
                      />
                    </div>
                    <div className="col-span-2 md:col-span-2">
                      <button
                        type="submit"
                        className={cn(
                          'w-full inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-[12px] font-semibold transition-colors whitespace-nowrap',
                          ruleMode === 'override'
                            ? 'bg-sky-600 hover:bg-sky-500 text-white'
                            : ruleMode === 'extra'
                              ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                              : 'bg-amber-500 hover:bg-amber-400 text-slate-950',
                        )}
                      >
                        <Save className="h-3.5 w-3.5" />
                        Salvar
                      </button>
                    </div>
                  </form>
                  )}

                  {contributionRules.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {contributionRules.map((rule) => {
                        const periodLabel =
                          rule.toMonth > rule.fromMonth
                            ? `M${rule.fromMonth}–M${rule.toMonth}`
                            : `M${rule.fromMonth}`;
                        const isSkip = rule.kind === 'skip';
                        const isOverride = !rule.kind || rule.kind === 'override';
                        return (
                          <span
                            key={rule.id ?? `${rule.kind}-${rule.fromMonth}-${rule.toMonth}`}
                            className={cn(
                              'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium',
                              isSkip
                                ? 'border-amber-500/40 bg-amber-500/12 text-amber-700 dark:text-amber-300'
                                : isOverride
                                  ? 'border-sky-500/40 bg-sky-500/12 text-sky-700 dark:text-sky-300'
                                  : 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
                            )}
                          >
                            <strong>{periodLabel}</strong>
                            <span>
                              {isSkip
                                ? 'Sem aporte'
                                : isOverride
                                  ? `Aporte ${formatBRL(rule.amount, false)}`
                                  : `+${formatBRL(rule.amount, false)} extra`}
                            </span>
                            {rule.label && (
                              <span className="opacity-80">· {rule.label}</span>
                            )}
                            {rule.id && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleEditContributionRule(rule)}
                                  aria-label="Editar ajuste"
                                  title="Editar ajuste"
                                  className="rounded-full p-0.5 hover:bg-black/15"
                                >
                                  <PencilLine className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveContributionRule(rule.id!)}
                                  aria-label="Remover ajuste"
                                  title="Remover ajuste"
                                  className="rounded-full p-0.5 hover:bg-black/15"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </>
                            )}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Tabela descritiva */}
                <div className="border-t border-app-border overflow-x-auto max-h-[400px] overflow-y-auto">
                  {filteredScheduleRows.length === 0 ? (
                    <div className="px-5 py-8 text-center text-[12.5px] text-app-text-muted">
                      Nenhum mês com ajuste ainda. Use o formulário acima ou clique em{' '}
                      <strong>Pular</strong> / <strong>+ Extra</strong> em qualquer linha.
                    </div>
                  ) : (
                    <table className="w-full text-left text-[12px]">
                      <thead className="sticky top-0 z-10 bg-app-surface-2 text-[10.5px] uppercase tracking-wider text-app-text-subtle border-b border-app-border">
                        <tr>
                          <th className="px-4 py-2.5">Mês</th>
                          <th className="px-4 py-2.5 text-right">Aporte no mês</th>
                          <th className="px-4 py-2.5 text-right">Juros no mês</th>
                          <th className="px-4 py-2.5 text-right">Juros acumulados</th>
                          <th className="px-4 py-2.5 text-right">Total aportado</th>
                          <th className="px-4 py-2.5 text-right">Saldo líquido</th>
                          <th className="px-4 py-2.5 text-right">Poder de compra</th>
                          <th className="px-4 py-2.5 text-right">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-app-border tabular-nums">
                        {filteredScheduleRows.map((row) => {
                          const yearNum = Math.ceil(row.month / 12);
                          return (
                            <tr
                              key={row.month}
                              className={cn(
                                'hover:bg-app-surface-hover/40 transition-colors',
                                row.isSkipped && 'bg-amber-500/5',
                                row.isOverridden && 'bg-sky-500/5',
                                row.extraContribution > 0 && 'bg-emerald-500/5',
                              )}
                            >
                              <td className="px-4 py-2 font-medium whitespace-nowrap">
                                <div className="flex items-center gap-1.5">
                                  <span>M{row.month}</span>
                                  <span className="text-[10.5px] text-app-text-subtle">
                                    (A{yearNum})
                                  </span>
                                  {row.isSkipped && (
                                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-amber-600 dark:text-amber-300">
                                      Sem aporte
                                    </span>
                                  )}
                                  {row.isOverridden && !row.isSkipped && (
                                    <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-sky-600 dark:text-sky-300">
                                      Editado
                                    </span>
                                  )}
                                  {row.extraContribution > 0 && (
                                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-emerald-700 dark:text-emerald-300">
                                      + Extra
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-4 py-2 text-right whitespace-nowrap">
                                <div
                                  className={cn(
                                    'font-medium',
                                    row.isSkipped && row.extraContribution === 0
                                      ? 'text-amber-500'
                                      : row.extraContribution > 0
                                        ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                        : 'text-app-text',
                                  )}
                                >
                                  {formatBRL(row.contribution)}
                                </div>
                                {row.extraContribution > 0 && (
                                  <div className="text-[10px] text-emerald-600/80 dark:text-emerald-400/80">
                                    incl. +{formatBRL(row.extraContribution, false)} extra
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-2 text-right text-amber-500 font-medium whitespace-nowrap">
                                {formatBRL(row.monthlyYield)}
                              </td>
                              <td className="px-4 py-2 text-right text-emerald-500 whitespace-nowrap">
                                {formatBRL(row.totalYield)}
                              </td>
                              <td className="px-4 py-2 text-right text-app-text-muted whitespace-nowrap">
                                {formatBRL(row.totalInvested)}
                              </td>
                              <td className="px-4 py-2 text-right font-semibold whitespace-nowrap">
                                {formatBRL(row.netBalance)}
                              </td>
                              <td className="px-4 py-2 text-right text-sky-500 whitespace-nowrap">
                                {formatBRL(row.realBalance)}
                              </td>
                              <td className="px-4 py-2 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleQuickEditMonth(row.month, row.contribution)}
                                    title="Editar valor do aporte neste mês"
                                    className="inline-flex items-center gap-1 rounded-md border border-app-border bg-app-surface px-2 py-0.5 text-[10.5px] font-semibold text-app-text-muted hover:border-sky-500/40 hover:text-sky-500 transition-colors"
                                  >
                                    <PencilLine className="h-3 w-3" />
                                    Editar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleSkipMonth(row.month)}
                                    title={
                                      row.isSkipped
                                        ? 'Retomar aporte neste mês'
                                        : 'Não aportar neste mês'
                                    }
                                    className={cn(
                                      'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10.5px] font-semibold transition-colors',
                                      row.isSkipped
                                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                                        : 'border-app-border bg-app-surface text-app-text-muted hover:border-amber-500/40 hover:text-amber-500',
                                    )}
                                  >
                                    {row.isSkipped ? (
                                      <>
                                        <PlayCircle className="h-3 w-3" />
                                        Retomar
                                      </>
                                    ) : (
                                      <>
                                        <PauseCircle className="h-3 w-3" />
                                        Pular
                                      </>
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleQuickExtraForMonth(row.month)}
                                    title="Adicionar aporte extra neste mês"
                                    className="inline-flex items-center gap-0.5 rounded-md border border-app-border bg-app-surface px-2 py-0.5 text-[10.5px] font-semibold text-app-text-muted hover:border-emerald-500/40 hover:text-emerald-500 transition-colors"
                                  >
                                    <Plus className="h-3 w-3" />
                                    Extra
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              </>
            )}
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
                  Compare diferentes percentuais de retirada mensal (ex.: 0,5%, 1%, 1,5%) sobre{' '}
                  <strong className="text-app-text tabular-nums">{formatBRL(withdrawalBaseCapital)}</strong>{' '}
                  e veja se o dinheiro dura para sempre ou por quantos anos.
                </p>
              </div>
              <div className="grid grid-cols-3 rounded-xl border border-app-border bg-app-surface-2 p-0.5 text-[11px] sm:text-[11.5px] font-semibold">
                {(
                  [
                    { id: 'net_fv', label: 'Futuro' },
                    { id: 'real_fv', label: 'Valor hoje' },
                    { id: 'custom', label: 'Outro valor' },
                  ] as const
                ).map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setWithdrawalBaseMode(b.id)}
                    className={cn(
                      'rounded-lg px-2 py-1.5 whitespace-nowrap transition-colors',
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

            {/* Comparativo enxuto: 0,5% / 1,0% / 1,5% em uma única linha */}
            <div className="grid grid-cols-3 gap-2">
              {withdrawalComparison.map((row, idx) => {
                const presetPct = WITHDRAWAL_PRESET_RATES[idx];
                const isSelected =
                  withdrawalInputMode === 'percent' &&
                  Math.abs(selectedWithdrawalPct - presetPct) < 0.02;
                const statusLabel =
                  withdrawalBaseCapital <= 0
                    ? '—'
                    : row.preservesPurchasingPower
                      ? 'Perpétuo real'
                      : row.isPerpetual
                        ? 'Perpétuo'
                        : `${row.yearsUntilDepletion} anos`;
                return (
                  <button
                    key={`wd-preset-${presetPct}`}
                    type="button"
                    onClick={() => {
                      setWithdrawalInputMode('percent');
                      setSelectedWithdrawalText(formatPtDecimal(presetPct));
                    }}
                    className={cn(
                      'rounded-xl border p-2.5 text-center transition-colors space-y-0.5',
                      isSelected
                        ? 'border-cyan-500 bg-cyan-500/12'
                        : 'border-app-border bg-app-surface-2 hover:bg-app-surface-hover',
                    )}
                  >
                    <div className="text-[10.5px] font-semibold text-app-text-muted">
                      {formatPercent(presetPct, 1)} a.m.
                    </div>
                    <div className="text-[13px] sm:text-[14.5px] font-bold tabular-nums text-app-text leading-tight">
                      {formatBRL(row.monthlyWithdrawal, false)}
                    </div>
                    <div
                      className={cn(
                        'text-[10px] font-semibold',
                        withdrawalBaseCapital <= 0
                          ? 'text-app-text-subtle'
                          : row.preservesPurchasingPower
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
                    type="text"
                    inputMode="decimal"
                    placeholder="Ex.: 0,5"
                    value={selectedWithdrawalText}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (/^\d*[.,]?\d*$/.test(v)) setSelectedWithdrawalText(v);
                    }}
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
        </>
      )}
    </div>
  );
}
