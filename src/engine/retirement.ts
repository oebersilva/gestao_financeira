import type { Milestone } from '@/domain/types';
import {
  Decimal,
  addMoney,
  divMoney,
  roundMoney,
  subMoney,
  toDecimal,
} from './money';
import { getCurrentMonth, shiftMonth, type WealthBuckets } from './accounting';
import { calculateRealRate, convertRate } from './rates';

export interface RetirementPlanInput {
  /** Apenas patrimônio destinado à aposentadoria (nunca inclui Reserva de Emergência) */
  initialRetirementWealth: number;
  monthlyContribution: number;
  expectedAnnualNominalReturn: number; // ex.: 0.10 = 10% a.a.
  expectedAnnualInflation: number;     // ex.: 0.045 = 4,5% a.a.
  currentAge: number;
  targetRetirementAge: number;
  desiredMonthlyIncomeToday: number;
  estimatedSocialSecurityToday: number;
  safeWithdrawalRateAnnual: number;    // ex.: 0.04 = 4% a.a.
  startMonth?: string;
}

export interface RetirementTimelinePoint {
  age: number;
  yearOffset: number;
  nominalBalance: number;
  realBalance: number;
  totalContributed: number;
  accumulatedYieldReal: number;
  requiredWealthToday: number;
}

export interface RetirementPlanResult {
  realAnnualReturnPct: number;
  yearsToTarget: number;
  netMonthlyIncomeNeededToday: number;
  requiredWealthToday: number;
  requiredWealthNominalAtTarget: number;
  projectedNominalWealth: number;
  projectedRealWealth: number;
  totalContributed: number;
  realAccumulatedYield: number;
  potentialMonthlyIncomeToday: number;
  potentialMonthlyIncomeNominal: number;
  requiredMonthlyContribution: number;
  estimatedIndependenceAge: number | null;
  estimatedIndependenceMonth: string | null;
  targetAchievedPct: number;
  timeline: RetirementTimelinePoint[];
}

/**
 * Calculadora completa de Aposentadoria e Independência Financeira.
 * Separa claramente patrimônio nominal vs. poder de compra real (valores de hoje).
 */
