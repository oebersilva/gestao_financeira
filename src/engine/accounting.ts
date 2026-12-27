import type {
  Account,
  Category,
  DateRange,
  InvestmentMovement,
  MonthlySnapshot,
  Recurrence,
  Transaction,
  WorkspaceData,
} from '@/domain/types';
import {
  Decimal,
  addMoney,
  divMoney,
  roundMoney,
  subMoney,
  sumMoney,
  toDecimal,
} from './money';

import { computeTotalOpenCardLiability } from './creditCard';

export function monthOfDate(isoDate: string): string {
  return isoDate.slice(0, 7);
}

export function getCurrentIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentMonth(): string {
  return getCurrentIsoDate().slice(0, 7);
}

export function getMonthDateRange(month: string): DateRange {
  const [yStr, mStr] = month.split('-');
  const year = Number(yStr);
  const monthIdx = Number(mStr); // 1..12
  const lastDay = new Date(year, monthIdx, 0).getDate();
  return {
    startDate: `${month}-01`,
    endDate: `${month}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function listMonthsInRange(range: DateRange): string[] {
  const startMonth = monthOfDate(range.startDate);
  const endMonth = monthOfDate(range.endDate);
  const months: string[] = [];
  const [sy, sm] = startMonth.split('-').map(Number);
  const [ey, em] = endMonth.split('-').map(Number);
  let y = sy;
  let m = sm;
  while (y < ey || (y === ey && m <= em)) {
    months.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    if (months.length > 240) break; // safety guard (20 anos)
  }
  return months;
}

export function shiftMonth(month: string, deltaMonths: number): string {
  const [y, m] = month.split('-').map(Number);
  const date = new Date(y, m - 1 + deltaMonths, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function isInRange(date: string, range: DateRange): boolean {
  return date >= range.startDate && date <= range.endDate;
}

function computeOpenCardInvoiceKeys(transactions: ReadonlyArray<Transaction>): Set<string> {
  const expensesByKey = new Map<string, Decimal>();
  const paymentsByKey = new Map<string, Decimal>();

  for (const tx of transactions) {
    if (tx.status === 'cancelled' || !tx.creditCardId) continue;
    const month = tx.invoiceMonth ?? tx.competenceMonth ?? monthOfDate(tx.date);
    const key = `${tx.creditCardId}::${month}`;
    if (tx.type === 'expense') {
      expensesByKey.set(key, addMoney(expensesByKey.get(key) ?? 0, tx.amount));
    } else if (tx.type === 'card_payment' && tx.status === 'paid') {
      paymentsByKey.set(key, addMoney(paymentsByKey.get(key) ?? 0, tx.amount));
    }
  }

  const openKeys = new Set<string>();
  for (const [key, exp] of expensesByKey.entries()) {
    const paid = paymentsByKey.get(key) ?? new Decimal(0);
    if (subMoney(exp, paid).gt(0.01)) {
      openKeys.add(key);
    }
  }
  return openKeys;
}

function isCardExpenseInRange(
  tx: Transaction,
  range: DateRange,
  openInvoiceKeys?: ReadonlySet<string>,
  includeAllOpenInCurrentMonth = false,
): boolean {
  if (isInRange(tx.date, range)) return true;
  const startMonth = monthOfDate(range.startDate);
  const endMonth = monthOfDate(range.endDate);
  const effInvoiceMonth = tx.invoiceMonth ?? tx.competenceMonth;
  if (effInvoiceMonth && effInvoiceMonth >= startMonth && effInvoiceMonth <= endMonth) {
    return true;
  }

  if (endMonth === getCurrentMonth() && tx.creditCardId) {
    const key = `${tx.creditCardId}::${effInvoiceMonth ?? monthOfDate(tx.date)}`;
    const isOpen = openInvoiceKeys ? openInvoiceKeys.has(key) : true;
    if (isOpen) {
      // Fatura aberta do próximo ciclo (mês seguinte) entra na visão do mês atual
      if (effInvoiceMonth === shiftMonth(endMonth, 1)) {
        return true;
      }
      // Fatura resumida futura já lançada manualmente
      if (
        effInvoiceMonth &&
        effInvoiceMonth > endMonth &&
        (tx.tags?.includes('fatura_resumida') ||
          tx.id.startsWith('tx-card-summary-') ||
          tx.description.toLowerCase().includes('fatura'))
      ) {
        return true;
      }
      // Na visão consolidada do mês atual, inclui qualquer fatura em aberto (ex.: mês anterior não pago)
      if (includeAllOpenInCurrentMonth) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Calcula o saldo efetivamente realizado (pago) de uma conta até uma data opcional.
 * - Transferências debitam conta de origem e creditam conta de destino (sem entrar em receita/despesa).
 * - Pagamentos de fatura (card_payment) debitam a conta pagadora (sem duplicar despesa de cartão).
 */
export function computeAccountBalance(
  account: Account,
  transactions: ReadonlyArray<Transaction>,
  upToDate?: string,
  investmentMovements?: ReadonlyArray<InvestmentMovement>,
): number {
  let balance = toDecimal(account.initialBalance);

  for (const tx of transactions) {
    if (tx.status !== 'paid') continue;
    const effectiveDate = tx.paidAt ?? tx.date;
    if (upToDate && effectiveDate > upToDate) continue;

    if (tx.type === 'income' && tx.accountId === account.id) {
      balance = addMoney(balance, tx.amount);
    } else if (tx.type === 'expense' && !tx.creditCardId && tx.accountId === account.id) {
      // Compras no cartão debitam a conta corrente apenas no pagamento da fatura (`card_payment`)
      balance = subMoney(balance, tx.amount);
    } else if (tx.type === 'card_payment' && tx.accountId === account.id) {
      balance = subMoney(balance, tx.amount);
    } else if (tx.type === 'transfer') {
      if (tx.accountId === account.id) {
        balance = subMoney(balance, tx.amount);
      }
      if (tx.destinationAccountId === account.id) {
        balance = addMoney(balance, tx.amount);
      }
    }
  }

  // Neutralidade patrimonial: aportes debitam caixa e resgates creditam caixa sem inflar receita/despesa
  if (investmentMovements) {
    for (const mov of investmentMovements) {
      if (mov.linkedAccountId !== account.id || mov.linkedTransactionId) continue;
      if (upToDate && mov.date > upToDate) continue;
      if (mov.type === 'contribution') {
        balance = subMoney(balance, addMoney(mov.grossAmount, mov.feeAmount));
      } else if (mov.type === 'redemption') {
        balance = addMoney(balance, mov.netAmount);
      }
    }
  }

  return roundMoney(balance);
}

/**
 * Calcula o saldo projetado (incluindo lançamentos pendentes e agendados).
 */
export function computeAccountProjectedBalance(
  account: Account,
  transactions: ReadonlyArray<Transaction>,
  upToDate?: string,
  investmentMovements?: ReadonlyArray<InvestmentMovement>,
): number {
  let balance = toDecimal(account.initialBalance);

  for (const tx of transactions) {
    if (tx.status === 'cancelled') continue;
    const effectiveDate = tx.dueDate ?? tx.date;
    if (upToDate && effectiveDate > upToDate) continue;

    if (tx.type === 'income' && tx.accountId === account.id) {
      balance = addMoney(balance, tx.amount);
    } else if (tx.type === 'expense' && !tx.creditCardId && tx.accountId === account.id) {
      // Compras no cartão debitam a conta corrente apenas no pagamento da fatura (`card_payment`)
      balance = subMoney(balance, tx.amount);
    } else if (tx.type === 'card_payment' && tx.accountId === account.id) {
      balance = subMoney(balance, tx.amount);
    } else if (tx.type === 'transfer') {
      if (tx.accountId === account.id) {
        balance = subMoney(balance, tx.amount);
      }
      if (tx.destinationAccountId === account.id) {
        balance = addMoney(balance, tx.amount);
      }
    }
  }

  if (investmentMovements) {
    for (const mov of investmentMovements) {
      if (mov.linkedAccountId !== account.id || mov.linkedTransactionId) continue;
      if (upToDate && mov.date > upToDate) continue;
      if (mov.type === 'contribution') {
        balance = subMoney(balance, addMoney(mov.grossAmount, mov.feeAmount));
      } else if (mov.type === 'redemption') {
        balance = addMoney(balance, mov.netAmount);
      }
    }
  }

  return roundMoney(balance);
}

export interface PeriodIncomeExpenseSummary {
  grossIncome: number;
  incomeTaxes: number;
  incomeProvisions: number;
  expenseTaxes: number;
  expenseProvisions: number;
  totalTaxesAndProvisions: number;
  netIncome: number;
  essentialExpenses: number;
  nonEssentialExpenses: number;
  cardExpenses: number;
  totalExpenses: number;
  passiveIncome: number;
  investmentCapacity: number;
  savingsRatePct: number;
  pendingPayables: number;
  pendingReceivables: number;
  /** Contagem apenas informativa de transferências/pagamentos de fatura excluídos dos totais */
  excludedTransfersCount: number;
  excludedCardPaymentsCount: number;
}

/**
 * Consolida receitas e despesas de um período respeitando regras contábeis estritas:
 * 1. Transferências entre contas próprias NÃO entram como receita ou despesa.
 * 2. Pagamentos de fatura de cartão (card_payment) NÃO duplicam despesas.
 * 3. Lançamentos cancelados são ignorados.
 * 4. Diferencia renda bruta, impostos, provisões e renda líquida disponível.
 */
export function computePeriodIncomeExpense(
  transactions: ReadonlyArray<Transaction>,
  categories: ReadonlyArray<Category>,
  range: DateRange,
  options?: { includePending?: boolean; includeAllOpenCardInvoices?: boolean },
): PeriodIncomeExpenseSummary {
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const includePending = options?.includePending ?? false;
  const openInvoiceKeys = computeOpenCardInvoiceKeys(transactions);
  const includeAllOpen =
    options?.includeAllOpenCardInvoices ??
    (monthOfDate(range.startDate) === monthOfDate(range.endDate) &&
      monthOfDate(range.endDate) === getCurrentMonth());

  let grossIncome = new Decimal(0);
  let incomeTaxes = new Decimal(0);
  let incomeProvisions = new Decimal(0);
  let expenseTaxes = new Decimal(0);
  let expenseProvisions = new Decimal(0);
  let netIncome = new Decimal(0);
  let essentialExpenses = new Decimal(0);
  let nonEssentialExpenses = new Decimal(0);
  let cardExpenses = new Decimal(0);
  let passiveIncome = new Decimal(0);
  let pendingPayables = new Decimal(0);
  let pendingReceivables = new Decimal(0);
  let excludedTransfersCount = 0;
  let excludedCardPaymentsCount = 0;

  for (const tx of transactions) {
    if (tx.status === 'cancelled') continue;

    if (tx.type === 'transfer') {
      if (isInRange(tx.date, range)) excludedTransfersCount += 1;
      continue;
    }
    if (tx.type === 'card_payment') {
      if (isInRange(tx.date, range)) excludedCardPaymentsCount += 1;
      continue;
    }

    const isCardExpense = tx.type === 'expense' && Boolean(tx.creditCardId);
    if (isCardExpense) {
      if (!isCardExpenseInRange(tx, range, openInvoiceKeys, includeAllOpen)) continue;
    } else {
      if (!isInRange(tx.date, range)) continue;
    }

    if (!isCardExpense && (tx.status === 'pending' || tx.status === 'scheduled')) {
      if (tx.type === 'expense') pendingPayables = addMoney(pendingPayables, tx.amount);
      if (tx.type === 'income') pendingReceivables = addMoney(pendingReceivables, tx.amount);
      if (!includePending) continue;
    }

    const category = tx.categoryId ? categoryMap.get(tx.categoryId) : undefined;

    if (tx.type === 'income') {
      const txTax = toDecimal(tx.taxAmount ?? 0);
      const txProv = toDecimal(tx.provisionAmount ?? 0);
      const txNet = toDecimal(tx.amount);
      const txGross =
        tx.grossAmount !== undefined && tx.grossAmount > 0
          ? toDecimal(tx.grossAmount)
          : addMoney(addMoney(txNet, txTax), txProv);

      grossIncome = addMoney(grossIncome, txGross);
      incomeTaxes = addMoney(incomeTaxes, txTax);
      incomeProvisions = addMoney(incomeProvisions, txProv);
      netIncome = addMoney(netIncome, txNet);

      if (category?.incomeSubtype === 'yield') {
        passiveIncome = addMoney(passiveIncome, txNet);
      }
    } else if (tx.type === 'expense') {
      const amount = toDecimal(tx.amount);
      if (isCardExpense) {
        cardExpenses = addMoney(cardExpenses, amount);
      }
      if (category?.isEssential) {
        essentialExpenses = addMoney(essentialExpenses, amount);
      } else {
        nonEssentialExpenses = addMoney(nonEssentialExpenses, amount);
      }
      if (category?.isTax) {
        expenseTaxes = addMoney(expenseTaxes, amount);
      }
      if (category?.isProvision) {
        expenseProvisions = addMoney(expenseProvisions, amount);
      }
    }
  }

  const totalTaxesAndProvisions = sumMoney([
    incomeTaxes,
    incomeProvisions,
    expenseTaxes,
    expenseProvisions,
  ]);
  const totalExpenses = addMoney(essentialExpenses, nonEssentialExpenses);
  const investmentCapacity = subMoney(netIncome, totalExpenses);
  const savingsRatePct = netIncome.gt(0)
    ? divMoney(investmentCapacity, netIncome).times(100).toDecimalPlaces(1).toNumber()
    : 0;

  return {
    grossIncome: roundMoney(grossIncome),
    incomeTaxes: roundMoney(incomeTaxes),
    incomeProvisions: roundMoney(incomeProvisions),
    expenseTaxes: roundMoney(expenseTaxes),
    expenseProvisions: roundMoney(expenseProvisions),
    totalTaxesAndProvisions: roundMoney(totalTaxesAndProvisions),
    netIncome: roundMoney(netIncome),
    essentialExpenses: roundMoney(essentialExpenses),
    nonEssentialExpenses: roundMoney(nonEssentialExpenses),
    cardExpenses: roundMoney(cardExpenses),
    totalExpenses: roundMoney(totalExpenses),
    passiveIncome: roundMoney(passiveIncome),
    investmentCapacity: roundMoney(investmentCapacity),
    savingsRatePct,
    pendingPayables: roundMoney(pendingPayables),
    pendingReceivables: roundMoney(pendingReceivables),
    excludedTransfersCount,
    excludedCardPaymentsCount,
  };
}

/**
 * Calcula a renda passiva mensal sustentável olhando os últimos 12 meses até `referenceMonth`.
 * Proteção contra distorções:
 * - Um rendimento excepcional de um único mês NÃO é extrapolado como renda recorrente.
 * - Aplica teto estatístico (máximo de 2x a mediana dos meses positivos) sobre cada mês
 *   antes de calcular a média móvel conservadora (soma dos meses com dados / total de meses
 *   com histórico, mínimo de 12 se houver apenas 1 mês atípico).
 */
export function computeSustainablePassiveIncome(
  transactions: ReadonlyArray<Transaction>,
  categories: ReadonlyArray<Category>,
  snapshots: ReadonlyArray<MonthlySnapshot>,
  referenceMonth: string = getCurrentMonth(),
): number {
  const yieldCategoryIds = new Set(
    categories.filter((c) => c.type === 'income' && c.incomeSubtype === 'yield').map((c) => c.id),
  );

  // Últimos 12 meses terminando em referenceMonth
  const windowMonths: string[] = [];
  for (let i = 11; i >= 0; i -= 1) {
    windowMonths.push(shiftMonth(referenceMonth, -i));
  }
  const windowSet = new Set(windowMonths);

  const monthlyFromTx = new Map<string, Decimal>();
  for (const tx of transactions) {
    if (tx.status !== 'paid' || tx.type !== 'income') continue;
    if (!tx.categoryId || !yieldCategoryIds.has(tx.categoryId)) continue;
    const m = monthOfDate(tx.date);
    if (!windowSet.has(m)) continue;
    monthlyFromTx.set(m, addMoney(monthlyFromTx.get(m) ?? 0, tx.amount));
  }

  const snapshotMap = new Map(snapshots.map((s) => [s.month, s]));
  const seriesValues: Decimal[] = [];
  let monthsWithHistory = 0;

  for (const m of windowMonths) {
    const snap = snapshotMap.get(m);
    const txVal = monthlyFromTx.get(m);
    if (txVal !== undefined && txVal.gt(0)) {
      seriesValues.push(txVal);
      monthsWithHistory += 1;
    } else if (snap && snap.passiveIncome > 0) {
      seriesValues.push(toDecimal(snap.passiveIncome));
      monthsWithHistory += 1;
    } else if (snap || txVal !== undefined) {
      seriesValues.push(new Decimal(0));
      monthsWithHistory += 1;
    }
  }

  if (monthsWithHistory === 0) return 0;

  // Se houver poucos meses de histórico (1-2 meses), dilui em 12 meses para evitar
  // que um único pagamento anual/extraordinário simule independência financeira falsa.
  if (monthsWithHistory < 3) {
    const total = sumMoney(seriesValues);
    return roundMoney(divMoney(total, 12));
  }

  const sortedPositive = seriesValues
    .filter((v) => v.gt(0))
    .sort((a, b) => a.comparedTo(b));

  if (sortedPositive.length === 0) return 0;

  const mid = Math.floor(sortedPositive.length / 2);
  const median =
    sortedPositive.length % 2 === 0
      ? divMoney(addMoney(sortedPositive[mid - 1], sortedPositive[mid]), 2)
      : sortedPositive[mid];

  // Limita outliers individuais a 2x a mediana positiva para neutralizar picos excepcionais
  const cap = median.times(2);
  const normalized = seriesValues.map((v) => (v.gt(cap) ? cap : v));

  return roundMoney(divMoney(sumMoney(normalized), normalized.length));
}

export interface WealthBuckets {
  operationalBalance: number;
  emergencyReserveTotal: number;
  retirementInvestedTotal: number;
  goalInvestedTotal: number;
  investedTotal: number;
}

/**
 * Calcula saldos patrimoniais preservando separação estrita por finalidade:
 * - operationalBalance: contas operacionais (liquidez diária de uso)
 * - emergencyReserveTotal: contas de reserva + investimentos purpose='emergency_reserve'
 * - retirementInvestedTotal: contas de aposentadoria + investimentos purpose='retirement'
 * - goalInvestedTotal: contas de objetivos + investimentos purpose='goal'
 * - investedTotal: soma das 3 cestas patrimoniais (reserva + aposentadoria + objetivos)
 */
export function computeWealthBuckets(
  data: Pick<WorkspaceData, 'accounts' | 'transactions' | 'investments'> & {
    investmentMovements?: ReadonlyArray<InvestmentMovement>;
  },
  upToDate?: string,
): WealthBuckets {
  let operationalBalance = new Decimal(0);
  let emergencyReserveTotal = new Decimal(0);
  let retirementInvestedTotal = new Decimal(0);
  let goalInvestedTotal = new Decimal(0);

  for (const acc of data.accounts) {
    if (acc.archived) continue;
    const bal = computeAccountBalance(acc, data.transactions, upToDate, data.investmentMovements);
    switch (acc.purpose) {
      case 'operational':
        operationalBalance = addMoney(operationalBalance, bal);
        break;
      case 'emergency_reserve':
        emergencyReserveTotal = addMoney(emergencyReserveTotal, bal);
        break;
      case 'retirement':
        retirementInvestedTotal = addMoney(retirementInvestedTotal, bal);
        break;
      case 'goal':
        goalInvestedTotal = addMoney(goalInvestedTotal, bal);
        break;
    }
  }

  for (const inv of data.investments) {
    const val = toDecimal(inv.currentMarketValue);
    switch (inv.purpose) {
      case 'emergency_reserve':
        emergencyReserveTotal = addMoney(emergencyReserveTotal, val);
        break;
      case 'retirement':
        retirementInvestedTotal = addMoney(retirementInvestedTotal, val);
        break;
      case 'goal':
        goalInvestedTotal = addMoney(goalInvestedTotal, val);
        break;
    }
  }

  const investedTotal = sumMoney([
    emergencyReserveTotal,
    retirementInvestedTotal,
    goalInvestedTotal,
  ]);

  return {
    operationalBalance: roundMoney(operationalBalance),
    emergencyReserveTotal: roundMoney(emergencyReserveTotal),
    retirementInvestedTotal: roundMoney(retirementInvestedTotal),
    goalInvestedTotal: roundMoney(goalInvestedTotal),
    investedTotal: roundMoney(investedTotal),
  };
}

export interface DashboardMetrics {
  // 10 KPIs principais
  availableBalance: number;
  monthlyNetIncome: number;
  monthlyGrossIncome: number;
  monthlyTaxesAndProvisions: number;
  monthlyExpenses: number;
  monthlyEssentialExpenses: number;
  monthlyNonEssentialExpenses: number;
  monthlyCardExpenses: number;
  totalDebts: number;
  openCreditCardInvoices: number;
  futureCommitments: number;
  pendingReceivables: number;
  netWorth: number;
  investedTotal: number;
  emergencyReserveTotal: number;
  retirementInvestedTotal: number;
  goalInvestedTotal: number;
  passiveIncome: number;
  sustainablePassiveIncome: number;
  monthlyInvestmentCapacity: number;
  savingsRatePct: number;
  financialIndependencePct: number;
  monthsCoveredInRange: number;
  excludedTransfersCount: number;
  excludedCardPaymentsCount: number;
  emergencyReserveTarget: number;
  emergencyReserveProgressPct: number;
}

export function computeDashboardMetrics(
  data: WorkspaceData,
  range: DateRange,
): DashboardMetrics {
  const buckets = computeWealthBuckets(data);
  const summary = computePeriodIncomeExpense(data.transactions, data.categories, range);

  const activeDebtsTotal = sumMoney(
    data.debts.filter((d) => d.status === 'active').map((d) => d.currentBalance),
  );
  const latestSnapshot = [...data.monthlySnapshots].sort((a, b) =>
    b.month.localeCompare(a.month),
  )[0];
  const totalDebts =
    data.debts.length > 0
      ? roundMoney(activeDebtsTotal)
      : roundMoney(latestSnapshot?.totalDebtBalance ?? 0);

  // Faturas de cartão em aberto (passivo de curto prazo)
  const openCreditCardInvoices = computeTotalOpenCardLiability(
    data.creditCards,
    data.transactions,
  );

  // Compromissos futuros globais (pendentes/agendados + faturas em aberto)
  let futureCommitments = new Decimal(openCreditCardInvoices);
  let pendingReceivables = new Decimal(0);
  for (const tx of data.transactions) {
    if (tx.status !== 'pending' && tx.status !== 'scheduled') continue;
    if (tx.type === 'expense' && !tx.creditCardId) futureCommitments = addMoney(futureCommitments, tx.amount);
    if (tx.type === 'income') pendingReceivables = addMoney(pendingReceivables, tx.amount);
  }

  const netWorth = roundMoney(
    subMoney(
      subMoney(addMoney(buckets.operationalBalance, buckets.investedTotal), totalDebts),
      openCreditCardInvoices,
    ),
  );

  const monthsCount = Math.max(1, listMonthsInRange(range).length);
  // Conta apenas os meses com despesas pagas (ou cartão) dentro do período para não diluir 1 mês de uso em 12 meses
  const activeExpenseMonths = new Set<string>();
  const rangeStartMonth = monthOfDate(range.startDate);
  const rangeEndMonth = monthOfDate(range.endDate);
  const openInvoiceKeys = computeOpenCardInvoiceKeys(data.transactions);
  const includeAllOpen =
    rangeStartMonth === rangeEndMonth && rangeEndMonth === getCurrentMonth();
  for (const tx of data.transactions) {
    if (tx.status === 'cancelled' || tx.type !== 'expense') continue;
    if (tx.creditCardId) {
      if (!isCardExpenseInRange(tx, range, openInvoiceKeys, includeAllOpen)) continue;
      const effInvoiceMonth = tx.invoiceMonth ?? tx.competenceMonth;
      const cardMonth =
        effInvoiceMonth && effInvoiceMonth >= rangeStartMonth && effInvoiceMonth <= rangeEndMonth
          ? effInvoiceMonth
          : rangeEndMonth;
      activeExpenseMonths.add(cardMonth);
      continue;
    }
    if (tx.status !== 'paid' || !isInRange(tx.date, range)) continue;
    activeExpenseMonths.add(monthOfDate(tx.date));
  }
  const expenseDivisor = Math.max(1, activeExpenseMonths.size);
  const avgMonthlyEssentialExpenses = roundMoney(
    divMoney(summary.essentialExpenses, expenseDivisor),
  );
  const referenceMonth = monthOfDate(range.endDate);
  const sustainablePassiveIncome = computeSustainablePassiveIncome(
    data.transactions,
    data.categories,
    data.monthlySnapshots,
    referenceMonth,
  );

  // Se o período filtrado não tiver despesas essenciais, usa o último snapshot como referência conservadora
  const essentialBase =
    avgMonthlyEssentialExpenses > 0
      ? avgMonthlyEssentialExpenses
      : latestSnapshot?.essentialExpenses ?? 0;

  const financialIndependencePct =
    essentialBase > 0
      ? roundMoney(divMoney(sustainablePassiveIncome, essentialBase).times(100))
      : 0;

  const emergencyReserveTarget = roundMoney(
    toDecimal(essentialBase).times(data.settings.emergencyReserveMonths),
  );
  const emergencyReserveProgressPct =
    emergencyReserveTarget > 0
      ? roundMoney(divMoney(buckets.emergencyReserveTotal, emergencyReserveTarget).times(100))
      : 0;

  return {
    availableBalance: buckets.operationalBalance,
    monthlyNetIncome: summary.netIncome,
    monthlyGrossIncome: summary.grossIncome,
    monthlyTaxesAndProvisions: summary.totalTaxesAndProvisions,
    monthlyExpenses: summary.totalExpenses,
    monthlyEssentialExpenses: summary.essentialExpenses,
    monthlyNonEssentialExpenses: summary.nonEssentialExpenses,
    monthlyCardExpenses: summary.cardExpenses,
    totalDebts,
    openCreditCardInvoices,
    futureCommitments: roundMoney(futureCommitments),
    pendingReceivables: roundMoney(pendingReceivables),
    netWorth,
    investedTotal: buckets.investedTotal,
    emergencyReserveTotal: buckets.emergencyReserveTotal,
    retirementInvestedTotal: buckets.retirementInvestedTotal,
    goalInvestedTotal: buckets.goalInvestedTotal,
    passiveIncome: summary.passiveIncome,
    sustainablePassiveIncome,
    monthlyInvestmentCapacity: summary.investmentCapacity,
    savingsRatePct: summary.savingsRatePct,
    financialIndependencePct,
    monthsCoveredInRange: monthsCount,
    excludedTransfersCount: summary.excludedTransfersCount,
    excludedCardPaymentsCount: summary.excludedCardPaymentsCount,
    emergencyReserveTarget,
    emergencyReserveProgressPct,
  };
}

export interface MonthlyChartPoint {
  month: string; // YYYY-MM
  label: string; // ex.: dez/26
  netIncome: number;
  grossIncome: number;
  cardExpenses: number;
  nonCardExpenses: number;
  totalExpenses: number;
  essentialExpenses: number;
  netWorth: number;
  totalDebtBalance: number;
  openCardInvoices: number;
  emergencyReserveTotal: number;
  retirementInvestedTotal: number;
  goalInvestedTotal: number;
  investedTotal: number;
  passiveIncome: number;
  sustainablePassiveIncome: number;
}

export interface ExpenseDistributionItem {
  categoryId: string;
  name: string;
  amount: number;
  percentage: number;
  color: string;
  isEssential: boolean;
}

const MONTH_SHORT_PT = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];

export function formatMonthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return month;
  return `${MONTH_SHORT_PT[m - 1]}/${String(y).slice(-2)}`;
}

export function buildHistoricalSeries(
  data: WorkspaceData,
  range: DateRange,
): MonthlyChartPoint[] {
  const snapshotMap = new Map(data.monthlySnapshots.map((s) => [s.month, s]));
  const monthsSet = new Set<string>(listMonthsInRange(range));

  const sortedMonths = [...monthsSet].sort((a, b) => a.localeCompare(b));
  const currentMonth = getCurrentMonth();
  const isSingleCurrentMonth = sortedMonths.length === 1 && sortedMonths[0] === currentMonth;
  const points: MonthlyChartPoint[] = [];

  for (const month of sortedMonths) {
    const snap = snapshotMap.get(month);
    const mRange = getMonthDateRange(month);
    const txSummary = computePeriodIncomeExpense(data.transactions, data.categories, mRange, {
      includeAllOpenCardInvoices: isSingleCurrentMonth,
    });
    const hasTxActivity =
      txSummary.netIncome > 0 || txSummary.totalExpenses > 0 || txSummary.passiveIncome > 0;
    const openCardInvoicesForMonth =
      month === currentMonth
        ? computeTotalOpenCardLiability(data.creditCards, data.transactions)
        : 0;

    if (snap && snap.isManualOverride) {
      const cardExpenses = hasTxActivity ? txSummary.cardExpenses : 0;
      const nonCardExpenses = roundMoney(
        Decimal.max(0, subMoney(snap.totalExpenses, cardExpenses)),
      );
      points.push({
        month,
        label: formatMonthLabel(month),
        netIncome: snap.netIncome,
        grossIncome: snap.grossIncome,
        cardExpenses,
        nonCardExpenses,
        totalExpenses: snap.totalExpenses,
        essentialExpenses: snap.essentialExpenses,
        netWorth: snap.netWorth,
        totalDebtBalance: snap.totalDebtBalance,
        openCardInvoices: openCardInvoicesForMonth,
        emergencyReserveTotal: snap.emergencyReserveTotal,
        retirementInvestedTotal: snap.retirementInvestedTotal,
        goalInvestedTotal: snap.goalInvestedTotal,
        investedTotal: snap.investedTotal,
        passiveIncome: snap.passiveIncome,
        sustainablePassiveIncome: snap.sustainablePassiveIncome,
      });
    } else if (snap && month < currentMonth) {
      const totalExpenses = hasTxActivity ? txSummary.totalExpenses : snap.totalExpenses;
      const cardExpenses = hasTxActivity ? txSummary.cardExpenses : 0;
      const nonCardExpenses = roundMoney(Decimal.max(0, subMoney(totalExpenses, cardExpenses)));
      points.push({
        month,
        label: formatMonthLabel(month),
        netIncome: hasTxActivity ? txSummary.netIncome : snap.netIncome,
        grossIncome: hasTxActivity ? txSummary.grossIncome : snap.grossIncome,
        cardExpenses,
        nonCardExpenses,
        totalExpenses,
        essentialExpenses: hasTxActivity ? txSummary.essentialExpenses : snap.essentialExpenses,
        netWorth: snap.netWorth,
        totalDebtBalance: snap.totalDebtBalance,
        openCardInvoices: 0,
        emergencyReserveTotal: snap.emergencyReserveTotal,
        retirementInvestedTotal: snap.retirementInvestedTotal,
        goalInvestedTotal: snap.goalInvestedTotal,
        investedTotal: snap.investedTotal,
        passiveIncome: hasTxActivity ? txSummary.passiveIncome : snap.passiveIncome,
        sustainablePassiveIncome: snap.sustainablePassiveIncome,
      });
    } else {
      // Mês atual (ou sem snapshot): calcula SEMPRE ao vivo para refletir contas, cartões e dívidas imediatamente
      const buckets = computeWealthBuckets(data, month === currentMonth ? undefined : mRange.endDate);
      const debts =
        data.debts.length > 0
          ? roundMoney(
              sumMoney(data.debts.filter((d) => d.status === 'active').map((d) => d.currentBalance)),
            )
          : snap?.totalDebtBalance ?? 0;
      const netWorth = roundMoney(
        subMoney(
          subMoney(addMoney(buckets.operationalBalance, buckets.investedTotal), debts),
          openCardInvoicesForMonth,
        ),
      );
      const nonCardExpenses = roundMoney(
        Decimal.max(0, subMoney(txSummary.totalExpenses, txSummary.cardExpenses)),
      );
      points.push({
        month,
        label: formatMonthLabel(month),
        netIncome: txSummary.netIncome,
        grossIncome: txSummary.grossIncome,
        cardExpenses: txSummary.cardExpenses,
        nonCardExpenses,
        totalExpenses: txSummary.totalExpenses,
        essentialExpenses: txSummary.essentialExpenses,
        netWorth,
        totalDebtBalance: debts,
        openCardInvoices: openCardInvoicesForMonth,
        emergencyReserveTotal: buckets.emergencyReserveTotal,
        retirementInvestedTotal: buckets.retirementInvestedTotal,
        goalInvestedTotal: buckets.goalInvestedTotal,
        investedTotal: buckets.investedTotal,
        passiveIncome: txSummary.passiveIncome,
        sustainablePassiveIncome: computeSustainablePassiveIncome(
          data.transactions,
          data.categories,
          data.monthlySnapshots,
          month,
        ),
      });
    }
  }

  return points;
}

export function buildExpenseDistribution(
  transactions: ReadonlyArray<Transaction>,
  categories: ReadonlyArray<Category>,
  range: DateRange,
  options?: { includeAllOpenCardInvoices?: boolean },
): ExpenseDistributionItem[] {
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const openInvoiceKeys = computeOpenCardInvoiceKeys(transactions);
  const includeAllOpen =
    options?.includeAllOpenCardInvoices ??
    (monthOfDate(range.endDate) === getCurrentMonth());
  const totals = new Map<string, Decimal>();
  let grandTotal = new Decimal(0);

  for (const tx of transactions) {
    if (tx.status === 'cancelled' || tx.type !== 'expense') continue;
    const isCardExpense = Boolean(tx.creditCardId);
    if (isCardExpense) {
      if (!isCardExpenseInRange(tx, range, openInvoiceKeys, includeAllOpen)) continue;
    } else {
      if (tx.status !== 'paid' || !isInRange(tx.date, range)) continue;
    }
    const catId = tx.categoryId ?? 'uncategorized';
    totals.set(catId, addMoney(totals.get(catId) ?? 0, tx.amount));
    grandTotal = addMoney(grandTotal, tx.amount);
  }

  if (grandTotal.isZero()) return [];

  const items: ExpenseDistributionItem[] = [];
  for (const [catId, amount] of totals.entries()) {
    const cat = categoryMap.get(catId);
    items.push({
      categoryId: catId,
      name: cat?.name ?? 'Outras despesas',
      amount: roundMoney(amount),
      percentage: roundMoney(divMoney(amount, grandTotal).times(100)),
      color: cat?.color ?? '#64748B',
      isEssential: cat?.isEssential ?? false,
    });
  }

  return items.sort((a, b) => b.amount - a.amount);
}

/**
 * Monta um MonthlySnapshot consolidado para o mês informado a partir do estado real.
 */
export function buildMonthlySnapshotForMonth(
  data: WorkspaceData,
  month: string,
  existing?: MonthlySnapshot,
): MonthlySnapshot {
  const mRange = getMonthDateRange(month);
  const buckets = computeWealthBuckets(data, mRange.endDate);
  const summary = computePeriodIncomeExpense(data.transactions, data.categories, mRange);
  const debts =
    data.debts.length > 0
      ? roundMoney(
          sumMoney(data.debts.filter((d) => d.status === 'active').map((d) => d.currentBalance)),
        )
      : existing?.totalDebtBalance ?? 0;

  const openCardInvoices =
    month === getCurrentMonth()
      ? computeTotalOpenCardLiability(data.creditCards, data.transactions)
      : 0;
  const netWorth = roundMoney(
    subMoney(
      subMoney(addMoney(buckets.operationalBalance, buckets.investedTotal), debts),
      openCardInvoices,
    ),
  );
  const sustainablePassiveIncome = computeSustainablePassiveIncome(
    data.transactions,
    data.categories,
    data.monthlySnapshots,
    month,
  );
  const now = new Date().toISOString();

  return {
    id: existing?.id ?? `snap-${month}`,
    month,
    operationalBalance: buckets.operationalBalance,
    emergencyReserveTotal: buckets.emergencyReserveTotal,
    retirementInvestedTotal: buckets.retirementInvestedTotal,
    goalInvestedTotal: buckets.goalInvestedTotal,
    investedTotal: buckets.investedTotal,
    totalDebtBalance: debts,
    netWorth,
    grossIncome: summary.grossIncome,
    taxesAndProvisions: summary.totalTaxesAndProvisions,
    netIncome: summary.netIncome,
    essentialExpenses: summary.essentialExpenses,
    totalExpenses: summary.totalExpenses,
    passiveIncome: summary.passiveIncome,
    sustainablePassiveIncome,
    isManualOverride: false,
    notes: existing?.notes,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
}

function shouldRecurrenceOccurInMonth(rec: Recurrence, targetMonth: string): boolean {
  const startMonth = monthOfDate(rec.startDate);
  if (targetMonth < startMonth) return false;
  if (rec.endDate && targetMonth > monthOfDate(rec.endDate)) return false;

  const [sy, sm] = startMonth.split('-').map(Number);
  const [ty, tm] = targetMonth.split('-').map(Number);
  const diffMonths = (ty - sy) * 12 + (tm - sm);

  switch (rec.frequency) {
    case 'weekly':
    case 'monthly':
      return true;
    case 'quarterly':
      return diffMonths % 3 === 0;
    case 'semiannual':
      return diffMonths % 6 === 0;
    case 'annual':
      return diffMonths % 12 === 0;
  }
}

export type NewTransactionDraft = Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>;

/**
 * Gera rascunhos idempotentes de transações para o mês alvo a partir das recorrências ativas.
 * Não duplica se já existir lançamento com o mesmo `recurrenceId` + `competenceMonth`.
 */
export function computeRecurrenceDrafts(
  recurrences: ReadonlyArray<Recurrence>,
  existingTransactions: ReadonlyArray<Transaction>,
  targetMonth: string,
): NewTransactionDraft[] {
  const existingKeys = new Set<string>();
  for (const tx of existingTransactions) {
    if (tx.recurrenceId) {
      const m = tx.competenceMonth ?? monthOfDate(tx.date);
      existingKeys.add(`${tx.recurrenceId}::${m}`);
    }
  }

  const [year, monthNum] = targetMonth.split('-').map(Number);
  const lastDayOfMonth = new Date(year, monthNum, 0).getDate();
  const drafts: NewTransactionDraft[] = [];

  for (const rec of recurrences) {
    if (!rec.active) continue;
    if (!shouldRecurrenceOccurInMonth(rec, targetMonth)) continue;

    const key = `${rec.id}::${targetMonth}`;
    if (existingKeys.has(key)) continue;

    const day = Math.min(rec.dayOfMonth, lastDayOfMonth);
    const isoDate = `${targetMonth}-${String(day).padStart(2, '0')}`;

    drafts.push({
      description: rec.description,
      type: rec.type,
      status: 'scheduled',
      amount: rec.amount,
      grossAmount: rec.grossAmount,
      taxAmount: rec.taxAmount,
      provisionAmount: rec.provisionAmount,
      date: isoDate,
      dueDate: isoDate,
      accountId: rec.accountId,
      categoryId: rec.categoryId,
      recurrenceId: rec.id,
      competenceMonth: targetMonth,
      notes: rec.notes,
    });
  }

  return drafts;
}

/**
 * Resolve o intervalo de datas para um preset de período do Dashboard.
 */
export function resolvePeriodRange(
  preset: 'month' | 'quarter' | 'semester' | 'year' | 'custom',
  referenceMonth: string = getCurrentMonth(),
  customRange?: DateRange,
): DateRange {
  if (preset === 'custom' && customRange) {
    return customRange;
  }
  const endRange = getMonthDateRange(referenceMonth);
  let startMonth = referenceMonth;
  switch (preset) {
    case 'month':
      startMonth = referenceMonth;
      break;
    case 'quarter':
      startMonth = shiftMonth(referenceMonth, -2);
      break;
    case 'semester':
      startMonth = shiftMonth(referenceMonth, -5);
      break;
    case 'year':
      startMonth = shiftMonth(referenceMonth, -11);
      break;
    default:
      startMonth = referenceMonth;
  }
  return {
    startDate: `${startMonth}-01`,
    endDate: endRange.endDate,
  };
}
