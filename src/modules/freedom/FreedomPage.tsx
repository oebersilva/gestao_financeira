import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Compass,
  Calculator,
  TrendingDown,
  ShieldAlert,
  Flag,
  Plus,
  Trash2,
  CheckCircle2,
  ShieldCheck,
  Save,
  Info,
  ArrowRight,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from 'recharts';
import {
  calculateRealRate,
  computeDashboardMetrics,
  computeMilestonesProgress,
  computeRetirementPlan,
  computeWealthBuckets,
  formatBRL,
  formatCompactBRL,
  formatMonthLabel,
  formatPercent,
  getCurrentMonth,
  resolvePeriodRange,
  runStressTests,
  simulateWithdrawalPhase,
} from '@/engine';
import type { WealthPurpose } from '@/domain/types';
import { useAppStore } from '@/stores/useAppStore';
import { cn, createId } from '@/utils/id';
import { Card, CardHeader } from '@/components/ui/Card';
import { KpiCard } from '@/components/ui/KpiCard';
import { Badge } from '@/components/ui/Badge';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { HelpTip } from '@/components/ui/HelpTip';

type FreedomTab = 'panel' | 'retirement' | 'withdrawals' | 'stress' | 'milestones';

function parseNum(raw: string): number {
  const normalized = raw.replace(/\s+/g, '').replace(',', '.');
  if (!normalized || normalized === '.' || normalized === '-') return 0;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : 0;
}

function fmtPt(value: number): string {
  return String(value).replace('.', ',');
}