export function computeRetirementPlan(
  input: RetirementPlanInput,
): RetirementPlanResult {
  const startMonth = input.startMonth ?? getCurrentMonth();
  const initial = Decimal.max(0, toDecimal(input.initialRetirementWealth));
  const contribution = Decimal.max(0, toDecimal(input.monthlyContribution));
  const swr = Decimal.max(new Decimal('0.005'), toDecimal(input.safeWithdrawalRateAnnual));
  const yearsToTarget = Math.max(0, Math.round(input.targetRetirementAge - input.currentAge));

  const realAnnual = calculateRealRate(
    input.expectedAnnualNominalReturn,
    input.expectedAnnualInflation,
  );
  const monthlyNominal =
    input.expectedAnnualNominalReturn === 0
      ? new Decimal(0)
      : convertRate(input.expectedAnnualNominalReturn, 'annual', 'monthly');
  const monthlyReal = realAnnual.isZero()
    ? new Decimal(0)
    : convertRate(realAnnual, 'annual', 'monthly');
  const monthlyInflation =
    input.expectedAnnualInflation === 0
      ? new Decimal(0)
      : convertRate(input.expectedAnnualInflation, 'annual', 'monthly');

  const netIncomeNeededToday = Decimal.max(
    0,
    subMoney(input.desiredMonthlyIncomeToday, input.estimatedSocialSecurityToday),
  );
  const requiredWealthToday = netIncomeNeededToday.times(12).dividedBy(swr);
  const inflationToTarget =
    yearsToTarget > 0 && !monthlyInflation.isZero()
      ? new Decimal(1).plus(monthlyInflation).pow(yearsToTarget * 12)
      : new Decimal(1);
  const requiredWealthNominalAtTarget = requiredWealthToday.times(inflationToTarget);

  let nomBal = initial;
  let realBal = initial;
  let contributed = initial;
  const timeline: RetirementTimelinePoint[] = [
    {
      age: input.currentAge,
      yearOffset: 0,
      nominalBalance: roundMoney(nomBal),
      realBalance: roundMoney(realBal),
      totalContributed: roundMoney(contributed),
      accumulatedYieldReal: 0,
      requiredWealthToday: roundMoney(requiredWealthToday),
    },
  ];

  const totalMonths = yearsToTarget * 12;
  for (let m = 1; m <= totalMonths; m += 1) {
    nomBal = nomBal.times(new Decimal(1).plus(monthlyNominal)).plus(contribution);
    realBal = realBal.times(new Decimal(1).plus(monthlyReal)).plus(contribution);
    contributed = contributed.plus(contribution);

    if (m % 12 === 0) {
      const year = m / 12;
      timeline.push({
        age: input.currentAge + year,
        yearOffset: year,
        nominalBalance: roundMoney(nomBal),
        realBalance: roundMoney(realBal),
        totalContributed: roundMoney(contributed),
        accumulatedYieldReal: roundMoney(realBal.minus(contributed)),
        requiredWealthToday: roundMoney(requiredWealthToday),
      });
    }
  }

  // Aporte mensal necessário em termos reais para atingir `requiredWealthToday`
  let requiredMonthlyContribution = new Decimal(0);
  if (totalMonths > 0) {
    const initialFutureReal = initial.times(new Decimal(1).plus(monthlyReal).pow(totalMonths));
    const gap = requiredWealthToday.minus(initialFutureReal);
    if (gap.gt(0)) {
      if (monthlyReal.isZero()) {
        requiredMonthlyContribution = gap.dividedBy(totalMonths);
      } else {
        const factor = new Decimal(1).plus(monthlyReal).pow(totalMonths).minus(1).dividedBy(monthlyReal);
        requiredMonthlyContribution = gap.dividedBy(factor);
      }
    }
  }

  // Estima a idade de independência mantendo o aporte atual (varre até 100 anos)
  let estimatedIndependenceAge: number | null = null;
  let estimatedIndependenceMonth: string | null = null;
  if (requiredWealthToday.lte(0) || initial.gte(requiredWealthToday)) {
    estimatedIndependenceAge = input.currentAge;
    estimatedIndependenceMonth = startMonth;
  } else {
    const maxScanMonths = Math.max(0, (100 - input.currentAge) * 12);
    let scanBal = initial;
    for (let m = 1; m <= maxScanMonths; m += 1) {
      scanBal = scanBal.times(new Decimal(1).plus(monthlyReal)).plus(contribution);
      if (scanBal.gte(requiredWealthToday)) {
        estimatedIndependenceAge = Number((input.currentAge + m / 12).toFixed(1));
        estimatedIndependenceMonth = shiftMonth(startMonth, m);
        break;
      }
    }
  }

  const potentialMonthlyIncomeToday = realBal.times(swr).dividedBy(12);
  const potentialMonthlyIncomeNominal = nomBal.times(swr).dividedBy(12);
  const targetAchievedPct = requiredWealthToday.gt(0)
    ? roundMoney(divMoney(realBal, requiredWealthToday).times(100))
    : 100;

  return {
    realAnnualReturnPct: realAnnual.times(100).toDecimalPlaces(2).toNumber(),
    yearsToTarget,
    netMonthlyIncomeNeededToday: roundMoney(netIncomeNeededToday),
    requiredWealthToday: roundMoney(requiredWealthToday),
    requiredWealthNominalAtTarget: roundMoney(requiredWealthNominalAtTarget),
    projectedNominalWealth: roundMoney(nomBal),
    projectedRealWealth: roundMoney(realBal),
    totalContributed: roundMoney(contributed),
    realAccumulatedYield: roundMoney(realBal.minus(contributed)),
    potentialMonthlyIncomeToday: roundMoney(potentialMonthlyIncomeToday),
    potentialMonthlyIncomeNominal: roundMoney(potentialMonthlyIncomeNominal),
    requiredMonthlyContribution: roundMoney(requiredMonthlyContribution),
    estimatedIndependenceAge,
    estimatedIndependenceMonth,
    targetAchievedPct,
    timeline,
  };
}

export interface WithdrawalInput {
  startingWealth: number;
  expectedAnnualNominalReturn: number;
  expectedAnnualInflation: number;
  monthlyWithdrawalToday: number;
  percentageAnnualRate: number; // ex.: 0.04 = 4% a.a.
  retirementStartAge: number;
  horizonAge: number; // ex.: 100, 105, 110
}

