import {
  Decimal,
  divMoney,
  roundMoney,
  toDecimal,
} from './money';
import { calculateRealRate, convertRate, type RateUnit } from './rates';
import type { Hp12cTvmTransfer } from './hp12c';

export type SimulatorMode =
  | 'future_value'
  | 'required_contribution'
  | 'required_term'
  | 'required_rate';

export type ContributionFrequency =
  | 'weekly'
  | 'monthly'
  | 'quarterly'
  | 'semiannual'
  | 'annual';

export type TermUnit = 'days' | 'months' | 'years';

export type IncomeTaxMode = 'exempt' | 'regressive_br' | 'fixed_15' | 'custom';

export type ContributionAdjustmentKind = 'override' | 'extra' | 'skip';

export interface VariableContributionRule {
  id?: string;
  fromMonth: number;
  toMonth: number;
  amount: number;
  kind?: ContributionAdjustmentKind; // default: 'override' (retrocompatível)
  label?: string;
}

export interface VariableRateRule {
  fromMonth: number;
  toMonth: number;
  annualRate: number; // decimal (ex.: 0.12 = 12% a.a.)
}

export interface InvestmentSimulatorInput {
  mode: SimulatorMode;
  initialCapital: number;
  contributionAmount: number;
  contributionFrequency: ContributionFrequency;
  contributionTiming: 'begin' | 'end';
  rateValue: number; // decimal na unidade `rateUnit` (ex.: 0.01 = 1% a.m.)
  rateUnit: RateUnit;
  termValue: number;
  termUnit: TermUnit;
  startDate?: string;
  endDate?: string;
  targetFutureValue?: number;
  annualInflation: number; // decimal (ex.: 0.045 = 4,5% a.a.)
  incomeTaxMode: IncomeTaxMode;
  customTaxRate?: number; // decimal (ex.: 0.15 = 15%)
  annualAdminFee?: number; // decimal (ex.: 0.005 = 0,5% a.a.)
  variableContributions?: VariableContributionRule[];
  variableRates?: VariableRateRule[];
}

export interface MonthlySimulationRow {
  month: number;
  dateLabel?: string;
  contribution: number;
  extraContribution: number;
  isSkipped: boolean;
  isOverridden: boolean;
  monthlyRatePct: number;
  monthlyYield: number;
  grossBalance: number;
  totalInvested: number;
  totalYield: number;
  realBalance: number;
  netBalance: number;
}

export interface InvestmentSimulatorResult {
  mode: SimulatorMode;
  solvedValue: number; // valor calculado na modalidade ativa
  solvedLabel: string;
  months: number;
  initialCapital: number;
  totalContributions: number;
  totalInvested: number;
  grossFutureValue: number;
  grossYield: number;
  estimatedTax: number;
  estimatedFees: number;
  netFutureValue: number;
  realFutureValue: number; // poder de compra de hoje (bruto descontado da inflação)
  realNetFutureValue: number; // poder de compra de hoje após IR
  nominalReturnPct: number;
  realReturnPct: number;
  effectiveMonthlyRatePct: number;
  effectiveAnnualRatePct: number;
  schedule: MonthlySimulationRow[];
  hp12cTransferParams: Hp12cTvmTransfer;
}

function getBrazilianRegressiveTaxRate(days: number): Decimal {
  if (days <= 180) return new Decimal('0.225');
  if (days <= 360) return new Decimal('0.20');
  if (days <= 720) return new Decimal('0.175');
  return new Decimal('0.15');
}

function resolveMonths(input: InvestmentSimulatorInput): number {
  if (input.startDate && input.endDate && input.endDate >= input.startDate) {
    const s = new Date(input.startDate + 'T00:00:00Z').getTime();
    const e = new Date(input.endDate + 'T00:00:00Z').getTime();
    const days = Math.max(0, Math.round((e - s) / 86400000));
    return Math.round(days / 30.4375);
  }
  const val = Math.max(0, input.termValue);
  if (input.termUnit === 'days') return val / 30.4375;
  if (input.termUnit === 'years') return val * 12;
  return val;
}

