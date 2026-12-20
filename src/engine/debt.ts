import type { AmortizationSystem, Debt } from '@/domain/types';
import {
  Decimal,
  addMoney,
  divMoney,
  roundMoney,
  subMoney,
  toDecimal,
} from './money';
import { convertRate } from './rates';

export interface ScheduleRow {
  installmentNumber: number;
  dueDate: string; // YYYY-MM-DD
  principalAmount: number;
  interestAmount: number;
  feeAmount: number;
  totalAmount: number;
  remainingBalanceAfter: number;
}

export interface AmortizationScheduleResult {
  system: AmortizationSystem;
  rows: ScheduleRow[];
  totalPaid: number;
  totalInterest: number;
  totalFees: number;
  firstInstallment: number;
  lastInstallment: number;
  estimatedAnnualCet: number;
}

function addMonthsToIsoDate(isoDate: string, monthsToAdd: number): string {
  const [yStr, mStr, dStr] = isoDate.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const targetYear = y + Math.floor((m - 1 + monthsToAdd) / 12);
  const targetMonth = ((m - 1 + monthsToAdd) % 12 + 12) % 12 + 1;
  const maxDay = new Date(targetYear, targetMonth, 0).getDate();
  const clampedDay = Math.min(d, maxDay);
  return `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

/**
 * Calcula a parcela fixa PRICE (Tabela Price / sistema francês).
 * Trata taxa zero analiticamente evitando divisão por zero.
 */
export function calculatePricePayment(
  principal: number,
  monthlyRate: number,
  periods: number,
): Decimal {
  const p = toDecimal(principal);
  const i = toDecimal(monthlyRate);
  if (periods <= 0 || p.lte(0)) return new Decimal(0);
  if (i.isZero()) {
    return p.dividedBy(periods);
  }
  const factor = new Decimal(1).plus(i).pow(periods);
  return p.times(i.times(factor)).dividedBy(factor.minus(1));
}

/**
 * Calcula a TIR mensal aproximada (bissecção segura) de uma série de parcelas
 * para estimar o CET anual quando há taxas mensais fixas embutidas.
 */
function estimateAnnualCetFromSchedule(
  principal: number,
  rows: ReadonlyArray<ScheduleRow>,
): number {
  const p = toDecimal(principal);
  if (p.lte(0) || rows.length === 0) return 0;

  const npv = (r: number): number => {
    let total = -p.toNumber();
    for (let idx = 0; idx < rows.length; idx += 1) {
      total += rows[idx].totalAmount / Math.pow(1 + r, idx + 1);
    }
    return total;
  };

  let lo = -0.9;
  let hi = 2.0; // até 200% a.m.
  if (npv(0) <= 0) {
    // Sem juros ou taxas positivas
    let mid = 0;
    for (let iter = 0; iter < 50; iter += 1) {
      mid = (lo + hi) / 2;
      if (npv(mid) > 0) lo = mid;
      else hi = mid;
    }
    return roundMoney(convertRate(Math.max(lo, -0.99), 'monthly', 'annual').times(100)) / 100;
  }

  lo = 0;
  let mid = 0;
  for (let iter = 0; iter < 60; iter += 1) {
    mid = (lo + hi) / 2;
    const v = npv(mid);
    if (Math.abs(v) < 1e-6) break;
    if (v > 0) lo = mid;
    else hi = mid;
  }
  const annual = convertRate(mid, 'monthly', 'annual');
  return annual.toDecimalPlaces(6, Decimal.ROUND_HALF_UP).toNumber();
}

export interface AmortizationInput {
  principal: number;
  monthlyRate: number; // ex.: 0.015 = 1,5% a.m.
  totalInstallments: number;
  system: AmortizationSystem;
  customInstallment?: number;
  firstDueDate: string; // YYYY-MM-DD
  fixedMonthlyFee?: number;
}

/**
 * Gera a tabela completa de amortização para PRICE, SAC, SAM ou CUSTOM.
 * - PRICE: parcelas fixas, amortização crescente, juros decrescentes.
 * - SAC: amortização constante, parcelas decrescentes.
 * - SAM: média aritmética entre PRICE e SAC (Sistema de Amortização Misto).
 * - CUSTOM: utiliza `customInstallment` informada (quitando saldo residual no fim).
 */
export function generateAmortizationSchedule(
  input: AmortizationInput,
): AmortizationScheduleResult {
  const n = Math.max(0, Math.floor(input.totalInstallments));
  const initialBalance = toDecimal(input.principal);
  const rate = toDecimal(input.monthlyRate);
  const fee = toDecimal(input.fixedMonthlyFee ?? 0);

  if (rate.lte(-1)) {
    throw new Error('A taxa de juros mensal deve ser maior que -100%.');
  }

  if (n === 0 || initialBalance.lte(0)) {
    return {
      system: input.system,
      rows: [],
      totalPaid: 0,
      totalInterest: 0,
      totalFees: 0,
      firstInstallment: 0,
      lastInstallment: 0,
      estimatedAnnualCet: 0,
    };
  }

  const pricePmt = calculatePricePayment(initialBalance.toNumber(), rate.toNumber(), n);
  const sacPrincipal = initialBalance.dividedBy(n);
  const customPmt = toDecimal(input.customInstallment ?? pricePmt);

  const rows: ScheduleRow[] = [];
  let balance = initialBalance;
  let totalPaid = new Decimal(0);
  let totalInterest = new Decimal(0);
  let totalFees = new Decimal(0);

  for (let k = 1; k <= n; k += 1) {
    if (balance.lte(0.004)) break;

    const interest = balance.times(rate);
    let principalPart: Decimal;

    if (k === n) {
      // Última parcela fecha exatamente o saldo remanescente
      principalPart = balance;
    } else if (input.system === 'SAC') {
      principalPart = sacPrincipal;
    } else if (input.system === 'PRICE') {
      principalPart = pricePmt.minus(interest);
    } else if (input.system === 'SAM') {
      const pricePrincipal = pricePmt.minus(interest);
      principalPart = sacPrincipal.plus(pricePrincipal).dividedBy(2);
    } else {
      principalPart = customPmt.minus(interest);
      if (principalPart.lt(0)) principalPart = new Decimal(0);
    }

    if (principalPart.gt(balance)) {
      principalPart = balance;
    }

    const total = principalPart.plus(interest).plus(fee);
    const nextBalance = balance.minus(principalPart);

    const pRounded = roundMoney(principalPart);
    const iRounded = roundMoney(interest);
    const fRounded = roundMoney(fee);
    const tRounded = roundMoney(total);
    const bRounded = nextBalance.lte(0.009) ? 0 : roundMoney(nextBalance);

    rows.push({
      installmentNumber: k,
      dueDate: addMonthsToIsoDate(input.firstDueDate, k - 1),
      principalAmount: pRounded,
      interestAmount: iRounded,
      feeAmount: fRounded,
      totalAmount: tRounded,
      remainingBalanceAfter: bRounded,
    });

    totalPaid = addMoney(totalPaid, tRounded);
    totalInterest = addMoney(totalInterest, iRounded);
    totalFees = addMoney(totalFees, fRounded);
    balance = toDecimal(bRounded);
  }

  return {
    system: input.system,
    rows,
    totalPaid: roundMoney(totalPaid),
    totalInterest: roundMoney(totalInterest),
    totalFees: roundMoney(totalFees),
    firstInstallment: rows[0]?.totalAmount ?? 0,
    lastInstallment: rows[rows.length - 1]?.totalAmount ?? 0,
    estimatedAnnualCet: estimateAnnualCetFromSchedule(initialBalance.toNumber(), rows),
  };
}

export interface ExtraordinaryAmortizationInput {
  currentBalance: number;
  monthlyRate: number;
  remainingInstallments: number;
  system: AmortizationSystem;
  extraPayment: number;
  mode: 'reduce_term' | 'reduce_installment';
  fixedMonthlyFee?: number;
}

export interface ExtraordinaryAmortizationResult {
  paidOffImmediately: boolean;
  effectiveExtraPayment: number;
  newBalanceAfterExtra: number;
  originalTotalInterest: number;
  newTotalInterest: number;
  interestSaved: number;
  originalRemainingMonths: number;
  newRemainingMonths: number;
  monthsSaved: number;
  originalNextInstallment: number;
  newNextInstallment: number;
}

/**
 * Simula amortização extraordinária (pagamento extra abatendo saldo devedor)
 * comparando redução de prazo vs redução do valor da parcela.
 */
export function simulateExtraordinaryAmortization(
  input: ExtraordinaryAmortizationInput,
): ExtraordinaryAmortizationResult {
  const balance = toDecimal(input.currentBalance);
  const extra = Decimal.min(balance, Decimal.max(0, toDecimal(input.extraPayment)));
  const n = Math.max(0, Math.floor(input.remainingInstallments));
  const rate = toDecimal(input.monthlyRate);
  const fee = toDecimal(input.fixedMonthlyFee ?? 0);
  const today = '2026-01-01';

  const original = generateAmortizationSchedule({
    principal: balance.toNumber(),
    monthlyRate: rate.toNumber(),
    totalInstallments: n,
    system: input.system,
    firstDueDate: today,
    fixedMonthlyFee: fee.toNumber(),
  });

  if (extra.lte(0) || balance.lte(0) || n === 0) {
    return {
      paidOffImmediately: false,
      effectiveExtraPayment: 0,
      newBalanceAfterExtra: roundMoney(balance),
      originalTotalInterest: original.totalInterest,
      newTotalInterest: original.totalInterest,
      interestSaved: 0,
      originalRemainingMonths: original.rows.length,
      newRemainingMonths: original.rows.length,
      monthsSaved: 0,
      originalNextInstallment: original.firstInstallment,
      newNextInstallment: original.firstInstallment,
    };
  }

  const newBalance = balance.minus(extra);
  if (newBalance.lte(0.01)) {
    return {
      paidOffImmediately: true,
      effectiveExtraPayment: roundMoney(balance),
      newBalanceAfterExtra: 0,
      originalTotalInterest: original.totalInterest,
      newTotalInterest: 0,
      interestSaved: original.totalInterest,
      originalRemainingMonths: original.rows.length,
      newRemainingMonths: 0,
      monthsSaved: original.rows.length,
      originalNextInstallment: original.firstInstallment,
      newNextInstallment: 0,
    };
  }

  if (input.mode === 'reduce_installment') {
    const recalculated = generateAmortizationSchedule({
      principal: newBalance.toNumber(),
      monthlyRate: rate.toNumber(),
      totalInstallments: n,
      system: input.system,
      firstDueDate: today,
      fixedMonthlyFee: fee.toNumber(),
    });
    return {
      paidOffImmediately: false,
      effectiveExtraPayment: roundMoney(extra),
      newBalanceAfterExtra: roundMoney(newBalance),
      originalTotalInterest: original.totalInterest,
      newTotalInterest: recalculated.totalInterest,
      interestSaved: Math.max(0, roundMoney(subMoney(original.totalInterest, recalculated.totalInterest))),
      originalRemainingMonths: original.rows.length,
      newRemainingMonths: recalculated.rows.length,
      monthsSaved: Math.max(0, original.rows.length - recalculated.rows.length),
      originalNextInstallment: original.firstInstallment,
      newNextInstallment: recalculated.firstInstallment,
    };
  }

  // Modo reduce_term: mantém o valor da parcela original (ou amortização constante no SAC)
  let simBalance = newBalance;
  let newInterest = new Decimal(0);
  let months = 0;
  const origFirst = toDecimal(original.firstInstallment);
  const sacAmort = balance.dividedBy(n);
  const maxMonths = 600;

  while (simBalance.gt(0.01) && months < maxMonths) {
    months += 1;
    const interest = simBalance.times(rate);
    let amort: Decimal;

    if (input.system === 'SAC') {
      amort = sacAmort;
    } else {
      amort = origFirst.minus(fee).minus(interest);
      if (amort.lte(0)) {
        // Fallback seguro caso parcela não cubra juros
        amort = simBalance.dividedBy(Math.max(1, n));
      }
    }
    if (amort.gt(simBalance)) amort = simBalance;

    newInterest = addMoney(newInterest, interest);
    simBalance = simBalance.minus(amort);
  }

  const newFirstInstallment =
    input.system === 'SAC'
      ? roundMoney(Decimal.min(sacAmort, newBalance).plus(newBalance.times(rate)).plus(fee))
      : original.firstInstallment;

  return {
    paidOffImmediately: false,
    effectiveExtraPayment: roundMoney(extra),
    newBalanceAfterExtra: roundMoney(newBalance),
    originalTotalInterest: original.totalInterest,
    newTotalInterest: roundMoney(newInterest),
    interestSaved: Math.max(0, roundMoney(subMoney(original.totalInterest, newInterest))),
    originalRemainingMonths: original.rows.length,
    newRemainingMonths: months,
    monthsSaved: Math.max(0, original.rows.length - months),
    originalNextInstallment: original.firstInstallment,
    newNextInstallment: newFirstInstallment,
  };
}

export interface EarlyPayoffResult {
  immediatePayoffAmount: number;
  remainingScheduledTotal: number;
  totalInterestSaved: number;
  totalFeesSaved: number;
  savingsPct: number;
}

/**
 * Simula quitação antecipada total (quitação pelo saldo devedor atual, sem juros futuros).
 */
export function simulateEarlyPayoff(input: {
  currentBalance: number;
  monthlyRate: number;
  remainingInstallments: number;
  system: AmortizationSystem;
  fixedMonthlyFee?: number;
}): EarlyPayoffResult {
  const schedule = generateAmortizationSchedule({
    principal: input.currentBalance,
    monthlyRate: input.monthlyRate,
    totalInstallments: input.remainingInstallments,
    system: input.system,
    firstDueDate: '2026-01-01',
    fixedMonthlyFee: input.fixedMonthlyFee,
  });

  const saved = Math.max(0, roundMoney(subMoney(schedule.totalPaid, input.currentBalance)));
  const savingsPct =
    schedule.totalPaid > 0
      ? roundMoney(divMoney(saved, schedule.totalPaid).times(100))
      : 0;

  return {
    immediatePayoffAmount: roundMoney(input.currentBalance),
    remainingScheduledTotal: schedule.totalPaid,
    totalInterestSaved: schedule.totalInterest,
    totalFeesSaved: schedule.totalFees,
    savingsPct,
  };
}

export type DebtStrategyKind = 'baseline' | 'avalanche' | 'snowball';

export interface StrategySummary {
  strategy: DebtStrategyKind;
  monthsToPayoff: number;
  totalPaid: number;
  totalInterest: number;
  interestSavedVsBaseline: number;
  monthsSavedVsBaseline: number;
  payoffOrder: Array<{ debtId: string; name: string; paidOffMonth: number }>;
}

export interface StrategyTimelinePoint {
  month: number;
  baseline: number;
  avalanche: number;
  snowball: number;
}

export interface DebtStrategyComparison {
  baseline: StrategySummary;
  avalanche: StrategySummary;
  snowball: StrategySummary;
  timeline: StrategyTimelinePoint[];
}

interface SimDebtState {
  id: string;
  name: string;
  balance: Decimal;
  rate: Decimal;
  minPayment: Decimal;
  paidOffMonth?: number;
}

function runSingleStrategy(
  debts: ReadonlyArray<Debt>,
  extraMonthlyBudget: number,
  strategy: DebtStrategyKind,
): { summary: Omit<StrategySummary, 'interestSavedVsBaseline' | 'monthsSavedVsBaseline'>; balancesByMonth: number[] } {
  const active = debts.filter((d) => d.status === 'active' && d.currentBalance > 0);
  if (active.length === 0) {
    return {
      summary: {
        strategy,
        monthsToPayoff: 0,
        totalPaid: 0,
        totalInterest: 0,
        payoffOrder: [],
      },
      balancesByMonth: [0],
    };
  }

  const states: SimDebtState[] = active.map((d) => {
    const remaining = Math.max(1, d.totalInstallments - d.paidInstallments);
    const minPmt =
      d.installmentAmount && d.installmentAmount > 0
        ? toDecimal(d.installmentAmount)
        : calculatePricePayment(d.currentBalance, d.nominalInterestRateMonthly, remaining);
    return {
      id: d.id,
      name: d.name,
      balance: toDecimal(d.currentBalance),
      rate: toDecimal(d.nominalInterestRateMonthly),
      minPayment: minPmt,
    };
  });

  const extraBudget = Decimal.max(0, toDecimal(extraMonthlyBudget));
  let totalPaid = new Decimal(0);
  let totalInterest = new Decimal(0);
  const payoffOrder: Array<{ debtId: string; name: string; paidOffMonth: number }> = [];
  const balancesByMonth: number[] = [
    roundMoney(states.reduce((acc, s) => addMoney(acc, s.balance), new Decimal(0))),
  ];

  const maxMonths = 600;
  let month = 0;

  while (states.some((s) => s.balance.gt(0.01)) && month < maxMonths) {
    month += 1;

    // 1. Aplica juros do mês
    for (const s of states) {
      if (s.balance.lte(0.01)) continue;
      const interest = s.balance.times(s.rate);
      s.balance = s.balance.plus(interest);
      totalInterest = totalInterest.plus(interest);
    }

    // 2. Soma orçamento disponível (mínimo de todas as dívidas que já foram quitadas + extra)
    let availableExtra = extraBudget;
    if (strategy !== 'baseline') {
      for (const s of states) {
        if (s.balance.lte(0.01)) {
          availableExtra = availableExtra.plus(s.minPayment);
        }
      }
    }

    // 3. Paga parcelas mínimas
    for (const s of states) {
      if (s.balance.lte(0.01)) continue;
      const pmt = Decimal.min(s.balance, s.minPayment);
      s.balance = s.balance.minus(pmt);
      totalPaid = totalPaid.plus(pmt);
      // Se quitou com menos que a parcela mínima, sobra vai para extra
      if (strategy !== 'baseline' && pmt.lt(s.minPayment)) {
        availableExtra = availableExtra.plus(s.minPayment.minus(pmt));
      }
      if (s.balance.lte(0.01) && s.paidOffMonth === undefined) {
        s.balance = new Decimal(0);
        s.paidOffMonth = month;
        payoffOrder.push({ debtId: s.id, name: s.name, paidOffMonth: month });
      }
    }

    // 4. Direciona o excedente conforme a estratégia
    if (strategy !== 'baseline' && availableExtra.gt(0.01)) {
      const ordered = states
        .filter((s) => s.balance.gt(0.01))
        .sort((a, b) => {
          if (strategy === 'avalanche') {
            const rateDiff = b.rate.comparedTo(a.rate);
            if (rateDiff !== 0) return rateDiff;
            return a.balance.comparedTo(b.balance);
          }
          // snowball: menor saldo primeiro
          const balDiff = a.balance.comparedTo(b.balance);
          if (balDiff !== 0) return balDiff;
          return b.rate.comparedTo(a.rate);
        });

      for (const target of ordered) {
        if (availableExtra.lte(0.01)) break;
        const pay = Decimal.min(target.balance, availableExtra);
        target.balance = target.balance.minus(pay);
        availableExtra = availableExtra.minus(pay);
        totalPaid = totalPaid.plus(pay);
        if (target.balance.lte(0.01) && target.paidOffMonth === undefined) {
          target.balance = new Decimal(0);
          target.paidOffMonth = month;
          payoffOrder.push({ debtId: target.id, name: target.name, paidOffMonth: month });
        }
      }
    }

    const totalRemaining = states.reduce((acc, s) => addMoney(acc, s.balance), new Decimal(0));
    balancesByMonth.push(roundMoney(totalRemaining));
  }

  return {
    summary: {
      strategy,
      monthsToPayoff: month,
      totalPaid: roundMoney(totalPaid),
      totalInterest: roundMoney(totalInterest),
      payoffOrder,
    },
    balancesByMonth,
  };
}

/**
 * Compara lado a lado:
 * - baseline: pagando apenas o mínimo de cada dívida
 * - avalanche: direciona valor extra para a dívida de MAIOR juros (economiza mais dinheiro)
 * - snowball: direciona valor extra para a dívida de MENOR saldo (alívio rápido / psicológico)
 */
export function compareDebtStrategies(
  debts: ReadonlyArray<Debt>,
  extraMonthlyBudget: number,
): DebtStrategyComparison {
  const baseRun = runSingleStrategy(debts, 0, 'baseline');
  const avaRun = runSingleStrategy(debts, extraMonthlyBudget, 'avalanche');
  const snowRun = runSingleStrategy(debts, extraMonthlyBudget, 'snowball');

  const maxLen = Math.max(
    baseRun.balancesByMonth.length,
    avaRun.balancesByMonth.length,
    snowRun.balancesByMonth.length,
  );
  const timeline: StrategyTimelinePoint[] = [];
  for (let m = 0; m < maxLen; m += 1) {
    timeline.push({
      month: m,
      baseline: baseRun.balancesByMonth[m] ?? 0,
      avalanche: avaRun.balancesByMonth[m] ?? 0,
      snowball: snowRun.balancesByMonth[m] ?? 0,
    });
  }

  return {
    baseline: {
      ...baseRun.summary,
      interestSavedVsBaseline: 0,
      monthsSavedVsBaseline: 0,
    },
    avalanche: {
      ...avaRun.summary,
      interestSavedVsBaseline: Math.max(
        0,
        roundMoney(subMoney(baseRun.summary.totalInterest, avaRun.summary.totalInterest)),
      ),
      monthsSavedVsBaseline: Math.max(
        0,
        baseRun.summary.monthsToPayoff - avaRun.summary.monthsToPayoff,
      ),
    },
    snowball: {
      ...snowRun.summary,
      interestSavedVsBaseline: Math.max(
        0,
        roundMoney(subMoney(baseRun.summary.totalInterest, snowRun.summary.totalInterest)),
      ),
      monthsSavedVsBaseline: Math.max(
        0,
        baseRun.summary.monthsToPayoff - snowRun.summary.monthsToPayoff,
      ),
    },
    timeline,
  };
}