export interface WithdrawalStrategyResult {
  initialMonthlyIncomeToday: number;
  finalMonthlyIncomeToday: number;
  depletionAge: number | null; // null = nunca esgota até horizonAge
  yearsSustained: number;
  remainingWealthNominal: number;
  remainingWealthToday: number;
}

export interface WithdrawalTimelinePoint {
  age: number;
  fixedRealBalance: number;
  inflationRealBalance: number;
  percentageRealBalance: number;
  fixedRealIncome: number;
  inflationRealIncome: number;
  percentageRealIncome: number;
}

export interface WithdrawalComparisonResult {
  fixedNominal: WithdrawalStrategyResult;
  inflationAdjusted: WithdrawalStrategyResult;
  percentage: WithdrawalStrategyResult;
  timeline: WithdrawalTimelinePoint[];
}

/**
 * Simula a fase de usufruto até 100+ anos comparando 3 estratégias:
 * 1. Retirada fixa nominal (perde poder de compra ao longo do tempo)
 * 2. Retirada corrigida pela inflação (preserva poder de compra real)
 * 3. Retirada percentual do patrimônio (nunca esgota matematicamente)
 */
export function simulateWithdrawalPhase(
  input: WithdrawalInput,
): WithdrawalComparisonResult {
  const start = Decimal.max(0, toDecimal(input.startingWealth));
  const years = Math.max(1, Math.round(input.horizonAge - input.retirementStartAge));
  const totalMonths = years * 12;

  const monthlyNominal =
    input.expectedAnnualNominalReturn === 0
      ? new Decimal(0)
      : convertRate(input.expectedAnnualNominalReturn, 'annual', 'monthly');
  const monthlyInflation =
    input.expectedAnnualInflation === 0
      ? new Decimal(0)
      : convertRate(input.expectedAnnualInflation, 'annual', 'monthly');
  const pctMonthlyRate = Decimal.max(0, toDecimal(input.percentageAnnualRate)).dividedBy(12);
  const baseWithdrawal = Decimal.max(0, toDecimal(input.monthlyWithdrawalToday));

  let fixedBal = start;
  let infBal = start;
  let pctBal = start;

  let fixedDepletionAge: number | null = start.lte(0) ? input.retirementStartAge : null;
  let infDepletionAge: number | null = start.lte(0) ? input.retirementStartAge : null;
  let lastFixedRealInc = baseWithdrawal;
  let lastInfRealInc = baseWithdrawal;
  let lastPctRealInc = start.times(pctMonthlyRate);

  const timeline: WithdrawalTimelinePoint[] = [
    {
      age: input.retirementStartAge,
      fixedRealBalance: roundMoney(start),
      inflationRealBalance: roundMoney(start),
      percentageRealBalance: roundMoney(start),
      fixedRealIncome: roundMoney(baseWithdrawal),
      inflationRealIncome: roundMoney(baseWithdrawal),
      percentageRealIncome: roundMoney(start.times(pctMonthlyRate)),
    },
  ];

  let inflFactor = new Decimal(1);
  for (let m = 1; m <= totalMonths; m += 1) {
    inflFactor = inflFactor.times(new Decimal(1).plus(monthlyInflation));
    const ageNow = input.retirementStartAge + m / 12;

    // 1. Retirada fixa nominal
    const fixedDrawNominal = baseWithdrawal;
    if (fixedBal.gt(0)) {
      fixedBal = fixedBal.times(new Decimal(1).plus(monthlyNominal)).minus(fixedDrawNominal);
      if (fixedBal.lte(0)) {
        fixedBal = new Decimal(0);
        if (fixedDepletionAge === null) fixedDepletionAge = Number(ageNow.toFixed(1));
      }
      lastFixedRealInc = fixedDrawNominal.dividedBy(inflFactor);
    } else {
      lastFixedRealInc = new Decimal(0);
    }

    // 2. Retirada corrigida pela inflação
    const infDrawNominal = baseWithdrawal.times(inflFactor);
    if (infBal.gt(0)) {
      infBal = infBal.times(new Decimal(1).plus(monthlyNominal)).minus(infDrawNominal);
      if (infBal.lte(0)) {
        infBal = new Decimal(0);
        if (infDepletionAge === null) infDepletionAge = Number(ageNow.toFixed(1));
      }
      lastInfRealInc = baseWithdrawal;
    } else {
      lastInfRealInc = new Decimal(0);
    }

    // 3. Retirada percentual do patrimônio
    const pctDrawNominal = pctBal.times(pctMonthlyRate);
    pctBal = Decimal.max(0, pctBal.times(new Decimal(1).plus(monthlyNominal)).minus(pctDrawNominal));
    lastPctRealInc = pctDrawNominal.dividedBy(inflFactor);

    if (m % 12 === 0) {
      timeline.push({
        age: input.retirementStartAge + m / 12,
        fixedRealBalance: roundMoney(fixedBal.dividedBy(inflFactor)),
        inflationRealBalance: roundMoney(infBal.dividedBy(inflFactor)),
        percentageRealBalance: roundMoney(pctBal.dividedBy(inflFactor)),
        fixedRealIncome: roundMoney(lastFixedRealInc),
        inflationRealIncome: roundMoney(lastInfRealInc),
        percentageRealIncome: roundMoney(lastPctRealInc),
      });
    }
  }

  return {
    fixedNominal: {
      initialMonthlyIncomeToday: roundMoney(baseWithdrawal),
      finalMonthlyIncomeToday: roundMoney(lastFixedRealInc),
      depletionAge: fixedDepletionAge,
      yearsSustained:
        fixedDepletionAge === null
          ? years
          : Math.max(0, Number((fixedDepletionAge - input.retirementStartAge).toFixed(1))),
      remainingWealthNominal: roundMoney(fixedBal),
      remainingWealthToday: roundMoney(fixedBal.dividedBy(inflFactor)),
    },
    inflationAdjusted: {
      initialMonthlyIncomeToday: roundMoney(baseWithdrawal),
      finalMonthlyIncomeToday: roundMoney(lastInfRealInc),
      depletionAge: infDepletionAge,
      yearsSustained:
        infDepletionAge === null
          ? years
          : Math.max(0, Number((infDepletionAge - input.retirementStartAge).toFixed(1))),
      remainingWealthNominal: roundMoney(infBal),
      remainingWealthToday: roundMoney(infBal.dividedBy(inflFactor)),
    },
    percentage: {
      initialMonthlyIncomeToday: roundMoney(start.times(pctMonthlyRate)),
      finalMonthlyIncomeToday: roundMoney(lastPctRealInc),
      depletionAge: null,
      yearsSustained: years,
      remainingWealthNominal: roundMoney(pctBal),
      remainingWealthToday: roundMoney(pctBal.dividedBy(inflFactor)),
    },
    timeline,
  };
}