function resolveContributionForMonth(
  month: number,
  baseAmount: number,
  frequency: ContributionFrequency,
  variableRules?: VariableContributionRule[],
): { total: Decimal; extra: Decimal; isSkipped: boolean; isOverridden: boolean } {
  const isSkipped = Boolean(
    variableRules?.some((r) => r.kind === 'skip' && month >= r.fromMonth && month <= r.toMonth),
  );

  let baseContrib = new Decimal(0);
  let isOverridden = false;
  if (!isSkipped) {
    let effectiveBase = baseAmount;
    if (variableRules && variableRules.length > 0) {
      let matched: VariableContributionRule | undefined;
      for (const r of variableRules) {
        if ((!r.kind || r.kind === 'override') && month >= r.fromMonth && month <= r.toMonth) {
          matched = r;
        }
      }
      if (matched) {
        effectiveBase = Math.max(0, matched.amount);
        isOverridden = true;
      }
    }
    if (effectiveBase > 0) {
      switch (frequency) {
        case 'weekly':
          baseContrib = toDecimal(effectiveBase).times(52).dividedBy(12);
          break;
        case 'monthly':
          baseContrib = toDecimal(effectiveBase);
          break;
        case 'quarterly':
          baseContrib = month % 3 === 1 ? toDecimal(effectiveBase) : new Decimal(0);
          break;
        case 'semiannual':
          baseContrib = month % 6 === 1 ? toDecimal(effectiveBase) : new Decimal(0);
          break;
        case 'annual':
          baseContrib = month % 12 === 1 ? toDecimal(effectiveBase) : new Decimal(0);
          break;
      }
    }
  }

  let extra = new Decimal(0);
  if (variableRules && variableRules.length > 0) {
    for (const r of variableRules) {
      if (r.kind === 'extra' && month >= r.fromMonth && month <= r.toMonth && r.amount > 0) {
        extra = extra.plus(toDecimal(r.amount));
      }
    }
  }

  return {
    total: baseContrib.plus(extra),
    extra,
    isSkipped,
    isOverridden,
  };
}

function equivalentMonthlyContribution(
  amount: number,
  frequency: ContributionFrequency,
): number {
  switch (frequency) {
    case 'weekly':
      return roundMoney((amount * 52) / 12);
    case 'monthly':
      return roundMoney(amount);
    case 'quarterly':
      return roundMoney(amount / 3);
    case 'semiannual':
      return roundMoney(amount / 6);
    case 'annual':
      return roundMoney(amount / 12);
  }
}

function simulateTrajectory(
  input: InvestmentSimulatorInput,
  overrideMonths: number,
  overrideMonthlyRate: Decimal,
  overrideContribution: number,
): {
  grossBalance: Decimal;
  totalContributions: Decimal;
  totalFees: Decimal;
  schedule: MonthlySimulationRow[];
} {
  const wholeMonths = Math.max(0, Math.floor(overrideMonths));
  const monthlyInflation =
    input.annualInflation > -1 && input.annualInflation !== 0
      ? convertRate(input.annualInflation, 'annual', 'monthly')
      : new Decimal(0);
  const monthlyAdminFee =
    input.annualAdminFee && input.annualAdminFee > 0
      ? convertRate(input.annualAdminFee, 'annual', 'monthly')
      : new Decimal(0);

  let balance = Decimal.max(0, toDecimal(input.initialCapital));
  let totalContributions = new Decimal(0);
  let totalFees = new Decimal(0);
  const schedule: MonthlySimulationRow[] = [];

  for (let m = 1; m <= wholeMonths; m += 1) {
    let mRate = overrideMonthlyRate;
    if (input.variableRates && input.variableRates.length > 0) {
      const rule = input.variableRates.find((r) => m >= r.fromMonth && m <= r.toMonth);
      if (rule && rule.annualRate > -1) {
        mRate = convertRate(rule.annualRate, 'annual', 'monthly');
      }
    }

    const resolvedContrib = resolveContributionForMonth(
      m,
      overrideContribution,
      input.contributionFrequency,
      input.variableContributions,
    );
    const contrib = resolvedContrib.total;

    const startBal = balance;
    let yieldVal: Decimal;

    if (input.contributionTiming === 'begin') {
      balance = balance.plus(contrib);
      yieldVal = balance.times(mRate);
      balance = balance.plus(yieldVal);
    } else {
      yieldVal = startBal.times(mRate);
      balance = balance.plus(yieldVal).plus(contrib);
    }

    if (monthlyAdminFee.gt(0) && balance.gt(0)) {
      const fee = balance.times(monthlyAdminFee);
      balance = balance.minus(fee);
      totalFees = totalFees.plus(fee);
    }

    totalContributions = totalContributions.plus(contrib);
    const totalInvested = toDecimal(input.initialCapital).plus(totalContributions);
    const totalYield = balance.minus(totalInvested);

    const inflationFactor = monthlyInflation.isZero()
      ? new Decimal(1)
      : new Decimal(1).plus(monthlyInflation).pow(m);
    const realBalance = balance.dividedBy(inflationFactor);

    const taxRate =
      input.incomeTaxMode === 'exempt'
        ? new Decimal(0)
        : input.incomeTaxMode === 'fixed_15'
          ? new Decimal('0.15')
          : input.incomeTaxMode === 'custom'
            ? Decimal.max(0, Decimal.min(1, toDecimal(input.customTaxRate ?? 0)))
            : getBrazilianRegressiveTaxRate(Math.round(m * 30.4375));
    const estTax = totalYield.gt(0) ? totalYield.times(taxRate) : new Decimal(0);
    const netBalance = balance.minus(estTax);

    schedule.push({
      month: m,
      contribution: roundMoney(contrib),
      extraContribution: roundMoney(resolvedContrib.extra),
      isSkipped: resolvedContrib.isSkipped,
      isOverridden: resolvedContrib.isOverridden,
      monthlyRatePct: mRate.times(100).toDecimalPlaces(4).toNumber(),
      monthlyYield: roundMoney(yieldVal),
      grossBalance: roundMoney(balance),
      totalInvested: roundMoney(totalInvested),
      totalYield: roundMoney(totalYield),
      realBalance: roundMoney(realBalance),
      netBalance: roundMoney(netBalance),
    });
  }

  return {
    grossBalance: balance,
    totalContributions,
    totalFees,
    schedule,
  };
}

