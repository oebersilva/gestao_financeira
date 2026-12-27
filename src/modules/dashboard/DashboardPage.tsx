import { useMemo, useState } from 'react';
import {
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  CreditCard,
  CalendarClock,
  Landmark,
  PiggyBank,
  Sparkles,
  TrendingUp,
  Compass,
  History,
  FlaskConical,
  Plus,
  Info,
  ArrowRight,
  ShieldCheck,
  Sparkles as SparklesIcon,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  buildExpenseDistribution,
  buildHistoricalSeries,
  computeDashboardMetrics,
  computeRecurrenceDrafts,
  formatBRL,
  formatCompactBRL,
  formatPercent,
  generateFinancialAlerts,
  getCurrentMonth,
  listMonthsInRange,
  monthOfDate,
  resolvePeriodRange,
  shiftMonth,
} from '@/engine';
import { useAppStore } from '@/stores/useAppStore';
import { KpiCard } from '@/components/ui/KpiCard';
import { Card, CardHeader } from '@/components/ui/Card';
import { PeriodFilterBar } from '@/components/ui/PeriodFilterBar';
import { EmptyState } from '@/components/ui/EmptyState';
import { Badge } from '@/components/ui/Badge';
import { MonthlySnapshotModal } from '@/modules/transactions/MonthlySnapshotModal';
import { QuickOnboardingModal } from '@/modules/onboarding/QuickOnboardingModal';
import { HelpTip } from '@/components/ui/HelpTip';
import { useNavigate } from 'react-router-dom';