export interface StressTestResult {
  id: string;
  title: string;
  description: string;
  severity: 'low' | 'medium' | 'high';
  projectedRealWealth: number;
  deltaRealWealth: number;
  estimatedIndependenceAge: number | null;
  delayYears: number | null;
  withdrawalDepletionAge: number | null;
  impactSummary: string;
}

function runCustomTrajectoryReal(params: {
  initial: number;
  contribution: number;
  annualNominalReturn: number;
  annualInflation: number;
  years: number;
  pauseMonths?: number;
  shockMonth?: number;
  shockDropPct?: number;
  extraWithdrawalPct?: number;
}): number {
  const realAnnual = calculateRealRate(params.annualNominalReturn, params.annualInflation);
  const monthlyReal = realAnnual.isZero()
    ? new Decimal(0)
    : convertRate(realAnnual, 'annual', 'monthly');

  let bal = Decimal.max(0, toDecimal(params.initial));
  const totalMonths = Math.max(0, Math.round(params.years * 12));

  for (let m = 1; m <= totalMonths; m += 1) {
    const contrib =
      params.pauseMonths && m <= params.pauseMonths
        ? new Decimal(0)
        : Decimal.max(0, toDecimal(params.contribution));
    bal = bal.times(new Decimal(1).plus(monthlyReal)).plus(contrib);

    if (params.shockMonth && m === params.shockMonth && params.shockDropPct) {
      bal = bal.times(new Decimal(1).minus(params.shockDropPct));
    }
    if (params.extraWithdrawalPct && params.shockMonth && m === params.shockMonth) {
      bal = Decimal.max(0, bal.times(new Decimal(1).minus(params.extraWithdrawalPct)));
    }
  }
  return roundMoney(bal);
}