/**
 * Simulador Genérico de Investimentos com 4 modalidades precisas:
 * 1. future_value: quanto terei ao final do período?
 * 2. required_contribution: quanto preciso investir por período para atingir a meta?
 * 3. required_term: quanto tempo levarei para atingir minha meta?
 * 4. required_rate: qual rentabilidade preciso obter para atingir minha meta?
 */
export function runInvestmentSimulation(
  input: InvestmentSimulatorInput,
): InvestmentSimulatorResult {
  const initialCapital = Math.max(0, input.initialCapital);
  const baseMonths = Math.max(0, resolveMonths(input));
  const target = Math.max(0, input.targetFutureValue ?? 0);

  if (input.rateValue <= -1) {
    throw new Error('A rentabilidade informada deve ser maior que -100%.');
  }

  const baseMonthlyRate =
    input.rateValue === 0
      ? new Decimal(0)
      : convertRate(input.rateValue, input.rateUnit, 'monthly');

  let finalMonths = Math.round(baseMonths);
  let finalContribution = Math.max(0, input.contributionAmount);
  let finalMonthlyRate = baseMonthlyRate;
  let solvedValue = 0;
  let solvedLabel = 'Patrimônio final estimado';

  if (input.mode === 'required_contribution') {
    solvedLabel = 'Aporte mensal necessário';
    const monthsInt = Math.max(1, Math.round(baseMonths));
    finalMonths = monthsInt;

    // Bissecção robusta funciona com aportes periódicos, taxas variáveis, zero, pulos, extras e taxa adm!
    const evalFv = (monthlyC: number) =>
      simulateTrajectory(
        { ...input, contributionFrequency: 'monthly' },
        monthsInt,
        baseMonthlyRate,
        monthlyC,
      ).grossBalance.toNumber();

    if (evalFv(0) >= target) {
      finalContribution = 0;
    } else {
      let lo = 0;
      let hi = Math.max(100, target / monthsInt);
      while (evalFv(hi) < target && hi < 1e9) {
        hi *= 2;
      }
      for (let iter = 0; iter < 60; iter += 1) {
        const mid = (lo + hi) / 2;
        if (evalFv(mid) >= target) hi = mid;
        else lo = mid;
      }
      finalContribution = roundMoney(hi);
    }
    solvedValue = finalContribution;
  } else if (input.mode === 'required_term') {
    solvedLabel = 'Prazo estimado (meses)';
    const maxMonths = 1200; // 100 anos
    let foundMonths = maxMonths;
    if (initialCapital >= target) {
      foundMonths = 0;
    } else {
      const monthlyC = Math.max(0, input.contributionAmount);
      const traj = simulateTrajectory(
        input,
        maxMonths,
        baseMonthlyRate,
        monthlyC,
      );
      const hit = traj.schedule.find((r) => r.grossBalance >= target);
      foundMonths = hit ? hit.month : maxMonths;
    }
    finalMonths = foundMonths;
    solvedValue = foundMonths;
  } else if (input.mode === 'required_rate') {
    solvedLabel = 'Rentabilidade mensal necessária (%)';
    const monthsInt = Math.max(1, Math.round(baseMonths));
    finalMonths = monthsInt;

    const evalAtRate = (r: number) =>
      simulateTrajectory(
        { ...input, variableRates: undefined },
        monthsInt,
        new Decimal(r),
        finalContribution,
      ).grossBalance.toNumber();

    const zeroFv = evalAtRate(0);
    if (Math.abs(zeroFv - target) < 0.01) {
      finalMonthlyRate = new Decimal(0);
    } else {
      let lo = -0.5;
      let hi = 0.5;
      // Ajusta teto se necessário
      while (evalAtRate(hi) < target && hi < 2.0) {
        hi *= 1.5;
      }
      if (evalAtRate(lo) > target) {
        lo = -0.95;
      }
      for (let iter = 0; iter < 80; iter += 1) {
        const mid = (lo + hi) / 2;
        if (evalAtRate(mid) >= target) hi = mid;
        else lo = mid;
      }
      finalMonthlyRate = new Decimal((lo + hi) / 2);
    }
    solvedValue = finalMonthlyRate.times(100).toDecimalPlaces(4).toNumber();
  }

  const effectiveInput: InvestmentSimulatorInput =
    input.mode === 'required_contribution'
      ? { ...input, contributionFrequency: 'monthly' }
      : input.mode === 'required_rate'
        ? { ...input, variableRates: undefined }
        : input;

  const trajectory = simulateTrajectory(
    effectiveInput,
    finalMonths,
    finalMonthlyRate,
    finalContribution,
  );

  const grossFV = trajectory.grossBalance;
  const totalInvested = toDecimal(initialCapital).plus(trajectory.totalContributions);
  const grossYield = grossFV.minus(totalInvested);

  const totalDays = Math.round(finalMonths * 30.4375);
  const finalTaxRate =
    input.incomeTaxMode === 'exempt'
      ? new Decimal(0)
      : input.incomeTaxMode === 'fixed_15'
        ? new Decimal('0.15')
        : input.incomeTaxMode === 'custom'
          ? Decimal.max(0, Decimal.min(1, toDecimal(input.customTaxRate ?? 0)))
          : getBrazilianRegressiveTaxRate(totalDays);

  const estimatedTax = grossYield.gt(0) ? grossYield.times(finalTaxRate) : new Decimal(0);
  const netFV = grossFV.minus(estimatedTax);

  const monthlyInflation =
    input.annualInflation > -1 && input.annualInflation !== 0
      ? convertRate(input.annualInflation, 'annual', 'monthly')
      : new Decimal(0);
  const inflationFactor =
    finalMonths > 0 && !monthlyInflation.isZero()
      ? new Decimal(1).plus(monthlyInflation).pow(finalMonths)
      : new Decimal(1);

  const realFV = grossFV.dividedBy(inflationFactor);
  const realNetFV = netFV.dividedBy(inflationFactor);

  const nominalReturnDecimal = totalInvested.gt(0)
    ? divMoney(grossYield, totalInvested)
    : new Decimal(0);
  const totalInflationDecimal = inflationFactor.minus(1);
  const realReturnDecimal =
    totalInvested.gt(0) && nominalReturnDecimal.gt(-1) && totalInflationDecimal.gt(-1)
      ? calculateRealRate(nominalReturnDecimal, totalInflationDecimal)
      : new Decimal(0);

  const effectiveAnnualRate =
    finalMonthlyRate.gt(-1) && !finalMonthlyRate.isZero()
      ? convertRate(finalMonthlyRate, 'monthly', 'annual')
      : new Decimal(0);

  if (input.mode === 'future_value') {
    solvedValue = roundMoney(grossFV);
  }

  const hp12cPmtMonthly = equivalentMonthlyContribution(
    finalContribution,
    effectiveInput.contributionFrequency,
  );

  return {
    mode: input.mode,
    solvedValue,
    solvedLabel,
    months: finalMonths,
    initialCapital: roundMoney(initialCapital),
    totalContributions: roundMoney(trajectory.totalContributions),
    totalInvested: roundMoney(totalInvested),
    grossFutureValue: roundMoney(grossFV),
    grossYield: roundMoney(grossYield),
    estimatedTax: roundMoney(estimatedTax),
    estimatedFees: roundMoney(trajectory.totalFees),
    netFutureValue: roundMoney(netFV),
    realFutureValue: roundMoney(realFV),
    realNetFutureValue: roundMoney(realNetFV),
    nominalReturnPct: roundMoney(nominalReturnDecimal.times(100)),
    realReturnPct: roundMoney(realReturnDecimal.times(100)),
    effectiveMonthlyRatePct: finalMonthlyRate.times(100).toDecimalPlaces(4).toNumber(),
    effectiveAnnualRatePct: effectiveAnnualRate.times(100).toDecimalPlaces(2).toNumber(),
    schedule: trajectory.schedule,
    hp12cTransferParams: {
      n: finalMonths,
      iMonthlyPct: finalMonthlyRate.times(100).toDecimalPlaces(6).toNumber(),
      pv: -roundMoney(initialCapital),
      pmt: -hp12cPmtMonthly,
      fv: roundMoney(grossFV),
      begin: input.contributionTiming === 'begin',
    },
  };
}