export function FreedomPage() {
  const navigate = useNavigate();
  const data = useAppStore((s) => s.data);
  const theme = useAppStore((s) => s.theme);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const saveMilestone = useAppStore((s) => s.saveMilestone);
  const deleteMilestone = useAppStore((s) => s.deleteMilestone);
  const pushToast = useAppStore((s) => s.pushToast);

  const [activeTab, setActiveTab] = useState<FreedomTab>('panel');

  const buckets = useMemo(() => computeWealthBuckets(data), [data]);
  const monthMetrics = useMemo(
    () => computeDashboardMetrics(data, resolvePeriodRange('month', getCurrentMonth())),
    [data],
  );
  const latestSnap = useMemo(
    () => [...data.monthlySnapshots].sort((a, b) => b.month.localeCompare(a.month))[0],
    [data.monthlySnapshots],
  );

  // Inputs da Calculadora de Aposentadoria (pré-carregados com dados reais)
  const [initialWealthOverride, setInitialWealthOverride] = useState<number | null>(null);
  const [monthlyContrib, setMonthlyContrib] = useState(
    Math.max(0, monthMetrics.monthlyInvestmentCapacity || 2500),
  );
  const [nominalReturnText, setNominalReturnText] = useState(
    fmtPt(Number((data.settings.expectedAnnualNominalReturn * 100).toFixed(2))),
  );
  const [inflationText, setInflationText] = useState(
    fmtPt(Number((data.settings.expectedAnnualInflation * 100).toFixed(2))),
  );
  const [currentAgeText, setCurrentAgeText] = useState(String(data.settings.currentAge));
  const [targetAgeText, setTargetAgeText] = useState(String(data.settings.targetIndependenceAge));
  const [desiredIncome, setDesiredIncome] = useState(data.settings.desiredRetirementMonthlyIncome);
  const [socialSecurity, setSocialSecurity] = useState(data.settings.estimatedSocialSecurityMonthly);
  const [swrText, setSwrText] = useState(
    fmtPt(Number((data.settings.safeWithdrawalRateAnnual * 100).toFixed(2))),
  );

  // Inputs do Simulador de Retiradas (Usufruto até 100+ anos)
  const [withdrawStartWealthOverride, setWithdrawStartWealthOverride] = useState<number | null>(null);
  const [withdrawMonthly, setWithdrawMonthly] = useState(data.settings.desiredRetirementMonthlyIncome);
  const [withdrawPctText, setWithdrawPctText] = useState(
    fmtPt(Number((data.settings.safeWithdrawalRateAnnual * 100).toFixed(2))),
  );
  const [horizonAge, setHorizonAge] = useState(100);

  // Sincroniza quando o perfil for alterado em Configurações
  useEffect(() => {
    setCurrentAgeText(String(data.settings.currentAge));
    setTargetAgeText(String(data.settings.targetIndependenceAge));
    setDesiredIncome(data.settings.desiredRetirementMonthlyIncome);
    setSocialSecurity(data.settings.estimatedSocialSecurityMonthly);
    setNominalReturnText(
      fmtPt(Number((data.settings.expectedAnnualNominalReturn * 100).toFixed(2))),
    );
    setInflationText(fmtPt(Number((data.settings.expectedAnnualInflation * 100).toFixed(2))));
    setSwrText(fmtPt(Number((data.settings.safeWithdrawalRateAnnual * 100).toFixed(2))));
  }, [data.settings.updatedAt]);

  const nominalReturnPct = parseNum(nominalReturnText);
  const inflationPct = parseNum(inflationText);
  const currentAge = Math.max(0, Math.round(parseNum(currentAgeText)));
  const targetAge = Math.max(0, Math.round(parseNum(targetAgeText)));
  const swrPct = Math.max(0.1, parseNum(swrText));
  const withdrawPctRate = Math.max(0.1, parseNum(withdrawPctText));

  // Testes de estresse
  const [stressSeverity, setStressSeverity] = useState<'moderate' | 'severe'>('moderate');

  // Novo marco personalizado
  const [newMilestoneTitle, setNewMilestoneTitle] = useState('');
  const [newMilestoneTarget, setNewMilestoneTarget] = useState(0);
  const [newMilestonePurpose, setNewMilestonePurpose] = useState<WealthPurpose>('retirement');
  const [confirmDeleteMilestone, setConfirmDeleteMilestone] = useState<{ id: string; title: string } | null>(null);

  const retirementInitial = initialWealthOverride ?? buckets.retirementInvestedTotal;
  const essentialBase =
    monthMetrics.monthlyEssentialExpenses > 0
      ? monthMetrics.monthlyEssentialExpenses
      : latestSnap?.essentialExpenses ?? 0;

  const planInput = useMemo(
    () => ({
      initialRetirementWealth: retirementInitial,
      monthlyContribution: monthlyContrib,
      expectedAnnualNominalReturn: nominalReturnPct / 100,
      expectedAnnualInflation: inflationPct / 100,
      currentAge,
      targetRetirementAge: Math.max(currentAge + 1, targetAge),
      desiredMonthlyIncomeToday: desiredIncome,
      estimatedSocialSecurityToday: socialSecurity,
      safeWithdrawalRateAnnual: Math.max(0.01, swrPct / 100),
    }),
    [retirementInitial, monthlyContrib, nominalReturnPct, inflationPct, currentAge, targetAge, desiredIncome, socialSecurity, swrPct],
  );

  const plan = useMemo(() => computeRetirementPlan(planInput), [planInput]);

  const withdrawalResult = useMemo(
    () =>
      simulateWithdrawalPhase({
        startingWealth: withdrawStartWealthOverride ?? Math.max(plan.projectedRealWealth, retirementInitial),
        expectedAnnualNominalReturn: nominalReturnPct / 100,
        expectedAnnualInflation: inflationPct / 100,
        monthlyWithdrawalToday: withdrawMonthly,
        percentageAnnualRate: withdrawPctRate / 100,
        retirementStartAge: Math.max(currentAge + 1, targetAge),
        horizonAge: Math.max(targetAge + 10, horizonAge),
      }),
    [
      withdrawStartWealthOverride,
      plan.projectedRealWealth,
      retirementInitial,
      nominalReturnPct,
      inflationPct,
      withdrawMonthly,
      withdrawPctRate,
      currentAge,
      targetAge,
      horizonAge,
    ],
  );

  const stressResults = useMemo(
    () => runStressTests(planInput, stressSeverity),
    [planInput, stressSeverity],
  );

  const realAnnualDecimal = useMemo(() => {
    try {
      return calculateRealRate(nominalReturnPct / 100, inflationPct / 100).toNumber();
    } catch {
      return 0;
    }
  }, [nominalReturnPct, inflationPct]);

  const milestonesProgress = useMemo(
    () =>
      computeMilestonesProgress(
        data.milestones,
        buckets,
        monthlyContrib,
        realAnnualDecimal,
        currentAge,
      ),
    [data.milestones, buckets, monthlyContrib, realAnnualDecimal, currentAge],
  );

  const handleSaveProfile = async () => {
    if (currentAge < 14 || currentAge > 100) {
      pushToast('error', 'Informe uma idade atual entre 14 e 100 anos.');
      return;
    }
    if (targetAge <= currentAge || targetAge > 110) {
      pushToast('error', 'A idade alvo deve ser maior que a idade atual (até 110 anos).');
      return;
    }
    if (swrPct < 0.5 || swrPct > 25) {
      pushToast('error', 'Informe uma taxa de retirada entre 0,5% e 25% ao ano.');
      return;
    }
    await updateSettings({
      currentAge,
      targetIndependenceAge: targetAge,
      desiredRetirementMonthlyIncome: desiredIncome,
      estimatedSocialSecurityMonthly: socialSecurity,
      expectedAnnualNominalReturn: nominalReturnPct / 100,
      expectedAnnualInflation: inflationPct / 100,
      safeWithdrawalRateAnnual: swrPct / 100,
    });
  };

  const handleAddMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMilestoneTitle.trim() || newMilestoneTarget <= 0) {
      pushToast('error', 'Informe o nome e o valor da meta.');
      return;
    }
    const now = new Date().toISOString();
    await saveMilestone({
      id: createId('ms'),
      title: newMilestoneTitle.trim(),
      type: 'custom',
      targetAmount: newMilestoneTarget,
      purpose: newMilestonePurpose,
      isSystem: false,
      createdAt: now,
      updatedAt: now,
    });
    setNewMilestoneTitle('');
    setNewMilestoneTarget(0);
  };

  const axisColor = theme === 'dark' ? '#94a3b8' : '#475569';
  const gridColor = theme === 'dark' ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.08)';
  const ilfPct = monthMetrics.financialIndependencePct;

  const ilfStages = [
    { pct: 25, label: '1/4 das essenciais' },
    { pct: 50, label: 'Metade paga' },
    { pct: 75, label: '3/4 das essenciais' },
    { pct: 100, label: 'Liberdade!' },
  ];

  return (
    <div className="space-y-5">
      {/* Scrollable Tabs (Mobile-First) */}
      <div className="flex flex-nowrap overflow-x-auto no-scrollbar max-w-full rounded-xl border border-app-border bg-app-surface p-1 gap-0.5">
        {[
          { id: 'panel' as FreedomTab, label: 'Painel & ILF', icon: Compass },
          { id: 'retirement' as FreedomTab, label: 'Aposentadoria', icon: Calculator },
          { id: 'withdrawals' as FreedomTab, label: 'Retiradas (100+)', icon: TrendingDown },
          { id: 'stress' as FreedomTab, label: 'Testes de Estresse', icon: ShieldAlert },
          { id: 'milestones' as FreedomTab, label: 'Marcos', icon: Flag },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={cn(
                'inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 text-[12px] font-semibold transition-colors whitespace-nowrap',
                activeTab === t.id
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'text-app-text-muted hover:bg-app-surface-hover',
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Disclaimer */}
      <div className="flex items-center gap-2 text-[11.5px] text-app-text-subtle px-1">
        <Info className="h-3.5 w-3.5 shrink-0" />
        <span>
          As projeções usam matemática composta sobre os dados informados e <strong>não representam garantia de rentabilidade futura</strong>. A Reserva de Emergência permanece separada do patrimônio de aposentadoria.
        </span>
      </div>

      {/* TAB 1: PAINEL & ÍNDICE DE LIBERDADE FINANCEIRA */}
      {activeTab === 'panel' && (
        <div className="space-y-5">
          {/* Hero ILF Gauge Card */}
          <Card className="p-5 sm:p-6 bg-gradient-to-br from-emerald-500/10 via-app-surface to-app-surface border-emerald-500/25 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <div className="flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  Índice de Liberdade Financeira (ILF)
                  <HelpTip text="Fórmula: Renda Passiva Sustentável (média móvel conservadora de 12 meses, sem picos isolados) ÷ Despesas Essenciais × 100." />
                </div>
                <div className="mt-1 flex items-baseline gap-3">
                  <span className="text-[36px] sm:text-[44px] font-extrabold tracking-tight tabular-nums text-emerald-600 dark:text-emerald-400 leading-none">
                    {formatPercent(ilfPct, 1)}
                  </span>
                  <span className="text-[13px] text-app-text-muted">
                    das suas despesas essenciais já cobertas por renda passiva sustentável
                  </span>
                </div>
              </div>
              <div className="text-left sm:text-right text-[12px] tabular-nums shrink-0">
                <div className="text-app-text-subtle">Renda passiva sustentável</div>
                <div className="text-[16px] font-bold text-app-text">
                  {formatBRL(monthMetrics.sustainablePassiveIncome)} / mês
                </div>
                <div className="text-app-text-subtle">
                  Essenciais: {formatBRL(essentialBase)} / mês
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="h-3 w-full rounded-full bg-app-surface-hover overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-700"
                  style={{ width: `${Math.min(100, Math.max(0, ilfPct))}%` }}
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                {ilfStages.map((st) => {
                  const done = ilfPct >= st.pct;
                  return (
                    <div
                      key={st.pct}
                      className={cn(
                        'rounded-lg border px-2.5 py-1.5 flex items-center justify-between',
                        done
                          ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                          : 'border-app-border bg-app-surface-2 text-app-text-subtle',
                      )}
                    >
                      <span className="font-bold">{st.pct}%</span>
                      <span className="truncate ml-1">{st.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </Card>

          {/* Edição direta de idade e meta de independência na 1ª aba */}
          <Card className="p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-[14.5px] font-bold text-app-text">
                  Sua idade e meta de independência
                </h3>
                <p className="text-[12px] text-app-text-muted">
                  Altere aqui mesmo — a meta abaixo e o tempo estimado recalculam na hora.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleSaveProfile()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-[12px] font-semibold text-white hover:bg-emerald-500"
              >
                <Save className="h-3.5 w-3.5" />
                Salvar meta e idade
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              <div>
                <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                  Sua idade atual
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Ex.: 35"
                  value={currentAgeText}
                  onChange={(e) => {
                    if (/^\d*$/.test(e.target.value)) setCurrentAgeText(e.target.value);
                  }}
                  className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                  Idade desejada (IF)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Ex.: 55"
                  value={targetAgeText}
                  onChange={(e) => {
                    if (/^\d*$/.test(e.target.value)) setTargetAgeText(e.target.value);
                  }}
                  className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                  Renda mensal desejada
                </label>
                <CurrencyInput value={desiredIncome} onChange={setDesiredIncome} />
              </div>
              <div>
                <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                  Aporte mensal
                </label>
                <CurrencyInput value={monthlyContrib} onChange={setMonthlyContrib} />
              </div>
              <div>
                <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                  Taxa de retirada (% a.a.)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="4,0"
                  value={swrText}
                  onChange={(e) => {
                    if (/^\d*[.,]?\d*$/.test(e.target.value)) setSwrText(e.target.value);
                  }}
                  className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] tabular-nums"
                />
              </div>
            </div>

            <div className="rounded-xl border border-app-border bg-app-surface-2 px-3.5 py-2.5 text-[12px] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="text-app-text-muted leading-relaxed">
                <strong className="text-app-text">Meta p/ Independência</strong> = ({formatBRL(Math.max(0, desiredIncome - socialSecurity))}/mês × 12) ÷ {formatPercent(swrPct, 1)} a.a. ={' '}
                <strong className="text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {formatBRL(plan.requiredWealthToday)}
                </strong>
                {socialSecurity > 0 && (
                  <span className="text-app-text-subtle">
                    {' '}(já descontando {formatBRL(socialSecurity)}/mês de previdência)
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {[
                  { label: '4% a.a. (Conservador)', value: '4' },
                  { label: '6% a.a. (Moderado)', value: '6' },
                  { label: '8% a.a. (Arrojado)', value: '8' },
                ].map((preset) => {
                  const active = Math.abs(swrPct - Number(preset.value)) < 0.05;
                  return (
                    <button
                      key={preset.value}
                      type="button"
                      onClick={() => setSwrText(preset.value)}
                      className={cn(
                        'rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap',
                        active
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'border-app-border bg-app-surface text-app-text-muted hover:bg-app-surface-hover',
                      )}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </Card>

          {/* 10 Key Indicators */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
            <KpiCard
              label="Idade Atual → Alvo"
              value={`${currentAge} → ${targetAge} anos`}
              subtitle={`Faltam ${Math.max(0, targetAge - currentAge)} anos no plano`}
              icon={Compass}
              tone="info"
            />
            <KpiCard
              label="Patrimônio Líquido"
              value={formatBRL(monthMetrics.netWorth)}
              subtitle="Tudo que você tem − dívidas"
              icon={Compass}
              tone={monthMetrics.netWorth >= 0 ? 'positive' : 'negative'}
            />
            <KpiCard
              label="Patrimônio Aposentadoria"
              value={formatBRL(buckets.retirementInvestedTotal)}
              subtitle="Reserva mantida separada"
              icon={Flag}
              tone="accent"
            />
            <KpiCard
              label="Meta p/ Independência"
              value={formatBRL(plan.requiredWealthToday)}
              subtitle={`${formatBRL(Math.max(0, desiredIncome - socialSecurity))}/mês × 12 ÷ ${formatPercent(swrPct, 1)} a.a.`}
              icon={Calculator}
              tone="neutral"
            />
            <KpiCard
              label="Tempo Estimado"
              value={
                plan.estimatedIndependenceAge !== null
                  ? `${plan.estimatedIndependenceAge} anos`
                  : 'Ajustar aporte'
              }
              subtitle={
                plan.estimatedIndependenceMonth
                  ? `Previsão: ${formatMonthLabel(plan.estimatedIndependenceMonth)}`
                  : `Necessário: ${formatBRL(plan.requiredMonthlyContribution)}/mês`
              }
              icon={CheckCircle2}
              tone={plan.estimatedIndependenceAge !== null && plan.estimatedIndependenceAge <= targetAge ? 'positive' : 'warning'}
            />
          </div>

          <Card className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <ShieldCheck className="h-5 w-5 text-cyan-500 shrink-0 mt-0.5" />
              <div className="text-[12.5px] text-app-text-muted">
                Sua <strong>Reserva de Emergência</strong> atual é{' '}
                <strong className="text-app-text">{formatBRL(buckets.emergencyReserveTotal)}</strong>{' '}
                ({formatPercent(monthMetrics.emergencyReserveProgressPct, 0)} da meta de {data.settings.emergencyReserveMonths} meses) e <strong>não é contada</strong> no patrimônio de aposentadoria.
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate('/dividas?tab=reserve')}
              className="shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-3.5 py-2 text-[12px] font-semibold text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/20"
            >
              Ver Reserva
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </Card>
        </div>
      )}

      {/* TAB 2: CALCULADORA DE APOSENTADORIA */}
      {activeTab === 'retirement' && (
        <div className="space-y-4">
          <Card className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                  Patrimônio inicial (aposent.)
                </label>
                <CurrencyInput
                  value={retirementInitial}
                  onChange={(v) => setInitialWealthOverride(v)}
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                  Aporte mensal
                </label>
                <CurrencyInput value={monthlyContrib} onChange={setMonthlyContrib} />
              </div>
              <div>
                <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                  Rentabilidade nominal (% a.a.)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="Ex.: 10,0"
                  value={nominalReturnText}
                  onChange={(e) => {
                    if (/^-?\d*[.,]?\d*$/.test(e.target.value)) setNominalReturnText(e.target.value);
                  }}
                  className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                  Inflação estimada (% a.a.)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="Ex.: 4,5"
                  value={inflationText}
                  onChange={(e) => {
                    if (/^\d*[.,]?\d*$/.test(e.target.value)) setInflationText(e.target.value);
                  }}
                  className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">Idade atual</label>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Ex.: 35"
                  value={currentAgeText}
                  onChange={(e) => {
                    if (/^\d*$/.test(e.target.value)) setCurrentAgeText(e.target.value);
                  }}
                  className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">Idade desejada (IF)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Ex.: 55"
                  value={targetAgeText}
                  onChange={(e) => {
                    if (/^\d*$/.test(e.target.value)) setTargetAgeText(e.target.value);
                  }}
                  className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                  Renda mensal desejada (hoje)
                </label>
                <CurrencyInput value={desiredIncome} onChange={setDesiredIncome} />
              </div>
              <div>
                <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                  Previdência estimada (opc.)
                </label>
                <CurrencyInput value={socialSecurity} onChange={setSocialSecurity} />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="text-[12px] text-app-text-muted">
                Rentabilidade real líquida da inflação:{' '}
                <strong className="text-emerald-500 tabular-nums">
                  {formatPercent(plan.realAnnualReturnPct, 2)} a.a.
                </strong>
                {' · '}Taxa segura de retirada:{' '}
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="4,0"
                  value={swrText}
                  onChange={(e) => {
                    if (/^\d*[.,]?\d*$/.test(e.target.value)) setSwrText(e.target.value);
                  }}
                  className="w-16 rounded-lg border border-app-border bg-app-surface-2 px-2 py-0.5 text-[12px] tabular-nums"
                />{' '}
                % a.a.
              </div>
              <button
                type="button"
                onClick={() => void handleSaveProfile()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-[12px] font-semibold text-white hover:bg-emerald-500"
              >
                <Save className="h-3.5 w-3.5" />
                Salvar no meu perfil
              </button>
            </div>
          </Card>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <KpiCard
              label="Em Valores de Hoje (Real)"
              value={formatBRL(plan.projectedRealWealth)}
              subtitle={`Nominal futuro: ${formatCompactBRL(plan.projectedNominalWealth)}`}
              icon={Compass}
              tone="positive"
            />
            <KpiCard
              label="Patrimônio Necessário"
              value={formatBRL(plan.requiredWealthToday)}
              subtitle={`Atendimento da meta: ${formatPercent(plan.targetAchievedPct, 0)}`}
              icon={Flag}
              tone="info"
              progressPct={plan.targetAchievedPct}
            />
            <KpiCard
              label="Renda Mensal Potencial"
              value={formatBRL(plan.potentialMonthlyIncomeToday)}
              subtitle={`Nominal lá na frente: ${formatCompactBRL(plan.potentialMonthlyIncomeNominal)}/mês`}
              icon={Calculator}
              tone="accent"
            />
            <KpiCard
              label="Aporte Necessário"
              value={formatBRL(plan.requiredMonthlyContribution)}
              subtitle={
                plan.estimatedIndependenceAge
                  ? `Com aporte atual: IF aos ${plan.estimatedIndependenceAge} anos`
                  : 'Aumente o aporte para atingir a meta'
              }
              icon={CheckCircle2}
              tone={monthlyContrib >= plan.requiredMonthlyContribution ? 'positive' : 'warning'}
            />
          </div>

          <Card>
            <CardHeader
              title="Acumulação nominal vs. poder de compra real"
              subtitle="Veja claramente o valor de hoje (descontada a inflação) comparado à sua meta."
            />
            <div className="h-[300px] px-3 pb-4">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={plan.timeline}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis dataKey="age" tick={{ fill: axisColor, fontSize: 11 }} tickFormatter={(a) => `${a}a`} />
                  <YAxis tick={{ fill: axisColor, fontSize: 11 }} tickFormatter={(v) => formatCompactBRL(v)} width={66} />
                  <Tooltip
                    formatter={(v: number) => formatBRL(v)}
                    labelFormatter={(a) => `${a} anos`}
                    contentStyle={{
                      backgroundColor: theme === 'dark' ? '#11192a' : '#ffffff',
                      borderColor: theme === 'dark' ? '#1e293b' : '#e2e8f0',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <ReferenceLine
                    y={plan.requiredWealthToday}
                    stroke="#F59E0B"
                    strokeDasharray="5 5"
                    label={{ value: 'Meta (hoje)', fill: '#F59E0B', fontSize: 10 }}
                  />
                  <Area type="monotone" dataKey="nominalBalance" name="Nominal futuro" stroke="#94a3b8" fill="#94a3b8" fillOpacity={0.12} />
                  <Area type="monotone" dataKey="realBalance" name="Poder de compra (hoje)" stroke="#10B981" fill="#10B981" fillOpacity={0.28} />
                  <Area type="monotone" dataKey="totalContributed" name="Total aportado" stroke="#38BDF8" fill="#38BDF8" fillOpacity={0.12} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      )}

      {/* TAB 3: SIMULADOR DE RETIRADAS (USUFRUTO ATÉ 100+ ANOS) */}
      {activeTab === 'withdrawals' && (
        <div className="space-y-4">
          <Card className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div>
              <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                Patrimônio acumulado
              </label>
              <CurrencyInput
                value={withdrawStartWealthOverride ?? Math.max(plan.projectedRealWealth, retirementInitial)}
                onChange={(v) => setWithdrawStartWealthOverride(v)}
              />
            </div>
            <div>
              <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                Retirada mensal inicial (hoje)
              </label>
              <CurrencyInput value={withdrawMonthly} onChange={setWithdrawMonthly} />
            </div>
            <div>
              <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                Taxa percentual anual (%)
              </label>
              <input
                type="text"
                inputMode="decimal"
                placeholder="4,0"
                value={withdrawPctText}
                onChange={(e) => {
                  if (/^\d*[.,]?\d*$/.test(e.target.value)) setWithdrawPctText(e.target.value);
                }}
                className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                Horizonte até quantos anos?
              </label>
              <select
                value={horizonAge}
                onChange={(e) => setHorizonAge(Number(e.target.value))}
                className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px]"
              >
                <option value={95}>95 anos</option>
                <option value={100}>100 anos</option>
                <option value={105}>105 anos</option>
                <option value={110}>110 anos</option>
                <option value={115}>115 anos</option>
              </select>
            </div>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <Card className="p-4 space-y-1.5">
              <div className="text-[12px] font-semibold text-app-text-muted">1. Retirada Fixa (Nominal)</div>
              <div className="text-[20px] font-bold tabular-nums">
                {withdrawalResult.fixedNominal.depletionAge
                  ? `Esgota aos ${withdrawalResult.fixedNominal.depletionAge}a`
                  : `Sobrevive até ${horizonAge}a`}
              </div>
              <div className="text-[11.5px] text-app-text-subtle tabular-nums">
                Renda final real: {formatBRL(withdrawalResult.fixedNominal.finalMonthlyIncomeToday)}/mês
              </div>
              <div className="text-[11.5px] text-app-text-muted tabular-nums">
                Sobra (hoje): {formatBRL(withdrawalResult.fixedNominal.remainingWealthToday, false)}
              </div>
            </Card>

            <Card className="p-4 space-y-1.5 border-emerald-500/30 bg-emerald-500/5">
              <div className="text-[12px] font-semibold text-emerald-600 dark:text-emerald-400">
                2. Corrigida pela Inflação
              </div>
              <div className="text-[20px] font-bold tabular-nums">
                {withdrawalResult.inflationAdjusted.depletionAge
                  ? `Esgota aos ${withdrawalResult.inflationAdjusted.depletionAge}a`
                  : `Sustentável até ${horizonAge}a`}
              </div>
              <div className="text-[11.5px] text-app-text-subtle tabular-nums">
                Mantém {formatBRL(withdrawalResult.inflationAdjusted.initialMonthlyIncomeToday)}/mês real
              </div>
              <div className="text-[11.5px] text-app-text-muted tabular-nums">
                Sobra (hoje): {formatBRL(withdrawalResult.inflationAdjusted.remainingWealthToday, false)}
              </div>
            </Card>

            <Card className="p-4 space-y-1.5 border-sky-500/30 bg-sky-500/5">
              <div className="text-[12px] font-semibold text-sky-600 dark:text-sky-400">
                3. Percentual do Patrimônio
              </div>
              <div className="text-[20px] font-bold tabular-nums">Nunca esgota</div>
              <div className="text-[11.5px] text-app-text-subtle tabular-nums">
                Renda inicial: {formatBRL(withdrawalResult.percentage.initialMonthlyIncomeToday)}/mês
              </div>
              <div className="text-[11.5px] text-app-text-muted tabular-nums">
                Sobra (hoje): {formatBRL(withdrawalResult.percentage.remainingWealthToday, false)}
              </div>
            </Card>
          </div>

          <Card>
            <CardHeader
              title="Evolução do patrimônio em valores de hoje"
              subtitle="Comparação das 3 estratégias de usufruto até a idade horizonte escolhida."
            />
            <div className="h-[300px] px-3 pb-4">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={withdrawalResult.timeline}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis dataKey="age" tick={{ fill: axisColor, fontSize: 11 }} tickFormatter={(a) => `${a}a`} />
                  <YAxis tick={{ fill: axisColor, fontSize: 11 }} tickFormatter={(v) => formatCompactBRL(v)} width={66} />
                  <Tooltip
                    formatter={(v: number) => formatBRL(v)}
                    labelFormatter={(a) => `${a} anos`}
                    contentStyle={{
                      backgroundColor: theme === 'dark' ? '#11192a' : '#ffffff',
                      borderColor: theme === 'dark' ? '#1e293b' : '#e2e8f0',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Line type="monotone" dataKey="fixedRealBalance" name="Fixa nominal" stroke="#94a3b8" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="inflationRealBalance" name="Corrigida inflação" stroke="#10B981" strokeWidth={2.5} dot={false} />
                  <Line type="monotone" dataKey="percentageRealBalance" name="Percentual" stroke="#38BDF8" strokeWidth={2.5} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      )}

      {/* TAB 4: 7 TESTES DE ESTRESSE */}
      {activeTab === 'stress' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[12.5px] text-app-text-muted">
              Veja como 7 situações adversas reais impactam o seu plano de independência financeira.
            </p>
            <div className="inline-flex rounded-xl border border-app-border bg-app-surface p-1 gap-0.5">
              {(['moderate', 'severe'] as const).map((sev) => (
                <button
                  key={sev}
                  type="button"
                  onClick={() => setStressSeverity(sev)}
                  className={cn(
                    'rounded-lg px-3 py-1.5 text-[12px] font-semibold transition-colors',
                    stressSeverity === sev
                      ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                      : 'text-app-text-muted hover:bg-app-surface-hover',
                  )}
                >
                  {sev === 'moderate' ? 'Choque Moderado' : 'Choque Severo'}
                </button>
              ))}
            </div>
          </div>

          <Card>
            <CardHeader
              title="Comparativo de patrimônio real final (em valores de hoje)"
              subtitle={`Referência (cenário base): ${formatBRL(plan.projectedRealWealth)}`}
            />
            <div className="h-[260px] px-3 pb-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[
                    { name: 'Base', value: plan.projectedRealWealth },
                    ...stressResults.slice(0, 5).map((s) => ({
                      name: s.title.split(' ')[0],
                      value: s.projectedRealWealth,
                    })),
                  ]}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: axisColor, fontSize: 11 }} />
                  <YAxis tick={{ fill: axisColor, fontSize: 11 }} tickFormatter={(v) => formatCompactBRL(v)} width={66} />
                  <Tooltip formatter={(v: number) => formatBRL(v)} />
                  <Bar dataKey="value" name="Patrimônio real" fill="#10B981" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {stressResults.map((s) => (
              <Card key={s.id} className="p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <h4 className="text-[13.5px] font-bold text-app-text">{s.title}</h4>
                  <Badge
                    variant={
                      s.severity === 'high' ? 'rose' : s.severity === 'medium' ? 'amber' : 'emerald'
                    }
                    dot
                  >
                    {s.severity === 'high'
                      ? 'Impacto alto'
                      : s.severity === 'medium'
                        ? 'Moderado'
                        : 'Controlado'}
                  </Badge>
                </div>
                <p className="text-[12px] text-app-text-muted">{s.description}</p>
                <div className="pt-2 border-t border-app-border flex flex-wrap items-center justify-between gap-2 text-[12px] tabular-nums">
                  <span>
                    Saldo real: <strong>{formatBRL(s.projectedRealWealth, false)}</strong>
                  </span>
                  {s.delayYears !== null && s.delayYears > 0 && (
                    <span className="font-semibold text-rose-500">
                      +{s.delayYears} ano(s) na meta
                    </span>
                  )}
                  {s.withdrawalDepletionAge !== null && (
                    <span className="font-semibold text-rose-500">
                      Esgota aos {s.withdrawalDepletionAge}a
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-app-text-subtle">{s.impactSummary}</p>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: MARCOS PATRIMONIAIS */}
      {activeTab === 'milestones' && (
        <div className="space-y-4">
          <Card className="p-4">
            <form onSubmit={handleAddMilestone} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <div className="sm:col-span-2">
                <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                  Criar marco personalizado
                </label>
                <input
                  type="text"
                  value={newMilestoneTitle}
                  onChange={(e) => setNewMilestoneTitle(e.target.value)}
                  placeholder="Ex.: R$ 2 milhões, Casa quitada..."
                  className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px]"
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                  Valor alvo
                </label>
                <CurrencyInput value={newMilestoneTarget} onChange={setNewMilestoneTarget} />
              </div>
              <div className="flex gap-2">
                <select
                  value={newMilestonePurpose}
                  onChange={(e) => setNewMilestonePurpose(e.target.value as WealthPurpose)}
                  className="flex-1 min-w-0 rounded-xl border border-app-border bg-app-surface-2 px-2 py-2 text-[12px]"
                >
                  <option value="retirement">Aposent.</option>
                  <option value="emergency_reserve">Reserva</option>
                  <option value="goal">Objetivo</option>
                </select>
                <button
                  type="submit"
                  className="inline-flex items-center justify-center rounded-xl bg-emerald-600 px-3.5 py-2 text-[12.5px] font-semibold text-white hover:bg-emerald-500"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </form>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {milestonesProgress.map((item) => (
              <Card
                key={item.milestone.id}
                className={cn(
                  'p-4 space-y-3',
                  item.achieved && 'border-emerald-500/40 bg-emerald-500/5',
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="text-[14px] font-bold text-app-text">{item.milestone.title}</h4>
                    <div className="text-[12px] text-app-text-muted tabular-nums">
                      Meta: {formatBRL(item.milestone.targetAmount, false)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {item.achieved ? (
                      <Badge variant="emerald" dot>
                        Conquistado!
                      </Badge>
                    ) : (
                      <Badge variant="neutral">{formatPercent(item.progressPct, 0)}</Badge>
                    )}
                    {!item.milestone.isSystem && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDeleteMilestone({
                            id: item.milestone.id,
                            title: item.milestone.title,
                          })
                        }
                        className="text-app-text-subtle hover:text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="h-2 rounded-full bg-app-surface-hover overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                    style={{ width: `${item.progressPct}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[11.5px] tabular-nums text-app-text-subtle">
                  <span>Atual: {formatBRL(item.currentAmount, false)}</span>
                  <span>
                    {item.achieved
                      ? 'Objetivo alcançado'
                      : item.estimatedMonth
                        ? `Prev.: ${formatMonthLabel(item.estimatedMonth)} (${item.estimatedAge}a)`
                        : `Faltam ${formatBRL(item.remainingAmount, false)}`}
                  </span>
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDeleteMilestone)}
        title="Excluir marco"
        description={`Deseja remover o marco "${confirmDeleteMilestone?.title ?? ''}"?`}
        onConfirm={async () => {
          if (confirmDeleteMilestone) await deleteMilestone(confirmDeleteMilestone.id);
          setConfirmDeleteMilestone(null);
        }}
        onCancel={() => setConfirmDeleteMilestone(null)}
      />
    </div>
  );
}