/**
 * Executa os 7 testes de estresse exigidos na Seção 7.5 sobre o plano real do usuário.
 */
export function runStressTests(
  basePlan: RetirementPlanInput,
  severityScale: 'moderate' | 'severe' = 'moderate',
): StressTestResult[] {
  const base = computeRetirementPlan(basePlan);
  const k = severityScale === 'severe' ? 1.5 : 1;

  const returnDrop = 0.02 * k;
  const inflationSpike = 0.025 * k;
  const pauseMonths = Math.round(18 * k);
  const marketCrashPct = Math.min(0.55, 0.25 * k);
  const extraRedemptionPct = Math.min(0.35, 0.15 * k);
  const expenseIncreasePct = 0.2 * k;
  const longerHorizonAge = severityScale === 'severe' ? 115 : 110;

  const calcDelay = (altAge: number | null): number | null => {
    if (altAge === null || base.estimatedIndependenceAge === null) return null;
    return Number((altAge - base.estimatedIndependenceAge).toFixed(1));
  };

  const makeSeverity = (delta: number): 'low' | 'medium' | 'high' => {
    if (base.projectedRealWealth <= 0) return 'low';
    const pctLoss = Math.abs(Math.min(0, delta)) / base.projectedRealWealth;
    if (pctLoss >= 0.25) return 'high';
    if (pctLoss >= 0.1) return 'medium';
    return 'low';
  };

  // 1. Rentabilidade abaixo do esperado
  const s1Input = {
    ...basePlan,
    expectedAnnualNominalReturn: Math.max(-0.5, basePlan.expectedAnnualNominalReturn - returnDrop),
  };
  const s1 = computeRetirementPlan(s1Input);
  const s1Delta = roundMoney(subMoney(s1.projectedRealWealth, base.projectedRealWealth));

  // 2. Inflação elevada
  const s2Input = {
    ...basePlan,
    expectedAnnualInflation: basePlan.expectedAnnualInflation + inflationSpike,
  };
  const s2 = computeRetirementPlan(s2Input);
  const s2Delta = roundMoney(subMoney(s2.projectedRealWealth, base.projectedRealWealth));

  // 3. Interrupção de aportes
  const s3Real = runCustomTrajectoryReal({
    initial: basePlan.initialRetirementWealth,
    contribution: basePlan.monthlyContribution,
    annualNominalReturn: basePlan.expectedAnnualNominalReturn,
    annualInflation: basePlan.expectedAnnualInflation,
    years: base.yearsToTarget,
    pauseMonths,
  });
  const s3Delta = roundMoney(subMoney(s3Real, base.projectedRealWealth));
  const s3Delay = Number((pauseMonths / 12).toFixed(1));

  // 4. Resgate extraordinário no ano 3
  const s4Real = runCustomTrajectoryReal({
    initial: basePlan.initialRetirementWealth,
    contribution: basePlan.monthlyContribution,
    annualNominalReturn: basePlan.expectedAnnualNominalReturn,
    annualInflation: basePlan.expectedAnnualInflation,
    years: base.yearsToTarget,
    shockMonth: Math.min(36, Math.max(1, base.yearsToTarget * 12)),
    extraWithdrawalPct: extraRedemptionPct,
  });
  const s4Delta = roundMoney(subMoney(s4Real, base.projectedRealWealth));

  // 5. Período de perdas (crise de mercado no ano 3)
  const s5Real = runCustomTrajectoryReal({
    initial: basePlan.initialRetirementWealth,
    contribution: basePlan.monthlyContribution,
    annualNominalReturn: basePlan.expectedAnnualNominalReturn,
    annualInflation: basePlan.expectedAnnualInflation,
    years: base.yearsToTarget,
    shockMonth: Math.min(36, Math.max(1, base.yearsToTarget * 12)),
    shockDropPct: marketCrashPct,
  });
  const s5Delta = roundMoney(subMoney(s5Real, base.projectedRealWealth));

  // 6. Aumento das despesas na aposentadoria
  const s6Input = {
    ...basePlan,
    desiredMonthlyIncomeToday: basePlan.desiredMonthlyIncomeToday * (1 + expenseIncreasePct),
  };
  const s6 = computeRetirementPlan(s6Input);
  const s6Delay = calcDelay(s6.estimatedIndependenceAge);

  // 7. Maior longevidade (usufruto até 110 / 115 anos)
  const s7Withdraw = simulateWithdrawalPhase({
    startingWealth: base.projectedRealWealth,
    expectedAnnualNominalReturn: basePlan.expectedAnnualNominalReturn,
    expectedAnnualInflation: basePlan.expectedAnnualInflation,
    monthlyWithdrawalToday: base.netMonthlyIncomeNeededToday,
    percentageAnnualRate: basePlan.safeWithdrawalRateAnnual,
    retirementStartAge: basePlan.targetRetirementAge,
    horizonAge: longerHorizonAge,
  });

  return [
    {
      id: 'lower_return',
      title: 'Rentabilidade abaixo do esperado',
      description: `Queda permanente de ${(returnDrop * 100).toFixed(1)} p.p. ao ano nos retornos.`,
      severity: makeSeverity(s1Delta),
      projectedRealWealth: s1.projectedRealWealth,
      deltaRealWealth: s1Delta,
      estimatedIndependenceAge: s1.estimatedIndependenceAge,
      delayYears: calcDelay(s1.estimatedIndependenceAge),
      withdrawalDepletionAge: null,
      impactSummary:
        s1Delta < 0
          ? `Reduz o patrimônio real final e pode exigir maior aporte mensal.`
          : 'Impacto mínimo no horizonte atual.',
    },
    {
      id: 'high_inflation',
      title: 'Inflação elevada',
      description: `Inflação média +${(inflationSpike * 100).toFixed(1)} p.p. acima do previsto.`,
      severity: makeSeverity(s2Delta),
      projectedRealWealth: s2.projectedRealWealth,
      deltaRealWealth: s2Delta,
      estimatedIndependenceAge: s2.estimatedIndependenceAge,
      delayYears: calcDelay(s2.estimatedIndependenceAge),
      withdrawalDepletionAge: null,
      impactSummary: 'Corrói o poder de compra real exigindo mais ativos reais (IPCA+/ações).',
    },
    {
      id: 'contribution_pause',
      title: 'Interrupção de aportes',
      description: `${pauseMonths} meses sem novos aportes (ex.: desemprego ou transição).`,
      severity: makeSeverity(s3Delta),
      projectedRealWealth: s3Real,
      deltaRealWealth: s3Delta,
      estimatedIndependenceAge:
        base.estimatedIndependenceAge !== null
          ? Number((base.estimatedIndependenceAge + s3Delay).toFixed(1))
          : null,
      delayYears: s3Delay,
      withdrawalDepletionAge: null,
      impactSummary: 'Por isso a Reserva de Emergência deve ficar separada da aposentadoria.',
    },
    {
      id: 'extra_redemption',
      title: 'Resgate extraordinário',
      description: `Retirada inesperada de ${Math.round(extraRedemptionPct * 100)}% do patrimônio no ano 3.`,
      severity: makeSeverity(s4Delta),
      projectedRealWealth: s4Real,
      deltaRealWealth: s4Delta,
      estimatedIndependenceAge: null,
      delayYears: null,
      withdrawalDepletionAge: null,
      impactSummary: 'Interrompe o efeito dos juros compostos sobre o valor resgatado.',
    },
    {
      id: 'market_drawdown',
      title: 'Período de perdas (crise)',
      description: `Queda abrupta de ${Math.round(marketCrashPct * 100)}% nos ativos de risco no ano 3.`,
      severity: makeSeverity(s5Delta),
      projectedRealWealth: s5Real,
      deltaRealWealth: s5Delta,
      estimatedIndependenceAge: null,
      delayYears: null,
      withdrawalDepletionAge: null,
      impactSummary: 'Diversificação e manutenção dos aportes mitigam o impacto no longo prazo.',
    },
    {
      id: 'higher_expenses',
      title: 'Aumento das despesas',
      description: `Padrão de vida desejado sobe ${Math.round(expenseIncreasePct * 100)}%.`,
      severity: s6Delay !== null && s6Delay >= 4 ? 'high' : 'medium',
      projectedRealWealth: base.projectedRealWealth,
      deltaRealWealth: roundMoney(subMoney(base.requiredWealthToday, s6.requiredWealthToday)),
      estimatedIndependenceAge: s6.estimatedIndependenceAge,
      delayYears: s6Delay,
      withdrawalDepletionAge: null,
      impactSummary: `Exige patrimônio alvo de hoje de R$ ${s6.requiredWealthToday.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}.`,
    },
    {
      id: 'longevity',
      title: `Maior longevidade (até ${longerHorizonAge} anos)`,
      description: `Testa se o patrimônio suporta viver até ${longerHorizonAge} anos com retirada corrigida pela inflação.`,
      severity: s7Withdraw.inflationAdjusted.depletionAge !== null ? 'high' : 'low',
      projectedRealWealth: s7Withdraw.inflationAdjusted.remainingWealthToday,
      deltaRealWealth: 0,
      estimatedIndependenceAge: base.estimatedIndependenceAge,
      delayYears: null,
      withdrawalDepletionAge: s7Withdraw.inflationAdjusted.depletionAge,
      impactSummary:
        s7Withdraw.inflationAdjusted.depletionAge !== null
          ? `Atenção: patrimônio esgotaria por volta dos ${s7Withdraw.inflationAdjusted.depletionAge} anos.`
          : `Sustentável até os ${longerHorizonAge} anos sem esgotar.`,
    },
  ];
}