// =============================================================================
// Meta de Renda Passiva Mensal & Simulador de Saques Mensais (Pós-Acumulação)
// =============================================================================

export interface MonthlyWithdrawalInput {
  capital: number;
  monthlyWithdrawalPct?: number; // ex.: 0.5 = 0,5% a.m.
  fixedMonthlyWithdrawal?: number; // ex.: 5000 = R$ 5.000/mês
  annualReturnRate: number; // decimal (ex.: 0.105 = 10,5% a.a.)
  annualInflation: number; // decimal (ex.: 0.045 = 4,5% a.a.)
  adjustForInflation?: boolean;
  maxMonths?: number; // padrão: 600 (50 anos)
}

export interface WithdrawalSchedulePoint {
  month: number;
  year: number;
  balance: number;
  monthlyWithdrawal: number;
}

export interface MonthlyWithdrawalAnalysis {
  capital: number;
  monthlyWithdrawalPct: number;
  annualWithdrawalPct: number;
  monthlyWithdrawal: number;
  monthlyNominalReturn: number;
  monthlyRealReturn: number;
  isPerpetual: boolean;
  preservesPurchasingPower: boolean;
  monthsUntilDepletion: number | null;
  yearsUntilDepletion: number | null;
  endingBalanceAfter30Years: number;
  schedule: WithdrawalSchedulePoint[];
}