function ChartTooltipBRL({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{
    name: string;
    value: number;
    color?: string;
    payload?: { color?: string };
  }>;
  label?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border border-app-border bg-app-surface/95 backdrop-blur-md px-3.5 py-2.5 shadow-xl text-[12px]">
      {label && <div className="font-semibold text-app-text mb-1.5">{label}</div>}
      <div className="space-y-1">
        {payload.map((entry) => (
          <div key={entry.name} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-app-text-muted">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.payload?.color ?? entry.color ?? '#10B981' }}
              />
              {entry.name}
            </span>
            <strong className="tabular-nums text-app-text">
              {formatBRL(Number(entry.value ?? 0))}
            </strong>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DashboardPage() {
  const navigate = useNavigate();
  const [snapshotModalOpen, setSnapshotModalOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);

  const data = useAppStore((s) => s.data);
  const workspaceMode = useAppStore((s) => s.workspaceMode);
  const setWorkspaceMode = useAppStore((s) => s.setWorkspaceMode);
  const periodPreset = useAppStore((s) => s.periodPreset);
  const referenceMonth = useAppStore((s) => s.referenceMonth);
  const customRange = useAppStore((s) => s.customRange);
  const setPeriodPreset = useAppStore((s) => s.setPeriodPreset);
  const setCustomRange = useAppStore((s) => s.setCustomRange);
  const openQuickTxModal = useAppStore((s) => s.openQuickTxModal);
  const generateMonthRecurrences = useAppStore((s) => s.generateMonthRecurrences);
  const theme = useAppStore((s) => s.theme);

  const range = useMemo(
    () => resolvePeriodRange(periodPreset, referenceMonth, customRange),
    [periodPreset, referenceMonth, customRange],
  );

  const metrics = useMemo(() => computeDashboardMetrics(data, range), [data, range]);
  const series = useMemo(() => buildHistoricalSeries(data, range), [data, range]);
  // Quando o usuário está no filtro "Mês", mostra os últimos 6 meses nos gráficos de evolução
  // para que áreas/linhas sempre apareçam atualizadas com a trajetória real das contas.
  const evolutionSeries = useMemo(() => {
    if (listMonthsInRange(range).length > 1) return series;
    const endMonth = monthOfDate(range.endDate);
    const startMonth = shiftMonth(endMonth, -5);
    return buildHistoricalSeries(data, {
      startDate: `${startMonth}-01`,
      endDate: range.endDate,
    });
  }, [data, range, series]);
  const expenseDist = useMemo(
    () => buildExpenseDistribution(data.transactions, data.categories, range),
    [data.transactions, data.categories, range],
  );
  const alerts = useMemo(() => generateFinancialAlerts(data), [data]);

  const hasAnyData =
    data.accounts.length > 0 ||
    data.transactions.length > 0 ||
    data.monthlySnapshots.length > 0;

  const currentMonth = getCurrentMonth();
  const pendingRecurrenceCount = useMemo(
    () => computeRecurrenceDrafts(data.recurrences, data.transactions, currentMonth).length,
    [data.recurrences, data.transactions, currentMonth],
  );
  const reserveAccount = useMemo(
    () => data.accounts.find((a) => !a.archived && a.purpose === 'emergency_reserve'),
    [data.accounts],
  );
  const hasAnyExpense = useMemo(
    () => data.transactions.some((t) => t.type === 'expense' && t.status !== 'cancelled'),
    [data.transactions],
  );

  // Jornada prática: indica 1 próximo passo claro em linguagem simples
  const nextStep = useMemo(() => {
    if (!hasAnyData) {
      return {
        title: 'Configure seu ponto de partida em 1 minuto',
        description:
          'Informe apenas seu saldo atual (mesmo negativo), sua idade, renda e meta de reserva. Nós organizamos tudo automaticamente para você.',
        cta: 'Começar configuração rápida',
        onClick: () => setOnboardingOpen(true),
        tone: 'emerald' as const,
      };
    }
    if (metrics.availableBalance < 0 && !hasAnyExpense) {
      return {
        title: 'Vamos sair do vermelho passo a passo',
        description: `Sua conta está em ${formatBRL(metrics.availableBalance)}. Sem julgamento: comece anotando seus gastos do mês para enxergar para onde o dinheiro está indo.`,
        cta: 'Registrar primeiro gasto',
        onClick: () => openQuickTxModal({ defaultType: 'expense' }),
        tone: 'amber' as const,
      };
    }
    if (!hasAnyExpense) {
      return {
        title: 'Anote seus gastos para descobrir seu custo fixo',
        description:
          'Você ainda não registrou despesas. Anotando cada gasto do dia a dia, o app calcula sozinho quanto você precisa por mês e qual deve ser sua Reserva.',
        cta: 'Registrar primeiro gasto',
        onClick: () => openQuickTxModal({ defaultType: 'expense' }),
        tone: 'cyan' as const,
      };
    }
    if (metrics.emergencyReserveTarget > 0 && metrics.emergencyReserveProgressPct < 100) {
      return {
        title: 'Fortaleça sua Reserva de Emergência',
        description: `Você já protegeu ${formatPercent(metrics.emergencyReserveProgressPct, 0)} da sua meta de ${data.settings.emergencyReserveMonths} meses. Faltam ${formatBRL(Math.max(0, metrics.emergencyReserveTarget - metrics.emergencyReserveTotal))}.`,
        cta: 'Ver plano da reserva',
        onClick: () => navigate('/dividas?tab=reserve'),
        tone: 'cyan' as const,
      };
    }
    if (metrics.totalDebts > 0) {
      return {
        title: 'Elimine juros e acelere sua liberdade',
        description: `Você tem ${formatBRL(metrics.totalDebts)} em dívidas ativas. Compare Avalanche vs. Bola de Neve para quitar mais rápido.`,
        cta: 'Planejar quitação',
        onClick: () => navigate('/dividas?tab=strategy'),
        tone: 'amber' as const,
      };
    }
    return {
      title: 'Continue construindo patrimônio e renda passiva',
      description: `Sua capacidade atual é de ${formatBRL(metrics.monthlyInvestmentCapacity)} no período. Mantenha constância nos aportes para avançar na liberdade financeira.`,
      cta: 'Guardar na Reserva',
      onClick: () =>
        openQuickTxModal({
          defaultType: 'transfer',
          defaultDestinationAccountId: reserveAccount?.id,
          defaultDescription: 'Aporte na Reserva de Emergência',
        }),
      tone: 'emerald' as const,
    };
  }, [
    hasAnyData,
    hasAnyExpense,
    metrics,
    data.settings.emergencyReserveMonths,
    navigate,
    openQuickTxModal,
    reserveAccount?.id,
  ]);

  const axisColor = theme === 'dark' ? '#94a3b8' : '#475569';
  const gridColor = theme === 'dark' ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.08)';

  const periodSuffix =
    metrics.monthsCoveredInRange === 1
      ? 'no mês'
      : `em ${metrics.monthsCoveredInRange} meses`;

  return (
    <div className="space-y-5">
      {/* Header Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <p className="text-[12.5px] text-app-text-muted">
            Período analisado:{' '}
            <strong className="text-app-text tabular-nums">
              {range.startDate.split('-').reverse().join('/')}
            </strong>{' '}
            até{' '}
            <strong className="text-app-text tabular-nums">
              {range.endDate.split('-').reverse().join('/')}
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <PeriodFilterBar
            preset={periodPreset}
            customRange={customRange}
            onPresetChange={setPeriodPreset}
            onCustomRangeChange={setCustomRange}
          />
          <button
            type="button"
            onClick={() => setSnapshotModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-app-border bg-app-surface px-3 py-2 text-[12px] font-medium text-app-text hover:bg-app-surface-hover transition-colors"
          >
            <History className="h-3.5 w-3.5 text-emerald-500" />
            Histórico Patrimonial
          </button>
        </div>
      </div>

      {/* Clean Real Workspace Onboarding */}
      {!hasAnyData && (
        <EmptyState
          icon={Compass}
          title="Bem-vindo! Vamos organizar seu dinheiro de forma simples"
          description="Você pode começar em 1 minuto com nosso guia rápido ou explorar exemplos prontos no Modo Demonstração."
          action={
            <>
              <button
                type="button"
                onClick={() => setOnboardingOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-emerald-500"
              >
                <SparklesIcon className="h-4 w-4" />
                Configurar em 1 minuto
              </button>
              <button
                type="button"
                onClick={() => navigate('/movimentacoes?tab=accounts')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-app-border bg-app-surface px-4 py-2 text-[12.5px] font-medium hover:bg-app-surface-hover"
              >
                <Plus className="h-4 w-4" />
                Criar conta manualmente
              </button>
              {workspaceMode === 'real' && (
                <button
                  type="button"
                  onClick={() => void setWorkspaceMode('demo')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2 text-[12.5px] font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-500/20"
                >
                  <FlaskConical className="h-4 w-4" />
                  Ver exemplo pronto
                </button>
              )}
            </>
          }
        />
      )}

      {/* Barra de Ações Rápidas (quando já existe conta configurada) */}
      {hasAnyData && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <button
            type="button"
            onClick={() => openQuickTxModal({ defaultType: 'expense' })}
            className="flex items-center justify-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-[12.5px] font-semibold text-rose-600 dark:text-rose-300 hover:bg-rose-500/20 transition-colors"
          >
            <ArrowUpRight className="h-4 w-4 shrink-0" />
            <span>Registrar Gasto</span>
          </button>
          <button
            type="button"
            onClick={() => openQuickTxModal({ defaultType: 'income' })}
            className="flex items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-[12.5px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition-colors"
          >
            <ArrowDownLeft className="h-4 w-4 shrink-0" />
            <span>Registrar Receita</span>
          </button>
          <button
            type="button"
            onClick={() =>
              openQuickTxModal({
                defaultType: 'transfer',
                defaultDestinationAccountId: reserveAccount?.id,
                defaultDescription: 'Aporte na Reserva de Emergência',
              })
            }
            className="flex items-center justify-center gap-2 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3.5 py-2.5 text-[12.5px] font-semibold text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/20 transition-colors"
          >
            <PiggyBank className="h-4 w-4 shrink-0" />
            <span>Guardar na Reserva</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/movimentacoes?tab=accounts')}
            className="flex items-center justify-center gap-2 rounded-xl border border-app-border bg-app-surface px-3.5 py-2.5 text-[12.5px] font-semibold text-app-text hover:bg-app-surface-hover transition-colors"
          >
            <Wallet className="h-4 w-4 shrink-0 text-sky-500" />
            <span>Ajustar Saldos</span>
          </button>
        </div>
      )}

      {/* Aviso amigável se houver renda/despesa fixa ainda não lançada no mês atual */}
      {hasAnyData && pendingRecurrenceCount > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-[12.5px] text-amber-800 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              Você tem <strong>{pendingRecurrenceCount} lançamento(s) fixo(s)</strong> (como sua renda mensal) pendente(s) de aparecer neste mês ({currentMonth}).
            </span>
          </div>
          <button
            type="button"
            onClick={() => void generateMonthRecurrences(currentMonth)}
            className="shrink-0 rounded-lg bg-amber-500 px-3 py-1.5 text-[12px] font-semibold text-slate-950 hover:bg-amber-400 transition-colors"
          >
            Lançar agora no mês atual
          </button>
        </div>
      )}

      {/* Card "Seu Próximo Passo" (Clareza prática para qualquer usuário) */}
      {hasAnyData && (
        <Card className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-emerald-500/20 bg-gradient-to-r from-emerald-500/8 via-app-surface to-app-surface">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-500">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Seu próximo passo
                <HelpTip text="Recomendação objetiva baseada na ordem financeira saudável: organizar o caixa → reserva de emergência → eliminar dívidas caras → investir para liberdade." />
              </div>
              <div className="text-[14px] font-semibold text-app-text">{nextStep.title}</div>
              <p className="text-[12px] text-app-text-muted">{nextStep.description}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={nextStep.onClick}
            className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-[12px] font-semibold text-white hover:bg-emerald-500 transition-colors"
          >
            {nextStep.cta}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </Card>
      )}

      {/* Accounting Integrity Notice when transfers/card payments were excluded */}
      {(metrics.excludedTransfersCount > 0 || metrics.excludedCardPaymentsCount > 0) && (
        <div className="flex items-center gap-2 rounded-xl border border-sky-500/20 bg-sky-500/8 px-3.5 py-2 text-[12px] text-sky-800 dark:text-sky-200">
          <Info className="h-4 w-4 shrink-0 text-sky-500" />
          <span>
            Integridade contábil ativa:{' '}
            {metrics.excludedTransfersCount > 0 && (
              <strong>{metrics.excludedTransfersCount} transferência(s) própria(s)</strong>
            )}
            {metrics.excludedTransfersCount > 0 && metrics.excludedCardPaymentsCount > 0 && ' e '}
            {metrics.excludedCardPaymentsCount > 0 && (
              <strong>{metrics.excludedCardPaymentsCount} pagamento(s) de fatura</strong>
            )}{' '}
            não foram contabilizados como receita ou despesa.
          </span>
        </div>
      )}

      {/* 10 Primary KPIs */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <KpiCard
          label="Saldo Disponível"
          value={formatBRL(metrics.availableBalance)}
          subtitle="Contas operacionais (liquidez diária)"
          icon={Wallet}
          tone={metrics.availableBalance >= 0 ? 'info' : 'negative'}
        />
        <KpiCard
          label="Receita Líquida"
          value={formatBRL(metrics.monthlyNetIncome)}
          subtitle={`Bruta ${formatBRL(metrics.monthlyGrossIncome, false)} · Imp./Prov. ${formatBRL(metrics.monthlyTaxesAndProvisions, false)} (${periodSuffix})`}
          icon={ArrowDownLeft}
          tone="positive"
        />
        <KpiCard
          label="Despesas"
          value={formatBRL(metrics.monthlyExpenses)}
          subtitle={
            metrics.monthlyCardExpenses > 0
              ? `Essenciais ${formatBRL(metrics.monthlyEssentialExpenses, false)} · Cartões ${formatBRL(metrics.monthlyCardExpenses, false)}`
              : metrics.openCreditCardInvoices > 0
                ? `Essenciais ${formatBRL(metrics.monthlyEssentialExpenses, false)} · +${formatBRL(metrics.openCreditCardInvoices, false)} em faturas abertas`
                : `Essenciais ${formatBRL(metrics.monthlyEssentialExpenses, false)} · Outras ${formatBRL(metrics.monthlyNonEssentialExpenses, false)}`
          }
          icon={ArrowUpRight}
          tone="negative"
        />
        <KpiCard
          label="Total de Dívidas"
          value={formatBRL(metrics.totalDebts)}
          subtitle={
            metrics.totalDebts > 0
              ? 'Saldo devedor consolidado'
              : 'Sem dívidas ativas registradas'
          }
          icon={CreditCard}
          tone={metrics.totalDebts > 0 ? 'warning' : 'positive'}
        />
        <KpiCard
          label="Compromissos Futuros"
          value={formatBRL(metrics.futureCommitments)}
          subtitle={`Faturas abertas: ${formatBRL(metrics.openCreditCardInvoices, false)} · A receber: ${formatBRL(metrics.pendingReceivables, false)}`}
          icon={CalendarClock}
          tone={metrics.futureCommitments > 0 ? 'warning' : 'neutral'}
        />

        <KpiCard
          label="Patrimônio Líquido"
          value={formatBRL(metrics.netWorth)}
          subtitle="Operacional + Investido − Dívidas"
          icon={Landmark}
          tone={metrics.netWorth >= 0 ? 'positive' : 'negative'}
        />
        <KpiCard
          label="Patrimônio Investido"
          value={formatBRL(metrics.investedTotal)}
          subtitle={`Apos. ${formatCompactBRL(metrics.retirementInvestedTotal)} · Res. ${formatCompactBRL(metrics.emergencyReserveTotal)} · Obj. ${formatCompactBRL(metrics.goalInvestedTotal)}`}
          icon={PiggyBank}
          tone="accent"
        />
        <KpiCard
          label="Renda Passiva"
          value={formatBRL(metrics.passiveIncome)}
          subtitle={`Sustentável (média): ${formatBRL(metrics.sustainablePassiveIncome)}/mês`}
          icon={Sparkles}
          tone="positive"
        />
        <KpiCard
          label="Capacidade de Investimento"
          value={formatBRL(metrics.monthlyInvestmentCapacity)}
          subtitle={`Taxa de poupança: ${formatPercent(metrics.savingsRatePct)} ${periodSuffix}`}
          icon={TrendingUp}
          tone={metrics.monthlyInvestmentCapacity >= 0 ? 'positive' : 'negative'}
        />
        <KpiCard
          label="Independência Financeira"
          value={formatPercent(metrics.financialIndependencePct)}
          subtitle={`Reserva: ${formatPercent(metrics.emergencyReserveProgressPct)} da meta (${data.settings.emergencyReserveMonths}m)`}
          icon={Compass}
          tone="positive"
          progressPct={metrics.financialIndependencePct}
        />
      </section>

      {/* Wealth Purpose Segregation Strip */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[12px] font-semibold text-app-text">
              Separação Patrimonial por Finalidade
            </div>
            <div className="text-[11px] text-app-text-subtle">
              A Reserva de Emergência e os Objetivos de curto/médio prazo ficam isolados do patrimônio de Aposentadoria.
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[12px] tabular-nums">
            <Badge variant="cyan" dot>
              Reserva: <strong>{formatBRL(metrics.emergencyReserveTotal)}</strong>
            </Badge>
            <Badge variant="emerald" dot>
              Aposentadoria: <strong>{formatBRL(metrics.retirementInvestedTotal)}</strong>
            </Badge>
            <Badge variant="violet" dot>
              Outros Objetivos: <strong>{formatBRL(metrics.goalInvestedTotal)}</strong>
            </Badge>
          </div>
        </div>
      </Card>

      {/* Painel de Inteligência Financeira (alertas objetivos baseados nos dados reais) */}
      {alerts.length > 0 && (
        <Card className="p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-[14px] font-semibold text-app-text">
                Painel de Inteligência Financeira
              </h3>
              <p className="text-[11.5px] text-app-text-muted">
                Sinais objetivos calculados a partir dos seus dados reais (sem recomendações genéricas).
              </p>
            </div>
            <Badge variant="neutral">{alerts.length} análise(s)</Badge>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {alerts.slice(0, 6).map((al) => (
              <div
                key={al.id}
                className="rounded-xl border border-app-border bg-app-surface-2 p-3 flex flex-col justify-between gap-2"
              >
                <div className="space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[12.5px] font-semibold text-app-text leading-snug">
                      {al.title}
                    </span>
                    <Badge
                      variant={
                        al.severity === 'critical'
                          ? 'rose'
                          : al.severity === 'warning'
                            ? 'amber'
                            : al.severity === 'positive'
                              ? 'emerald'
                              : 'sky'
                      }
                      dot
                    >
                      {al.metricValue ??
                        (al.severity === 'critical'
                          ? 'Atenção'
                          : al.severity === 'positive'
                            ? 'Positivo'
                            : 'Info')}
                    </Badge>
                  </div>
                  <p className="text-[11.5px] leading-relaxed text-app-text-muted">{al.message}</p>
                </div>
                {al.actionLabel && al.actionRoute && (
                  <button
                    type="button"
                    onClick={() => navigate(al.actionRoute!)}
                    className="self-start text-[11.5px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
                  >
                    {al.actionLabel}
                    <ArrowRight className="h-3 w-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* 6 Interactive Charts */}
      <section className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Chart 1: Receitas vs Despesas */}
        <Card>
          <CardHeader
            title="Receitas vs. Despesas"
            subtitle="Receita líquida comparada às despesas em conta e no cartão de crédito (sem duplicar pagamento de fatura)"
          />
          <div className="h-[260px] px-3 pb-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={series}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: axisColor, fontSize: 11 }} tickFormatter={(v) => formatCompactBRL(v)} axisLine={false} tickLine={false} width={66} />
                <Tooltip content={<ChartTooltipBRL />} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="netIncome" name="Receita líquida" fill="#10B981" radius={[5, 5, 0, 0]} />
                <Bar dataKey="nonCardExpenses" name="Despesas (conta/PIX)" stackId="expenses" fill="#F43F5E" radius={[0, 0, 0, 0]} />
                <Bar dataKey="cardExpenses" name="Cartão de crédito" stackId="expenses" fill="#F59E0B" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Chart 2: Evolução Patrimonial */}
        <Card>
          <CardHeader
            title="Evolução Patrimonial"
            subtitle="Patrimônio líquido mensal (Ativos operacionais + Investidos − Dívidas)"
          />
          <div className="h-[260px] px-3 pb-4">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={evolutionSeries}>
                <defs>
                  <linearGradient id="nwGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: axisColor, fontSize: 11 }} tickFormatter={(v) => formatCompactBRL(v)} axisLine={false} tickLine={false} width={66} />
                <Tooltip content={<ChartTooltipBRL />} />
                <Area
                  type="monotone"
                  dataKey="netWorth"
                  name="Patrimônio líquido"
                  stroke="#10B981"
                  strokeWidth={2.5}
                  dot={{ r: 3.5 }}
                  fill="url(#nwGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Chart 3: Evolução das Dívidas */}
        <Card>
          <CardHeader
            title="Evolução das Dívidas"
            subtitle="Saldo devedor de empréstimos e faturas de cartão em aberto ao longo dos meses"
          />
          <div className="h-[260px] px-3 pb-4">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={evolutionSeries}>
                <defs>
                  <linearGradient id="debtGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#F43F5E" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#F43F5E" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: axisColor, fontSize: 11 }} tickFormatter={(v) => formatCompactBRL(v)} axisLine={false} tickLine={false} width={66} />
                <Tooltip content={<ChartTooltipBRL />} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Area
                  type="monotone"
                  dataKey="totalDebtBalance"
                  name="Saldo devedor"
                  stroke="#F43F5E"
                  strokeWidth={2.2}
                  dot={{ r: 3.5 }}
                  fill="url(#debtGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="openCardInvoices"
                  name="Faturas em aberto"
                  stroke="#F59E0B"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  fill="#F59E0B"
                  fillOpacity={0.18}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Chart 4: Distribuição dos Gastos */}
        <Card>
          <CardHeader
            title="Distribuição dos Gastos"
            subtitle="Participação de cada categoria nas despesas do período (incluindo cartão de crédito)"
          />
          {expenseDist.length === 0 ? (
            <div className="h-[260px] flex flex-col items-center justify-center gap-2 text-center text-[12.5px] text-app-text-subtle px-5 pb-4">
              <span>Nenhuma despesa paga no período selecionado.</span>
              {metrics.futureCommitments > 0 && (
                <>
                  <span className="text-[12px] text-amber-600 dark:text-amber-300">
                    Você tem <strong>{formatBRL(metrics.futureCommitments)}</strong> em compromissos futuros / contas a pagar.
                  </span>
                  <button
                    type="button"
                    onClick={() => navigate('/movimentacoes?tab=payables')}
                    className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-[11.5px] font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-500/20"
                  >
                    Ver Contas a Pagar
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center px-4 pb-5 min-h-[260px]">
              <div className="h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={expenseDist}
                      dataKey="amount"
                      nameKey="name"
                      innerRadius={56}
                      outerRadius={86}
                      paddingAngle={2}
                      stroke="none"
                    >
                      {expenseDist.map((entry) => (
                        <Cell key={entry.categoryId} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<ChartTooltipBRL />} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
                {expenseDist.map((item) => (
                  <div key={item.categoryId} className="flex items-center justify-between gap-2 text-[12px]">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="truncate text-app-text">{item.name}</span>
                      {item.isEssential && (
                        <span className="hidden sm:inline text-[9.5px] uppercase font-semibold text-app-text-subtle">
                          Ess.
                        </span>
                      )}
                    </div>
                    <div className="text-right tabular-nums shrink-0">
                      <span className="font-semibold text-app-text">
                        {formatBRL(item.amount, false)}
                      </span>
                      <span className="ml-1.5 text-[11px] text-app-text-subtle">
                        {formatPercent(item.percentage, 0)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>

        {/* Chart 5: Evolução dos Investimentos (stacked por finalidade) */}
        <Card>
          <CardHeader
            title="Evolução dos Investimentos"
            subtitle="Empilhado por finalidade: Aposentadoria, Reserva de Emergência e Outros Objetivos"
          />
          <div className="h-[260px] px-3 pb-4">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={evolutionSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: axisColor, fontSize: 11 }} tickFormatter={(v) => formatCompactBRL(v)} axisLine={false} tickLine={false} width={66} />
                <Tooltip content={<ChartTooltipBRL />} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Area
                  type="monotone"
                  stackId="1"
                  dataKey="retirementInvestedTotal"
                  name="Aposentadoria"
                  stroke="#10B981"
                  fill="#10B981"
                  fillOpacity={0.35}
                />
                <Area
                  type="monotone"
                  stackId="1"
                  dataKey="emergencyReserveTotal"
                  name="Reserva Emergência"
                  stroke="#06B6D4"
                  fill="#06B6D4"
                  fillOpacity={0.35}
                />
                <Area
                  type="monotone"
                  stackId="1"
                  dataKey="goalInvestedTotal"
                  name="Outros Objetivos"
                  stroke="#8B5CF6"
                  fill="#8B5CF6"
                  fillOpacity={0.35}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Chart 6: Evolução da Renda Passiva */}
        <Card>
          <CardHeader
            title="Evolução da Renda Passiva"
            subtitle="Rendimentos mensais recebidos frente ao custo das despesas essenciais"
          />
          <div className="h-[260px] px-3 pb-4">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={evolutionSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: axisColor, fontSize: 11 }} tickFormatter={(v) => formatCompactBRL(v)} axisLine={false} tickLine={false} width={66} />
                <Tooltip content={<ChartTooltipBRL />} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="passiveIncome" name="Renda passiva" fill="#22C55E" radius={[5, 5, 0, 0]} />
                <Line
                  type="monotone"
                  dataKey="essentialExpenses"
                  name="Despesas essenciais"
                  stroke="#F59E0B"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </section>

      <MonthlySnapshotModal
        open={snapshotModalOpen}
        onClose={() => setSnapshotModalOpen(false)}
      />
      <QuickOnboardingModal
        open={onboardingOpen}
        onClose={() => setOnboardingOpen(false)}
      />
    </div>
  );
}
