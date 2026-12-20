import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus,
  CreditCard,
  TrendingDown,
  ShieldCheck,
  Zap,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  PencilLine,
  Trash2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  AMORTIZATION_SYSTEM_LABELS,
  DEBT_TYPE_LABELS,
} from '@/domain/defaults';
import type { Debt } from '@/domain/types';
import {
  compareDebtStrategies,
  computeDashboardMetrics,
  computeEmergencyReservePlan,
  computeWealthBuckets,
  formatBRL,
  formatCompactBRL,
  formatMonthLabel,
  formatPercent,
  getCurrentMonth,
  resolvePeriodRange,
  simulateEarlyPayoff,
  simulateExtraordinaryAmortization,
} from '@/engine';
import { STORAGE_MONTHLY_RESERVE_GOAL_KEY, useAppStore } from '@/stores/useAppStore';
import { cn } from '@/utils/id';
import { Card, CardHeader } from '@/components/ui/Card';
import { KpiCard } from '@/components/ui/KpiCard';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { HelpTip } from '@/components/ui/HelpTip';
import { DebtFormModal } from './DebtFormModal';

type DebtTabId = 'debts' | 'payoff' | 'strategy' | 'reserve';

export function DebtsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as DebtTabId | null) ?? 'debts';
  const [activeTab, setActiveTab] = useState<DebtTabId>(
    ['debts', 'payoff', 'strategy', 'reserve'].includes(initialTab) ? initialTab : 'debts',
  );

  const data = useAppStore((s) => s.data);
  const theme = useAppStore((s) => s.theme);
  const deleteDebt = useAppStore((s) => s.deleteDebt);
  const payDebtInstallment = useAppStore((s) => s.payDebtInstallment);
  const applyExtraordinaryAmortization = useAppStore((s) => s.applyExtraordinaryAmortization);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const openQuickTxModal = useAppStore((s) => s.openQuickTxModal);

  const [formOpen, setFormOpen] = useState(false);
  const [editingDebt, setEditingDebt] = useState<Debt | null>(null);
  const [expandedDebtId, setExpandedDebtId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; name: string } | null>(null);

  // Payoff / Extraordinary amortization simulator state
  const activeDebts = useMemo(
    () => data.debts.filter((d) => d.status === 'active' && d.currentBalance > 0),
    [data.debts],
  );
  const [simDebtId, setSimDebtId] = useState<string>('');
  const [extraAmount, setExtraAmount] = useState(1000);
  const [amortMode, setAmortMode] = useState<'reduce_term' | 'reduce_installment'>('reduce_term');
  const [debitAccountId, setDebitAccountId] = useState<string>('');

  // Strategy comparator state
  const [extraMonthlyBudget, setExtraMonthlyBudget] = useState(500);

  // Emergency reserve state
  const buckets = useMemo(() => computeWealthBuckets(data), [data]);
  const monthMetrics = useMemo(
    () => computeDashboardMetrics(data, resolvePeriodRange('month', getCurrentMonth())),
    [data],
  );
  const defaultEssential =
    monthMetrics.monthlyEssentialExpenses > 0
      ? monthMetrics.monthlyEssentialExpenses
      : data.monthlySnapshots[data.monthlySnapshots.length - 1]?.essentialExpenses ?? 0;

  const [reserveEssentialOverride, setReserveEssentialOverride] = useState<number | null>(null);
  const [reserveContribution, setReserveContribution] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = Number(window.localStorage.getItem(STORAGE_MONTHLY_RESERVE_GOAL_KEY) ?? '');
      if (Number.isFinite(saved) && saved > 0) return saved;
    }
    return Math.max(0, monthMetrics.monthlyInvestmentCapacity);
  });
  const [reserveYieldPct, setReserveYieldPct] = useState(6.2);

  const reserveAccount = useMemo(
    () => data.accounts.find((a) => !a.archived && a.purpose === 'emergency_reserve'),
    [data.accounts],
  );

  const switchTab = (tab: DebtTabId) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  const totalDebtBalance = activeDebts.reduce((acc, d) => acc + d.currentBalance, 0);
  const avgMonthlyRate =
    totalDebtBalance > 0
      ? activeDebts.reduce((acc, d) => acc + d.nominalInterestRateMonthly * d.currentBalance, 0) /
        totalDebtBalance
      : 0;
  const totalNextInstallments = activeDebts.reduce(
    (acc, d) => acc + (d.installmentAmount ?? 0),
    0,
  );
  const operationalAccounts = useMemo(
    () => data.accounts.filter((a) => !a.archived),
    [data.accounts],
  );

  // Selected debt for simulator
  const simDebt =
    activeDebts.find((d) => d.id === simDebtId) ?? activeDebts[0] ?? null;
  const simPendingCount = simDebt
    ? Math.max(
        1,
        data.debtInstallments.filter((i) => i.debtId === simDebt.id && i.status !== 'paid').length ||
          simDebt.totalInstallments - simDebt.paidInstallments,
      )
    : 0;

  const extraSimResult = useMemo(() => {
    if (!simDebt) return null;
    return simulateExtraordinaryAmortization({
      currentBalance: simDebt.currentBalance,
      monthlyRate: simDebt.nominalInterestRateMonthly,
      remainingInstallments: simPendingCount,
      system: simDebt.amortizationSystem,
      extraPayment: extraAmount,
      mode: amortMode,
    });
  }, [simDebt, simPendingCount, extraAmount, amortMode]);

  const earlyPayoffResult = useMemo(() => {
    if (!simDebt) return null;
    return simulateEarlyPayoff({
      currentBalance: simDebt.currentBalance,
      monthlyRate: simDebt.nominalInterestRateMonthly,
      remainingInstallments: simPendingCount,
      system: simDebt.amortizationSystem,
    });
  }, [simDebt, simPendingCount]);

  // Strategy Comparison
  const strategyComparison = useMemo(
    () => compareDebtStrategies(activeDebts, extraMonthlyBudget),
    [activeDebts, extraMonthlyBudget],
  );

  // Emergency Reserve Plan (ESTRICTAMENTE separado da aposentadoria!)
  const reservePlan = useMemo(
    () =>
      computeEmergencyReservePlan({
        monthlyEssentialExpenses: reserveEssentialOverride ?? defaultEssential,
        targetMonths: data.settings.emergencyReserveMonths,
        currentReserveBalance: buckets.emergencyReserveTotal,
        monthlyContribution: reserveContribution,
        expectedAnnualYield: reserveYieldPct / 100,
      }),
    [
      reserveEssentialOverride,
      defaultEssential,
      data.settings.emergencyReserveMonths,
      buckets.emergencyReserveTotal,
      reserveContribution,
      reserveYieldPct,
    ],
  );

  const axisColor = theme === 'dark' ? '#94a3b8' : '#475569';
  const gridColor = theme === 'dark' ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.08)';

  return (
    <div className="space-y-5">
      {/* Navigation Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-nowrap overflow-x-auto no-scrollbar max-w-full rounded-xl border border-app-border bg-app-surface p-1 gap-0.5">
          {[
            { id: 'debts' as DebtTabId, label: `Minhas Dívidas (${activeDebts.length})`, icon: CreditCard },
            { id: 'payoff' as DebtTabId, label: 'Amortizar / Quitar', icon: TrendingDown },
            { id: 'strategy' as DebtTabId, label: 'Avalanche vs. Bola de Neve', icon: Zap },
            { id: 'reserve' as DebtTabId, label: 'Reserva de Emergência', icon: ShieldCheck },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => switchTab(tab.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors',
                  active
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'text-app-text-muted hover:bg-app-surface-hover hover:text-app-text',
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {activeTab !== 'reserve' && (
          <button
            type="button"
            onClick={() => {
              setEditingDebt(null);
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-[12px] font-semibold text-white hover:bg-emerald-500"
          >
            <Plus className="h-4 w-4" />
            Nova Dívida
          </button>
        )}
      </div>

      {/* TAB 1: MINHAS DÍVIDAS */}
      {activeTab === 'debts' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <KpiCard
              label="Total de Dívidas"
              value={formatBRL(totalDebtBalance)}
              subtitle={`${activeDebts.length} obrigação(ões) ativa(s)`}
              icon={CreditCard}
              tone={totalDebtBalance > 0 ? 'negative' : 'positive'}
            />
            <KpiCard
              label="Comprometimento Mensal"
              value={formatBRL(totalNextInstallments)}
              subtitle="Soma das próximas parcelas"
              icon={TrendingDown}
              tone="warning"
            />
            <KpiCard
              label="Juros Médio Ponderado"
              value={formatPercent(avgMonthlyRate * 100, 2) + ' a.m.'}
              subtitle="Quanto menor, mais barata sua dívida"
              icon={Zap}
              tone={avgMonthlyRate > 0.02 ? 'negative' : 'info'}
            />
            <KpiCard
              label="Reserva de Emergência"
              value={formatPercent(reservePlan.progressPct, 0)}
              subtitle={`${formatBRL(reservePlan.currentReserveBalance, false)} de ${formatBRL(reservePlan.targetAmount, false)}`}
              icon={ShieldCheck}
              tone="accent"
              progressPct={reservePlan.progressPct}
            />
          </div>

          {data.debts.length === 0 ? (
            <EmptyState
              icon={CreditCard}
              title="Nenhuma dívida cadastrada"
              description="Se você possui empréstimos, financiamentos ou parcelamentos, cadastre aqui para descobrir quanto paga de juros e como quitar mais rápido."
              action={
                <button
                  type="button"
                  onClick={() => {
                    setEditingDebt(null);
                    setFormOpen(true);
                  }}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-emerald-500"
                >
                  Cadastrar dívida
                </button>
              }
            />
          ) : (
            <div className="space-y-3">
              {data.debts.map((debt) => {
                const installments = data.debtInstallments
                  .filter((i) => i.debtId === debt.id)
                  .sort((a, b) => a.installmentNumber - b.installmentNumber);
                const paidPct =
                  debt.originalAmount > 0
                    ? Math.min(
                        100,
                        Math.max(
                          0,
                          ((debt.originalAmount - debt.currentBalance) / debt.originalAmount) * 100,
                        ),
                      )
                    : 0;
                const isExpanded = expandedDebtId === debt.id;

                return (
                  <Card key={debt.id} className="overflow-hidden">
                    <div className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-[15px] font-bold text-app-text">{debt.name}</h3>
                          <Badge variant={debt.status === 'paid_off' ? 'emerald' : 'amber'}>
                            {debt.status === 'paid_off' ? 'Quitada' : DEBT_TYPE_LABELS[debt.type]}
                          </Badge>
                          <Badge variant="neutral">
                            {AMORTIZATION_SYSTEM_LABELS[debt.amortizationSystem]}
                          </Badge>
                        </div>
                        <div className="text-[12px] text-app-text-muted tabular-nums">
                          {debt.creditor} · Juros{' '}
                          <strong>{formatPercent(debt.nominalInterestRateMonthly * 100, 2)} a.m.</strong>
                          {debt.cetAnnual !== undefined && (
                            <> · CET {formatPercent(debt.cetAnnual * 100, 1)} a.a.</>
                          )}
                        </div>
                        <div className="pt-1 max-w-md">
                          <div className="flex justify-between text-[11px] text-app-text-subtle mb-1 tabular-nums">
                            <span>Progresso pago: {formatPercent(paidPct, 0)}</span>
                            <span>
                              Original: {formatBRL(debt.originalAmount, false)}
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-app-surface-hover overflow-hidden">
                            <div
                              className="h-full rounded-full bg-emerald-500 transition-all"
                              style={{ width: `${paidPct}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-4 shrink-0">
                        <div className="text-left md:text-right">
                          <div className="text-[11px] text-app-text-subtle">Saldo devedor</div>
                          <div className="text-[20px] font-bold tabular-nums text-rose-500">
                            {formatBRL(debt.currentBalance)}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setExpandedDebtId(isExpanded ? null : debt.id)}
                            className="inline-flex items-center gap-1 rounded-xl border border-app-border px-3 py-2 text-[12px] font-medium hover:bg-app-surface-hover"
                          >
                            Parcelas ({installments.length})
                            {isExpanded ? (
                              <ChevronUp className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingDebt(debt);
                              setFormOpen(true);
                            }}
                            title="Editar"
                            className="rounded-xl border border-app-border p-2 text-app-text-muted hover:bg-app-surface-hover hover:text-app-text"
                          >
                            <PencilLine className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete({ id: debt.id, name: debt.name })}
                            title="Excluir"
                            className="rounded-xl border border-app-border p-2 text-app-text-muted hover:bg-rose-500/12 hover:text-rose-500"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="border-t border-app-border bg-app-surface-2/40 overflow-x-auto max-h-[340px] overflow-y-auto">
                        <table className="w-full text-left text-[12px]">
                          <thead className="sticky top-0 bg-app-surface-2 text-[10.5px] uppercase tracking-wider text-app-text-subtle border-b border-app-border">
                            <tr>
                              <th className="px-4 py-2.5">#</th>
                              <th className="px-4 py-2.5">Vencimento</th>
                              <th className="px-4 py-2.5 text-right">Amortização</th>
                              <th className="px-4 py-2.5 text-right">Juros</th>
                              <th className="px-4 py-2.5 text-right">Total</th>
                              <th className="px-4 py-2.5 text-right">Saldo após</th>
                              <th className="px-4 py-2.5 text-right">Status / Ação</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-app-border">
                            {installments.map((inst) => (
                              <tr key={inst.id} className="hover:bg-app-surface-hover/50">
                                <td className="px-4 py-2 tabular-nums">
                                  {inst.isExtraordinary ? (
                                    <Badge variant="emerald">Extra</Badge>
                                  ) : (
                                    inst.installmentNumber
                                  )}
                                </td>
                                <td className="px-4 py-2 tabular-nums text-app-text-muted">
                                  {inst.dueDate.split('-').reverse().join('/')}
                                </td>
                                <td className="px-4 py-2 text-right tabular-nums">
                                  {formatBRL(inst.principalAmount)}
                                </td>
                                <td className="px-4 py-2 text-right tabular-nums text-rose-500">
                                  {formatBRL(inst.interestAmount)}
                                </td>
                                <td className="px-4 py-2 text-right font-semibold tabular-nums">
                                  {formatBRL(inst.totalAmount)}
                                </td>
                                <td className="px-4 py-2 text-right tabular-nums text-app-text-muted">
                                  {formatBRL(inst.remainingBalanceAfter)}
                                </td>
                                <td className="px-4 py-2 text-right whitespace-nowrap">
                                  {inst.status === 'paid' ? (
                                    <Badge variant="emerald" dot>
                                      Paga
                                    </Badge>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void payDebtInstallment({
                                          installmentId: inst.id,
                                          accountId: debt.linkedAccountId ?? operationalAccounts[0]?.id,
                                        })
                                      }
                                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
                                    >
                                      <CheckCircle2 className="h-3 w-3" />
                                      Pagar
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: QUITAÇÃO & AMORTIZAÇÃO EXTRAORDINÁRIA */}
      {activeTab === 'payoff' && (
        <div className="space-y-4">
          {!simDebt ? (
            <EmptyState
              icon={TrendingDown}
              title="Cadastre uma dívida para simular"
              description="Aqui você descobre quanto economiza pagando um valor extra ou quitando tudo hoje."
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <Card>
                <CardHeader
                  title="Simular pagamento extra"
                  subtitle="Veja o impacto real antes de enviar dinheiro para o banco."
                />
                <div className="px-5 pb-5 space-y-4">
                  <div>
                    <label className="block text-[12px] font-medium text-app-text-muted mb-1">
                      Escolha a dívida
                    </label>
                    <select
                      value={simDebt.id}
                      onChange={(e) => setSimDebtId(e.target.value)}
                      className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px]"
                    >
                      {activeDebts.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} — Saldo: {formatBRL(d.currentBalance)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[12px] font-medium text-app-text-muted mb-1">
                      Quanto você quer adiantar agora?
                    </label>
                    <CurrencyInput value={extraAmount} onChange={setExtraAmount} />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setAmortMode('reduce_term')}
                      className={cn(
                        'rounded-xl border p-3 text-left transition-colors',
                        amortMode === 'reduce_term'
                          ? 'border-emerald-500 bg-emerald-500/12'
                          : 'border-app-border hover:bg-app-surface-hover',
                      )}
                    >
                      <div className="text-[12.5px] font-semibold">Reduzir prazo</div>
                      <div className="text-[11px] text-app-text-muted">
                        Economiza mais juros e termina antes
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAmortMode('reduce_installment')}
                      className={cn(
                        'rounded-xl border p-3 text-left transition-colors',
                        amortMode === 'reduce_installment'
                          ? 'border-emerald-500 bg-emerald-500/12'
                          : 'border-app-border hover:bg-app-surface-hover',
                      )}
                    >
                      <div className="text-[12.5px] font-semibold">Reduzir parcela</div>
                      <div className="text-[11px] text-app-text-muted">
                        Alivia o orçamento de todo mês
                      </div>
                    </button>
                  </div>

                  {extraSimResult && (
                    <div className="grid grid-cols-2 gap-3 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3.5 text-[12px]">
                      <div>
                        <div className="text-app-text-subtle">Juros economizados</div>
                        <div className="text-[18px] font-bold tabular-nums text-emerald-500">
                          {formatBRL(extraSimResult.interestSaved)}
                        </div>
                      </div>
                      <div>
                        <div className="text-app-text-subtle">
                          {amortMode === 'reduce_term' ? 'Meses eliminados' : 'Nova parcela'}
                        </div>
                        <div className="text-[18px] font-bold tabular-nums text-app-text">
                          {amortMode === 'reduce_term'
                            ? `${extraSimResult.monthsSaved} mês(es)`
                            : formatBRL(extraSimResult.newNextInstallment)}
                        </div>
                      </div>
                      <div>
                        <div className="text-app-text-subtle">Novo saldo devedor</div>
                        <div className="font-semibold tabular-nums">
                          {formatBRL(extraSimResult.newBalanceAfterExtra)}
                        </div>
                      </div>
                      <div>
                        <div className="text-app-text-subtle">Prazo restante</div>
                        <div className="font-semibold tabular-nums">
                          {extraSimResult.originalRemainingMonths} → {extraSimResult.newRemainingMonths} m
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="space-y-2 pt-2 border-t border-app-border">
                    <label className="block text-[11.5px] text-app-text-muted">
                      Debitar de qual conta ao registrar?
                    </label>
                    <select
                      value={debitAccountId || simDebt.linkedAccountId || operationalAccounts[0]?.id || ''}
                      onChange={(e) => setDebitAccountId(e.target.value)}
                      className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[12.5px]"
                    >
                      <option value="">Apenas abater a dívida (sem lançar saída)</option>
                      {operationalAccounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={extraAmount <= 0}
                      onClick={() =>
                        void applyExtraordinaryAmortization({
                          debtId: simDebt.id,
                          extraAmount,
                          mode: amortMode,
                          accountId:
                            debitAccountId || simDebt.linkedAccountId || operationalAccounts[0]?.id,
                        })
                      }
                      className="w-full rounded-xl bg-emerald-600 py-2.5 text-[13px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
                    >
                      Aplicar amortização real na dívida
                    </button>
                  </div>
                </div>
              </Card>

              {earlyPayoffResult && (
                <Card>
                  <CardHeader
                    title="E se você quitasse tudo hoje?"
                    subtitle="Comparação entre pagar até o fim ou quitar pelo saldo devedor atual."
                  />
                  <div className="px-5 pb-5 space-y-4">
                    <div className="rounded-xl border border-app-border bg-app-surface-2 p-4 space-y-3">
                      <div className="flex justify-between text-[13px]">
                        <span className="text-app-text-muted">Pagando normal até o final</span>
                        <strong className="tabular-nums text-rose-500">
                          {formatBRL(earlyPayoffResult.remainingScheduledTotal)}
                        </strong>
                      </div>
                      <div className="flex justify-between text-[13px]">
                        <span className="text-app-text-muted">Quitando tudo hoje</span>
                        <strong className="tabular-nums text-app-text">
                          {formatBRL(earlyPayoffResult.immediatePayoffAmount)}
                        </strong>
                      </div>
                      <div className="pt-2 border-t border-app-border flex items-center justify-between">
                        <span className="text-[13px] font-semibold text-emerald-500">
                          Economia total em juros
                        </span>
                        <span className="text-[20px] font-bold tabular-nums text-emerald-500">
                          {formatBRL(earlyPayoffResult.totalInterestSaved)}
                        </span>
                      </div>
                      <div className="text-[11.5px] text-app-text-subtle">
                        Isso equivale a {formatPercent(earlyPayoffResult.savingsPct, 1)} de desconto sobre o total futuro contratado.
                      </div>
                    </div>
                  </div>
                </Card>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: AVALANCHE vs BOLA DE NEVE */}
      {activeTab === 'strategy' && (
        <div className="space-y-4">
          <Card className="p-4 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-[14px] font-semibold flex items-center">
                Compare qual método funciona melhor para você
                <HelpTip text="Avalanche: foca nos juros mais altos (economiza mais dinheiro). Bola de Neve: foca na menor dívida primeiro (dá vitórias rápidas e motivação)." />
              </h3>
              <p className="text-[12px] text-app-text-muted">
                Informe quanto a mais você consegue pagar por mês além das parcelas mínimas.
              </p>
            </div>
            <div className="w-full sm:w-56">
              <label className="block text-[11px] font-medium text-app-text-muted mb-1">
                Valor extra mensal
              </label>
              <CurrencyInput value={extraMonthlyBudget} onChange={setExtraMonthlyBudget} />
            </div>
          </Card>

          {activeDebts.length === 0 ? (
            <EmptyState
              icon={Zap}
              title="Você está livre de dívidas!"
              description="Cadastre dívidas ativas para comparar Avalanche vs. Bola de Neve."
            />
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <Card className="p-4 space-y-2">
                  <div className="text-[12px] font-medium text-app-text-muted">Pagando só o mínimo</div>
                  <div className="text-[22px] font-bold tabular-nums">
                    {strategyComparison.baseline.monthsToPayoff} meses
                  </div>
                  <div className="text-[12px] text-rose-500 tabular-nums">
                    Juros totais: {formatBRL(strategyComparison.baseline.totalInterest)}
                  </div>
                </Card>

                <Card className="p-4 space-y-2 border-emerald-500/35 bg-emerald-500/5">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-semibold text-emerald-600 dark:text-emerald-400">
                      Avalanche (maior juros)
                    </span>
                    <Badge variant="emerald">Mais barato</Badge>
                  </div>
                  <div className="text-[22px] font-bold tabular-nums">
                    {strategyComparison.avalanche.monthsToPayoff} meses
                  </div>
                  <div className="text-[12px] text-emerald-600 dark:text-emerald-400 tabular-nums font-medium">
                    Economiza {formatBRL(strategyComparison.avalanche.interestSavedVsBaseline)} · -{strategyComparison.avalanche.monthsSavedVsBaseline}m
                  </div>
                </Card>

                <Card className="p-4 space-y-2 border-sky-500/30 bg-sky-500/5">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-semibold text-sky-600 dark:text-sky-400">
                      Bola de Neve (menor saldo)
                    </span>
                    <Badge variant="sky">Alívio rápido</Badge>
                  </div>
                  <div className="text-[22px] font-bold tabular-nums">
                    {strategyComparison.snowball.monthsToPayoff} meses
                  </div>
                  <div className="text-[12px] text-sky-600 dark:text-sky-400 tabular-nums font-medium">
                    Economiza {formatBRL(strategyComparison.snowball.interestSavedVsBaseline)} · -{strategyComparison.snowball.monthsSavedVsBaseline}m
                  </div>
                </Card>
              </div>

              <Card>
                <CardHeader
                  title="Evolução do saldo devedor mês a mês"
                  subtitle="Compare a velocidade de queda da dívida em cada estratégia."
                />
                <div className="h-[290px] px-3 pb-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={strategyComparison.timeline}>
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
                        formatter={(val: number) => formatBRL(val)}
                        labelFormatter={(m) => `Mês ${m}`}
                        contentStyle={{
                          backgroundColor: theme === 'dark' ? '#11192a' : '#ffffff',
                          borderColor: theme === 'dark' ? '#1e293b' : '#e2e8f0',
                          borderRadius: '12px',
                          fontSize: '12px',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Line
                        type="monotone"
                        dataKey="baseline"
                        name="Sem extra"
                        stroke="#94a3b8"
                        strokeWidth={2}
                        strokeDasharray="4 4"
                        dot={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="avalanche"
                        name="Avalanche"
                        stroke="#10B981"
                        strokeWidth={2.5}
                        dot={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="snowball"
                        name="Bola de Neve"
                        stroke="#38BDF8"
                        strokeWidth={2.5}
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </>
          )}
        </div>
      )}

      {/* TAB 4: RESERVA DE EMERGÊNCIA */}
      {activeTab === 'reserve' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/8 px-4 py-3 text-[12.5px] text-cyan-800 dark:text-cyan-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="h-5 w-5 shrink-0 text-cyan-500 mt-0.5" />
              <span>
                <strong>Separação garantida:</strong> este cálculo considera apenas o dinheiro marcado como <strong>Reserva de Emergência</strong> ({formatBRL(buckets.emergencyReserveTotal)}). Seus investimentos de aposentadoria ({formatBRL(buckets.retirementInvestedTotal)}) e outros objetivos ({formatBRL(buckets.goalInvestedTotal)}) permanecem separados.
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                openQuickTxModal({
                  defaultType: 'transfer',
                  defaultDestinationAccountId: reserveAccount?.id,
                  defaultDescription: 'Aporte na Reserva de Emergência',
                })
              }
              className="shrink-0 rounded-xl bg-cyan-600 hover:bg-cyan-500 px-3.5 py-2 text-[12px] font-semibold text-white transition-colors"
            >
              Guardar na Reserva (Poupança) agora
            </button>
          </div>

          {defaultEssential === 0 && reserveEssentialOverride === null && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-[12.5px] text-amber-800 dark:text-amber-200">
              <strong>Ainda não sabe seu custo fixo? Tudo bem!</strong> Conforme você registrar seus gastos essenciais em <strong>Movimentações</strong>, a meta de 3/6/12 meses é calculada automaticamente. Enquanto isso, você já pode simular um valor abaixo e começar guardando qualquer quantia (nem que seja na Poupança).
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <KpiCard
              label="Meta da Reserva"
              value={formatBRL(reservePlan.targetAmount)}
              subtitle={`${data.settings.emergencyReserveMonths} meses de gastos essenciais`}
              icon={ShieldCheck}
              tone="info"
            />
            <KpiCard
              label="Já Guardado na Reserva"
              value={formatBRL(reservePlan.currentReserveBalance)}
              subtitle={`${reservePlan.monthsCovered} mês(es) protegido(s)`}
              icon={CheckCircle2}
              tone="accent"
              progressPct={reservePlan.progressPct}
            />
            <KpiCard
              label="Quanto Ainda Falta"
              value={formatBRL(reservePlan.remainingAmount)}
              subtitle={
                reservePlan.remainingAmount <= 0
                  ? 'Meta concluída!'
                  : `Sugestão p/ 12 meses: ${formatBRL(reservePlan.suggestedMonthlyFor12Months)}/mês`
              }
              icon={TrendingDown}
              tone={reservePlan.remainingAmount <= 0 ? 'positive' : 'warning'}
            />
            <KpiCard
              label="Tempo Estimado"
              value={
                reservePlan.monthsToTarget === null
                  ? '—'
                  : reservePlan.monthsToTarget === 0
                    ? 'Concluída!'
                    : `${reservePlan.monthsToTarget} meses`
              }
              subtitle={
                reservePlan.estimatedCompletionMonth
                  ? `Previsão: ${formatMonthLabel(reservePlan.estimatedCompletionMonth)}`
                  : 'Informe um aporte mensal acima'
              }
              icon={Zap}
              tone={reservePlan.monthsToTarget === 0 ? 'positive' : 'neutral'}
            />
          </div>

          <Card>
            <CardHeader
              title="Ajuste seu plano de tranquilidade"
              subtitle="Simule diferentes aportes e escolha quantos meses deseja ter protegidos."
            />
            <div className="px-5 pb-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-[12px] font-medium text-app-text-muted mb-1">
                  Gasto mensal essencial
                </label>
                <CurrencyInput
                  value={reserveEssentialOverride ?? defaultEssential}
                  onChange={(v) => setReserveEssentialOverride(v)}
                />
                {reserveEssentialOverride !== null && (
                  <button
                    type="button"
                    onClick={() => setReserveEssentialOverride(null)}
                    className="mt-1 text-[11px] text-emerald-500 hover:underline"
                  >
                    Voltar ao valor real ({formatBRL(defaultEssential, false)})
                  </button>
                )}
              </div>

              <div>
                <label className="block text-[12px] font-medium text-app-text-muted mb-1">
                  Meses de proteção
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {([3, 6, 12] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => void updateSettings({ emergencyReserveMonths: m })}
                      className={cn(
                        'rounded-xl border py-2 text-[12.5px] font-semibold transition-colors',
                        data.settings.emergencyReserveMonths === m
                          ? 'border-cyan-500 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                          : 'border-app-border hover:bg-app-surface-hover',
                      )}
                    >
                      {m}m
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-medium text-app-text-muted mb-1">
                  Aporte mensal na reserva
                </label>
                <CurrencyInput value={reserveContribution} onChange={setReserveContribution} />
              </div>

              <div>
                <label className="block text-[12px] font-medium text-app-text-muted mb-1">
                  Rendimento estimado (% a.a.)
                  <HelpTip text="Ex.: rendimento líquido de liquidez diária (CDI / Tesouro Selic). Deixe 0% para um cálculo conservador." />
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  value={reserveYieldPct}
                  onChange={(e) => setReserveYieldPct(Number(e.target.value))}
                  className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] tabular-nums"
                />
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {[
                    { label: 'Poupança (~6,2%)', rate: 6.2 },
                    { label: 'Selic / CDB (~10%)', rate: 10 },
                    { label: '0%', rate: 0 },
                  ].map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => setReserveYieldPct(chip.rate)}
                      className={cn(
                        'rounded-md border px-1.5 py-0.5 text-[10.5px] font-medium transition-colors',
                        Math.abs(reserveYieldPct - chip.rate) < 0.05
                          ? 'border-cyan-500 bg-cyan-500/15 text-cyan-600 dark:text-cyan-300'
                          : 'border-app-border text-app-text-subtle hover:bg-app-surface-hover',
                      )}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

      <DebtFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        editingDebt={editingDebt}
      />

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Excluir dívida"
        description={`Tem certeza de que deseja remover "${confirmDelete?.name ?? ''}" e todo o seu cronograma de parcelas?`}
        onConfirm={async () => {
          if (confirmDelete) await deleteDebt(confirmDelete.id);
          setConfirmDelete(null);
        }}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