export const DEFAULT_WITHDRAWAL_RATES_PCT = [0.33, 0.5, 0.8, 1.0, 1.5, 2.0] as const;

/**
 * Calcula o patrimônio necessário para gerar uma renda passiva mensal desejada
 * dada uma taxa percentual de saque mensal (ex.: R$ 5.000 / 1% a.m. = R$ 500.000).
 */
export function computeTargetCapitalForMonthlyIncome(
  desiredMonthlyIncome: number,
  monthlyWithdrawalRatePct: number,
): number {
  const income = toDecimal(desiredMonthlyIncome);
  const ratePct = toDecimal(monthlyWithdrawalRatePct);
  if (income.lte(0) || ratePct.lte(0)) return 0;
  return roundMoney(income.dividedBy(ratePct.dividedBy(100)));
}

/**
 * Analisa a sustentabilidade de saques mensais a partir de um patrimônio acumulado.
 * Retorna se o saque é perpétuo, se preserva o poder de compra real e quando o saldo
 * esgota (caso o saque supere os rendimentos).
 */
export function computeMonthlyWithdrawalAnalysis(
  input: MonthlyWithdrawalInput,
): MonthlyWithdrawalAnalysis {
  const capital = Decimal.max(0, toDecimal(input.capital));
  const annualNominal = toDecimal(input.annualReturnRate);
  const annualInflation = toDecimal(input.annualInflation);
  const adjustForInflation = input.adjustForInflation ?? true;
  const maxMonths = Math.max(12, Math.min(1200, Math.round(input.maxMonths ?? 600)));

  const monthlyNominalRate =
    annualNominal.gt(-1) && !annualNominal.isZero()
      ? convertRate(annualNominal, 'annual', 'monthly')
      : new Decimal(0);
  const monthlyInflationRate =
    annualInflation.gt(-1) && !annualInflation.isZero()
      ? convertRate(annualInflation, 'annual', 'monthly')
      : new Decimal(0);
  const annualRealRate =
    annualNominal.gt(-1) && annualInflation.gt(-1)
      ? calculateRealRate(annualNominal, annualInflation)
      : new Decimal(0);
  const monthlyRealRate =
    annualRealRate.gt(-1) && !annualRealRate.isZero()
      ? convertRate(annualRealRate, 'annual', 'monthly')
      : new Decimal(0);

  const initialWithdrawal =
    input.fixedMonthlyWithdrawal !== undefined
      ? Decimal.max(0, toDecimal(input.fixedMonthlyWithdrawal))
      : capital.times(Decimal.max(0, toDecimal(input.monthlyWithdrawalPct ?? 0)).dividedBy(100));

  const monthlyWithdrawalPct = capital.gt(0)
    ? initialWithdrawal.dividedBy(capital).times(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber()
    : input.monthlyWithdrawalPct !== undefined
      ? Decimal.max(0, toDecimal(input.monthlyWithdrawalPct))
          .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
          .toNumber()
      : 0;
  const annualWithdrawalPct = capital.gt(0)
    ? initialWithdrawal
        .times(12)
        .dividedBy(capital)
        .times(100)
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
        .toNumber()
    : Number((monthlyWithdrawalPct * 12).toFixed(2));

  const monthlyNominalReturn = roundMoney(capital.times(monthlyNominalRate));
  const monthlyRealReturn = roundMoney(capital.times(monthlyRealRate));

  let bal = capital;
  let currentWithdrawal = initialWithdrawal;
  let monthsUntilDepletion: number | null = null;
  let endingBalanceAfter30Years = roundMoney(capital);
  const schedule: WithdrawalSchedulePoint[] = [
    { month: 0, year: 0, balance: roundMoney(capital), monthlyWithdrawal: roundMoney(initialWithdrawal) },
  ];

  const chartHorizon = 360; // 30 anos para visualização clara

  for (let m = 1; m <= maxMonths; m += 1) {
    // Rendimento do mês + saque
    bal = bal.times(new Decimal(1).plus(monthlyNominalRate)).minus(currentWithdrawal);

    if (bal.lte(0.01)) {
      if (monthsUntilDepletion === null && (capital.gt(0) || initialWithdrawal.gt(0))) {
        monthsUntilDepletion = m;
      }
      bal = new Decimal(0);
    }

    if (m === chartHorizon) {
      endingBalanceAfter30Years = roundMoney(bal);
    }

    // Registra pontos anuais (e o mês de esgotamento) até 30 anos
    if (m <= chartHorizon && (m % 12 === 0 || m === monthsUntilDepletion)) {
      schedule.push({
        month: m,
        year: Number((m / 12).toFixed(1)),
        balance: roundMoney(bal),
        monthlyWithdrawal: roundMoney(currentWithdrawal),
      });
    }

    if (monthsUntilDepletion !== null && m >= chartHorizon) {
      break;
    }

    if (adjustForInflation && !monthlyInflationRate.isZero()) {
      currentWithdrawal = currentWithdrawal.times(new Decimal(1).plus(monthlyInflationRate));
    }
  }

  if (maxMonths < chartHorizon) {
    endingBalanceAfter30Years = roundMoney(bal);
  }

  const isPerpetual = monthsUntilDepletion === null;
  const preservesPurchasingPower =
    capital.gt(0) && initialWithdrawal.lte(Decimal.max(0, capital.times(monthlyRealRate)));

  return {
    capital: roundMoney(capital),
    monthlyWithdrawalPct,
    annualWithdrawalPct,
    monthlyWithdrawal: roundMoney(initialWithdrawal),
    monthlyNominalReturn,
    monthlyRealReturn,
    isPerpetual,
    preservesPurchasingPower,
    monthsUntilDepletion,
    yearsUntilDepletion:
      monthsUntilDepletion !== null
        ? Number((monthsUntilDepletion / 12).toFixed(1))
        : null,
    endingBalanceAfter30Years,
    schedule,
  };
}

/**
 * Gera uma tabela comparativa de saques mensais para diferentes percentuais (% a.m.).
 */
export function buildWithdrawalComparisonTable(
  capital: number,
  annualReturnRate: number,
  annualInflation: number,
  ratesPct: ReadonlyArray<number> = DEFAULT_WITHDRAWAL_RATES_PCT,
): MonthlyWithdrawalAnalysis[] {
  return ratesPct.map((pct) =>
    computeMonthlyWithdrawalAnalysis({
      capital,
      monthlyWithdrawalPct: pct,
      annualReturnRate,
      annualInflation,
      adjustForInflation: true,
    }),
  );
}
