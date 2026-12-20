import type { WorkspaceData } from '@/domain/types';
import { formatBRL, formatPercent, roundMoney } from './money';
import {
  computeDashboardMetrics,
  computePeriodIncomeExpense,
  computeWealthBuckets,
  getCurrentMonth,
  getMonthDateRange,
  shiftMonth,
} from './accounting';
import { computeRetirementPlan } from './retirement';

export type AlertSeverity = 'critical' | 'warning' | 'info' | 'positive';

export interface FinancialAlert {
  id: string;
  title: string;
  message: string;
  severity: AlertSeverity;
  metricValue?: string;
  actionLabel?: string;
  actionRoute?: string;
}

const SEVERITY_ORDER: Record<AlertSeverity, number> = {
  critical: 0,
  warning: 1,
  info: 2,
  positive: 3,
};

/**
 * Motor objetivo de Inteligência Financeira (baseado exclusivamente nos dados reais).
 * Não emite recomendações genéricas de investimento sem fundamentação.
 */
export function generateFinancialAlerts(
  data: WorkspaceData,
  referenceMonth: string = getCurrentMonth(),
): FinancialAlert[] {
  const hasAnyData =
    data.accounts.length > 0 ||
    data.transactions.length > 0 ||
    data.investments.length > 0 ||
    data.debts.length > 0 ||
    data.monthlySnapshots.length > 0;

  if (!hasAnyData) return [];

  const alerts: FinancialAlert[] = [];
  const monthRange = getMonthDateRange(referenceMonth);
  const currentMetrics = computeDashboardMetrics(data, monthRange);
  const currentSummary = computePeriodIncomeExpense(
    data.transactions,
    data.categories,
    monthRange,
  );
  const buckets = computeWealthBuckets(data);

  // Histórico dos 3 meses anteriores
  const prevMonths = [
    shiftMonth(referenceMonth, -1),
    shiftMonth(referenceMonth, -2),
    shiftMonth(referenceMonth, -3),
  ];
  const prevSummaries = prevMonths.map((m) =>
    computePeriodIncomeExpense(data.transactions, data.categories, getMonthDateRange(m)),
  );
  const validPrev = prevSummaries.filter((s) => s.totalExpenses > 0 || s.netIncome > 0);
  const avgPrevExpenses =
    validPrev.length > 0
      ? validPrev.reduce((a, b) => a + b.totalExpenses, 0) / validPrev.length
      : 0;
  const avgPrevSavingsRate =
    validPrev.length > 0
      ? validPrev.reduce((a, b) => a + b.savingsRatePct, 0) / validPrev.length
      : 0;

  // 1. Aumento das despesas (>= +15% acima da média de 3 meses)
  if (avgPrevExpenses > 0 && currentSummary.totalExpenses > avgPrevExpenses * 1.15) {
    const pctUp = roundMoney(((currentSummary.totalExpenses - avgPrevExpenses) / avgPrevExpenses) * 100);
    alerts.push({
      id: 'expense_spike',
      title: 'Aumento nas despesas do mês',
      message: `Seus gastos de ${formatBRL(currentSummary.totalExpenses)} estão ${formatPercent(pctUp, 0)} acima da média recente (${formatBRL(avgPrevExpenses, false)}).`,
      severity: pctUp >= 30 ? 'critical' : 'warning',
      metricValue: `+${formatPercent(pctUp, 0)}`,
      actionLabel: 'Revisar extrato',
      actionRoute: '/movimentacoes',
    });
  }

  // 2. Comprometimento excessivo da renda
  if (currentSummary.netIncome > 0) {
    const ratio = (currentSummary.totalExpenses / currentSummary.netIncome) * 100;
    if (ratio >= 80) {
      alerts.push({
        id: 'high_income_commitment',
        title: ratio >= 95 ? 'Renda quase totalmente comprometida' : 'Comprometimento elevado da renda',
        message: `${formatPercent(ratio, 0)} da sua receita líquida do mês já foi consumida por despesas.`,
        severity: ratio >= 95 ? 'critical' : 'warning',
        metricValue: formatPercent(ratio, 0),
        actionLabel: 'Ver gastos',
        actionRoute: '/movimentacoes',
      });
    }
  }

  // 3. Dívidas com juros elevados (>= 2% a.m. ou CET >= 30% a.a.)
  const expensiveDebts = data.debts.filter(
    (d) =>
      d.status === 'active' &&
      d.currentBalance > 0 &&
      (d.nominalInterestRateMonthly >= 0.02 || (d.cetAnnual !== undefined && d.cetAnnual >= 0.3)),
  );
  if (expensiveDebts.length > 0) {
    const totalExpensive = expensiveDebts.reduce((a, d) => a + d.currentBalance, 0);
    const highestRate = Math.max(...expensiveDebts.map((d) => d.nominalInterestRateMonthly * 100));
    alerts.push({
      id: 'expensive_debts',
      title: 'Dívidas com juros elevados detectadas',
      message: `${expensiveDebts.length} dívida(s) somando ${formatBRL(totalExpensive)} têm juros de até ${formatPercent(highestRate, 2)} a.m. Priorizar a quitação reduz o custo total.`,
      severity: 'critical',
      metricValue: `${formatPercent(highestRate, 2)} a.m.`,
      actionLabel: 'Simular Avalanche',
      actionRoute: '/dividas?tab=strategy',
    });
  }

  // 4. Reserva de emergência insuficiente
  if (currentMetrics.emergencyReserveTarget > 0 && currentMetrics.emergencyReserveProgressPct < 100) {
    const missing = Math.max(0, currentMetrics.emergencyReserveTarget - currentMetrics.emergencyReserveTotal);
    const essentialBase =
      currentMetrics.monthlyEssentialExpenses > 0
        ? currentMetrics.monthlyEssentialExpenses
        : currentMetrics.emergencyReserveTarget / data.settings.emergencyReserveMonths;
    const monthsCovered = essentialBase > 0 ? currentMetrics.emergencyReserveTotal / essentialBase : 0;

    alerts.push({
      id: 'low_emergency_reserve',
      title: 'Reserva de emergência abaixo da meta',
      message: `Sua reserva cobre ${monthsCovered.toFixed(1)} mês(es) das despesas essenciais (meta: ${data.settings.emergencyReserveMonths} meses). Faltam ${formatBRL(missing)}.`,
      severity: monthsCovered < 1 ? 'critical' : 'warning',
      metricValue: formatPercent(currentMetrics.emergencyReserveProgressPct, 0),
      actionLabel: 'Planejar reserva',
      actionRoute: '/dividas?tab=reserve',
    });
  }

  // 5. Redução da capacidade de poupança
  if (currentSummary.netIncome > 0 && validPrev.length > 0) {
    const dropPp = avgPrevSavingsRate - currentSummary.savingsRatePct;
    if (dropPp >= 8 || currentSummary.savingsRatePct < 0) {
      alerts.push({
        id: 'savings_drop',
        title: currentSummary.savingsRatePct < 0 ? 'Capacidade de poupança negativa' : 'Queda na capacidade de poupança',
        message: `Sua taxa de poupança está em ${formatPercent(currentSummary.savingsRatePct, 1)} (média anterior: ${formatPercent(avgPrevSavingsRate, 1)}).`,
        severity: currentSummary.savingsRatePct < 0 ? 'critical' : 'warning',
        metricValue: formatPercent(currentSummary.savingsRatePct, 1),
        actionLabel: 'Ver fluxo projetado',
        actionRoute: '/movimentacoes?tab=cashflow',
      });
    }
  }

  // 6. Evolução positiva do patrimônio
  const sortedSnaps = [...data.monthlySnapshots].sort((a, b) => a.month.localeCompare(b.month));
  if (sortedSnaps.length >= 2) {
    const first = sortedSnaps[0];
    const last = sortedSnaps[sortedSnaps.length - 1];
    const delta = last.netWorth - first.netWorth;
    if (delta > 0) {
      const pctGrowth = first.netWorth > 0 ? (delta / first.netWorth) * 100 : 0;
      alerts.push({
        id: 'positive_net_worth',
        title: 'Evolução positiva do patrimônio',
        message: `Seu patrimônio líquido cresceu ${formatBRL(delta)}${pctGrowth > 0 ? ` (+${formatPercent(pctGrowth, 1)})` : ''} entre ${first.month} e ${last.month}.`,
        severity: 'positive',
        metricValue: `+${formatBRL(delta, false)}`,
        actionLabel: 'Ver marcos',
        actionRoute: '/liberdade',
      });
    }
  }

  // 7 & 8. Distância da meta de independência + aporte insuficiente para a data desejada
  const plan = computeRetirementPlan({
    initialRetirementWealth: buckets.retirementInvestedTotal,
    monthlyContribution: Math.max(0, currentSummary.investmentCapacity),
    expectedAnnualNominalReturn: data.settings.expectedAnnualNominalReturn,
    expectedAnnualInflation: data.settings.expectedAnnualInflation,
    currentAge: data.settings.currentAge,
    targetRetirementAge: Math.max(
      data.settings.currentAge + 1,
      data.settings.targetIndependenceAge,
    ),
    desiredMonthlyIncomeToday: data.settings.desiredRetirementMonthlyIncome,
    estimatedSocialSecurityToday: data.settings.estimatedSocialSecurityMonthly,
    safeWithdrawalRateAnnual: data.settings.safeWithdrawalRateAnnual,
    startMonth: referenceMonth,
  });

  if (plan.requiredWealthToday > 0) {
    const currentProgress = Math.min(
      100,
      roundMoney((buckets.retirementInvestedTotal / plan.requiredWealthToday) * 100),
    );
    alerts.push({
      id: 'fi_distance',
      title: 'Distância da meta de independência',
      message: `Seu ILF sustentável está em ${formatPercent(currentMetrics.financialIndependencePct, 1)} e seu patrimônio de aposentadoria atingiu ${formatPercent(currentProgress, 1)} da meta de ${formatBRL(plan.requiredWealthToday, false)} (em valores de hoje).`,
      severity: currentMetrics.financialIndependencePct >= 100 ? 'positive' : 'info',
      metricValue: `${formatPercent(currentMetrics.financialIndependencePct, 1)} ILF`,
      actionLabel: 'Abrir Liberdade',
      actionRoute: '/liberdade',
    });

    if (
      plan.requiredMonthlyContribution > 0 &&
      currentSummary.netIncome > 0 &&
      currentSummary.investmentCapacity < plan.requiredMonthlyContribution
    ) {
      const gap = roundMoney(plan.requiredMonthlyContribution - Math.max(0, currentSummary.investmentCapacity));
      alerts.push({
        id: 'insufficient_contribution',
        title: 'Aporte abaixo do necessário para a data desejada',
        message: `Para alcançar sua meta aos ${data.settings.targetIndependenceAge} anos, o aporte estimado é ${formatBRL(plan.requiredMonthlyContribution)}/mês (diferença de ${formatBRL(gap)}/mês frente ao saldo atual).`,
        severity: 'warning',
        metricValue: `${formatBRL(plan.requiredMonthlyContribution, false)}/mês`,
        actionLabel: 'Simular cenários',
        actionRoute: '/liberdade',
      });
    }
  }

  return alerts.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
}
