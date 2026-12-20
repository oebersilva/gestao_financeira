import {
  Decimal,
  addMoney,
  divMoney,
  roundMoney,
  subMoney,
  toDecimal,
} from './money';
import { getCurrentMonth, shiftMonth } from './accounting';
import { convertRate } from './rates';

export interface EmergencyReserveInput {
  monthlyEssentialExpenses: number;
  targetMonths: 3 | 6 | 12;
  currentReserveBalance: number;
  monthlyContribution: number;
  expectedAnnualYield?: number; // ex.: 0.095 = 9,5% a.a. (opcional, conservador)
  startMonth?: string;
}

export interface EmergencyReservePlan {
  targetAmount: number;
  currentReserveBalance: number;
  remainingAmount: number;
  progressPct: number;
  monthsCovered: number;
  /** null quando aporte mensal é zero e rendimento não alcança a meta */
  monthsToTarget: number | null;
  estimatedCompletionMonth: string | null;
  suggestedMonthlyFor12Months: number;
  suggestedMonthlyFor6Months: number;
}

/**
 * Planejador dedicado de Reserva de Emergência.
 * Utiliza exclusivamente os recursos separados em `emergency_reserve`
 * (nunca mistura com investimentos de aposentadoria ou outros objetivos).
 */
export function computeEmergencyReservePlan(
  input: EmergencyReserveInput,
): EmergencyReservePlan {
  const essential = Decimal.max(0, toDecimal(input.monthlyEssentialExpenses));
  const current = Decimal.max(0, toDecimal(input.currentReserveBalance));
  const contribution = Decimal.max(0, toDecimal(input.monthlyContribution));
  const annualYield = toDecimal(input.expectedAnnualYield ?? 0);
  const startMonth = input.startMonth ?? getCurrentMonth();

  const target = essential.times(input.targetMonths);
  const remaining = Decimal.max(0, subMoney(target, current));
  const progressPct = target.gt(0)
    ? roundMoney(divMoney(current, target).times(100))
    : 0;
  const monthsCovered = essential.gt(0)
    ? divMoney(current, essential).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toNumber()
    : 0;

  let monthsToTarget: number | null = null;
  let estimatedCompletionMonth: string | null = null;

  if (target.gt(0) && remaining.lte(0.01)) {
    monthsToTarget = 0;
    estimatedCompletionMonth = startMonth;
  } else if (target.gt(0)) {
    const monthlyRate =
      annualYield.gt(-1) && !annualYield.isZero()
        ? convertRate(annualYield, 'annual', 'monthly')
        : new Decimal(0);

    if (contribution.lte(0) && monthlyRate.lte(0)) {
      monthsToTarget = null;
    } else if (monthlyRate.isZero()) {
      monthsToTarget = Math.ceil(remaining.dividedBy(contribution).toNumber());
      estimatedCompletionMonth = shiftMonth(startMonth, monthsToTarget);
    } else {
      let bal = current;
      let m = 0;
      const maxMonths = 360;
      while (bal.lt(target) && m < maxMonths) {
        m += 1;
        bal = addMoney(bal.times(new Decimal(1).plus(monthlyRate)), contribution);
      }
      if (bal.gte(target)) {
        monthsToTarget = m;
        estimatedCompletionMonth = shiftMonth(startMonth, m);
      } else {
        monthsToTarget = null;
      }
    }
  }

  return {
    targetAmount: roundMoney(target),
    currentReserveBalance: roundMoney(current),
    remainingAmount: roundMoney(remaining),
    progressPct,
    monthsCovered,
    monthsToTarget,
    estimatedCompletionMonth,
    suggestedMonthlyFor12Months: remaining.gt(0) ? roundMoney(remaining.dividedBy(12)) : 0,
    suggestedMonthlyFor6Months: remaining.gt(0) ? roundMoney(remaining.dividedBy(6)) : 0,
  };
}
