import { describe, expect, it } from 'vitest';
import { DEFAULT_MILESTONES } from '@/domain/defaults';
import {
  computeMilestonesProgress,
  computeRetirementPlan,
  runStressTests,
  simulateWithdrawalPhase,
} from '@/engine/retirement';

describe('engine/retirement', () => {
  const basePlan = {
    initialRetirementWealth: 100000,
    monthlyContribution: 3000,
    expectedAnnualNominalReturn: 0.1,
    expectedAnnualInflation: 0.045,
    currentAge: 35,
    targetRetirementAge: 55,
    desiredMonthlyIncomeToday: 10000,
    estimatedSocialSecurityToday: 0,
    safeWithdrawalRateAnnual: 0.04,
    startMonth: '2026-06',
  };

  it('separa patrimônio nominal de poder de compra real e considera benefício previdenciário', () => {
    const plan = computeRetirementPlan(basePlan);
    expect(plan.yearsToTarget).toBe(20);
    expect(plan.requiredWealthToday).toBe(3_000_000); // 10k * 12 / 0.04
    expect(plan.projectedNominalWealth).toBeGreaterThan(plan.projectedRealWealth);
    expect(plan.potentialMonthlyIncomeNominal).toBeGreaterThan(plan.potentialMonthlyIncomeToday);
    expect(plan.realAnnualReturnPct).toBeCloseTo((1.1 / 1.045 - 1) * 100, 1);

    const withInss = computeRetirementPlan({
      ...basePlan,
      estimatedSocialSecurityToday: 2000,
    });
    expect(withInss.requiredWealthToday).toBe(2_400_000); // 8k * 12 / 0.04
    expect(withInss.requiredMonthlyContribution).toBeLessThan(plan.requiredMonthlyContribution);
  });

  it('trata taxa real zero sem divisão por zero no aporte necessário', () => {
    const plan = computeRetirementPlan({
      ...basePlan,
      expectedAnnualNominalReturn: 0.045,
      expectedAnnualInflation: 0.045,
      initialRetirementWealth: 0,
      desiredMonthlyIncomeToday: 4000,
      safeWithdrawalRateAnnual: 0.04,
      targetRetirementAge: 45, // 10 anos = 120 meses, meta = 1.2M
    });
    expect(plan.realAnnualReturnPct).toBe(0);
    expect(plan.requiredMonthlyContribution).toBeCloseTo(10000, 0);
  });

  it('simula 3 estratégias de retirada até 100+ anos e detecta esgotamento', () => {
    // Retirada agressiva (12% a.a.) deve esgotar na corrigida pela inflação, mas NÃO na percentual
    const res = simulateWithdrawalPhase({
      startingWealth: 1_000_000,
      expectedAnnualNominalReturn: 0.08,
      expectedAnnualInflation: 0.045,
      monthlyWithdrawalToday: 10000,
      percentageAnnualRate: 0.04,
      retirementStartAge: 60,
      horizonAge: 105,
    });

    expect(res.inflationAdjusted.depletionAge).not.toBeNull();
    expect(res.inflationAdjusted.depletionAge!).toBeLessThan(105);
    expect(res.percentage.depletionAge).toBeNull();
    expect(res.percentage.remainingWealthToday).toBeGreaterThan(0);
    expect(res.fixedNominal.finalMonthlyIncomeToday).toBeLessThan(
      res.fixedNominal.initialMonthlyIncomeToday,
    );
  });

  it('executa todos os 7 testes de estresse com impactos direcionais coerentes', () => {
    const results = runStressTests(basePlan, 'moderate');
    expect(results).toHaveLength(7);
    const ids = results.map((r) => r.id);
    expect(ids).toEqual([
      'lower_return',
      'high_inflation',
      'contribution_pause',
      'extra_redemption',
      'market_drawdown',
      'higher_expenses',
      'longevity',
    ]);
    expect(results[0].deltaRealWealth).toBeLessThan(0);
    expect(results[1].deltaRealWealth).toBeLessThan(0);
    expect(results[2].delayYears!).toBeGreaterThan(0);
  });

  it('calcula progresso de marcos patrimoniais e trata aporte/taxa zero', () => {
    const items = computeMilestonesProgress(
      DEFAULT_MILESTONES,
      {
        operationalBalance: 5000,
        emergencyReserveTotal: 25000,
        retirementInvestedTotal: 60000,
        goalInvestedTotal: 10000,
        investedTotal: 95000,
      },
      2000,
      0.05,
      35,
      '2026-06',
    );
    expect(items[0].achieved).toBe(true); // 10k conquistado (retirement = 60k)
    expect(items[1].achieved).toBe(true); // 50k conquistado
    expect(items[2].achieved).toBe(false); // 100k em progresso (60%)
    expect(items[2].progressPct).toBe(60);
    expect(items[2].estimatedMonths).toBeGreaterThan(0);

    const zeroGrowth = computeMilestonesProgress(
      [DEFAULT_MILESTONES[5]],
      {
        operationalBalance: 0,
        emergencyReserveTotal: 0,
        retirementInvestedTotal: 0,
        goalInvestedTotal: 0,
        investedTotal: 0,
      },
      0,
      0,
      35,
    );
    expect(zeroGrowth[0].estimatedMonths).toBeNull();
  });
});