export interface MilestoneProgressItem {
  milestone: Milestone;
  currentAmount: number;
  remainingAmount: number;
  progressPct: number;
  achieved: boolean;
  estimatedMonths: number | null;
  estimatedMonth: string | null;
  estimatedAge: number | null;
}

/**
 * Calcula o progresso e a previsão de conquista de cada marco patrimonial.
 */
export function computeMilestonesProgress(
  milestones: ReadonlyArray<Milestone>,
  buckets: WealthBuckets,
  monthlyContribution: number,
  realAnnualReturn: number,
  currentAge: number,
  startMonth: string = getCurrentMonth(),
): MilestoneProgressItem[] {
  const monthlyReal =
    realAnnualReturn > -1 && realAnnualReturn !== 0
      ? convertRate(realAnnualReturn, 'annual', 'monthly')
      : new Decimal(0);
  const contribution = Decimal.max(0, toDecimal(monthlyContribution));

  return [...milestones]
    .sort((a, b) => a.targetAmount - b.targetAmount)
    .map((m) => {
      let current = m.currentAmountOverride ?? 0;
      if (m.currentAmountOverride === undefined) {
        if (m.purpose === 'emergency_reserve') current = buckets.emergencyReserveTotal;
        else if (m.purpose === 'goal') current = buckets.goalInvestedTotal;
        else if (m.purpose === 'retirement') current = buckets.retirementInvestedTotal;
        else if (m.type === 'net_worth') {
          current = addMoney(buckets.operationalBalance, buckets.investedTotal).toNumber();
        } else {
          current = buckets.investedTotal;
        }
      }

      const target = Decimal.max(1, toDecimal(m.targetAmount));
      const curDec = Decimal.max(0, toDecimal(current));
      const remaining = Decimal.max(0, subMoney(target, curDec));
      const progressPct = roundMoney(divMoney(curDec, target).times(100));
      const achieved = curDec.gte(target);

      let estimatedMonths: number | null = achieved ? 0 : null;
      let estimatedMonth: string | null = achieved ? startMonth : null;
      let estimatedAge: number | null = achieved ? currentAge : null;

      if (!achieved && (contribution.gt(0) || monthlyReal.gt(0))) {
        let bal = curDec;
        const maxMonths = 600;
        for (let mo = 1; mo <= maxMonths; mo += 1) {
          bal = bal.times(new Decimal(1).plus(monthlyReal)).plus(contribution);
          if (bal.gte(target)) {
            estimatedMonths = mo;
            estimatedMonth = shiftMonth(startMonth, mo);
            estimatedAge = Number((currentAge + mo / 12).toFixed(1));
            break;
          }
        }
      }

      return {
        milestone: m,
        currentAmount: roundMoney(curDec),
        remainingAmount: roundMoney(remaining),
        progressPct: Math.min(100, progressPct),
        achieved,
        estimatedMonths,
        estimatedMonth,
        estimatedAge,
      };
    });
}
