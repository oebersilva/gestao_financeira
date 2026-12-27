import { describe, expect, it } from 'vitest';
import {
  buildWithdrawalComparisonTable,
  computeMonthlyWithdrawalAnalysis,
  computeTargetCapitalForMonthlyIncome,
  runInvestmentSimulation,
  type InvestmentSimulatorInput,
} from '@/engine/simulator';

const base: InvestmentSimulatorInput = {
  mode: 'future_value',
  initialCapital: 10000,
  contributionAmount: 1000,
  contributionFrequency: 'monthly',
  contributionTiming: 'end',
  rateValue: 0.01,
  rateUnit: 'monthly',
  termValue: 12,
  termUnit: 'months',
  annualInflation: 0.045,
  incomeTaxMode: 'exempt',
};

describe('engine/simulator', () => {
  it('trata capital zero, aporte zero, taxa zero e prazo zero sem NaN ou divisão por zero', () => {
    const zeroRate = runInvestmentSimulation({
      ...base,
      rateValue: 0,
    });
    expect(zeroRate.grossFutureValue).toBe(22000);
    expect(zeroRate.grossYield).toBe(0);
    expect(zeroRate.nominalReturnPct).toBe(0);

    const zeroAll = runInvestmentSimulation({
      ...base,
      initialCapital: 0,
      contributionAmount: 0,
      rateValue: 0,
      termValue: 0,
    });
    expect(zeroAll.grossFutureValue).toBe(0);
    expect(Number.isFinite(zeroAll.realReturnPct)).toBe(true);
  });

  it('suporta taxas negativas válidas e diferencia BEGIN vs END', () => {
    const neg = runInvestmentSimulation({
      ...base,
      contributionAmount: 0,
      rateValue: -0.02,
      termValue: 6,
    });
    expect(neg.grossFutureValue).toBeCloseTo(10000 * Math.pow(0.98, 6), 1);

    const endRes = runInvestmentSimulation({ ...base, contributionTiming: 'end' });
    const begRes = runInvestmentSimulation({ ...base, contributionTiming: 'begin' });
    expect(begRes.grossFutureValue).toBeGreaterThan(endRes.grossFutureValue);
  });

  it('executa as 4 modalidades com consistência e gera payload válido para HP12C', () => {
    const fvRes = runInvestmentSimulation(base);
    const target = fvRes.grossFutureValue;

    const pmtRes = runInvestmentSimulation({
      ...base,
      mode: 'required_contribution',
      targetFutureValue: target,
    });
    expect(pmtRes.solvedValue).toBeCloseTo(1000, 0);

    const termRes = runInvestmentSimulation({
      ...base,
      mode: 'required_term',
      targetFutureValue: target,
    });
    expect(termRes.months).toBe(12);

    const rateRes = runInvestmentSimulation({
      ...base,
      mode: 'required_rate',
      targetFutureValue: target,
    });
    expect(rateRes.effectiveMonthlyRatePct).toBeCloseTo(1, 1);

    // Payload de transferência para HP12C segue convenção de sinais
    expect(fvRes.hp12cTransferParams.pv).toBe(-10000);
    expect(fvRes.hp12cTransferParams.pmt).toBe(-1000);
    expect(fvRes.hp12cTransferParams.fv).toBeGreaterThan(22000);
  });

  it('aplica imposto regressivo BR e calcula poder de compra real menor que nominal', () => {
    const taxed = runInvestmentSimulation({
      ...base,
      termValue: 3,
      termUnit: 'years',
      incomeTaxMode: 'regressive_br',
      annualInflation: 0.05,
    });
    expect(taxed.estimatedTax).toBeGreaterThan(0);
    expect(taxed.netFutureValue).toBeLessThan(taxed.grossFutureValue);
    expect(taxed.realNetFutureValue).toBeLessThan(taxed.netFutureValue);
  });

  it('calcula patrimônio necessário para renda passiva mensal e compara taxas de saque', () => {
    expect(computeTargetCapitalForMonthlyIncome(5000, 1)).toBe(500000);
    expect(computeTargetCapitalForMonthlyIncome(5000, 0.5)).toBe(1000000);
    expect(computeTargetCapitalForMonthlyIncome(5000, 0)).toBe(0);

    // Saque de 0,4% a.m. em carteira que rende 10,5% a.a. com 4,5% inflação é perpétuo real
    const perpetual = computeMonthlyWithdrawalAnalysis({
      capital: 500000,
      monthlyWithdrawalPct: 0.4,
      annualReturnRate: 0.105,
      annualInflation: 0.045,
      adjustForInflation: true,
    });
    expect(perpetual.monthlyWithdrawal).toBe(2000);
    expect(perpetual.isPerpetual).toBe(true);
    expect(perpetual.preservesPurchasingPower).toBe(true);
    expect(perpetual.monthsUntilDepletion).toBeNull();

    // Saque de 2% a.m. consome o principal e termina em prazo finito
    const depleting = computeMonthlyWithdrawalAnalysis({
      capital: 500000,
      monthlyWithdrawalPct: 2,
      annualReturnRate: 0.105,
      annualInflation: 0.045,
      adjustForInflation: true,
    });
    expect(depleting.monthlyWithdrawal).toBe(10000);
    expect(depleting.isPerpetual).toBe(false);
    expect(depleting.monthsUntilDepletion).not.toBeNull();
    expect(depleting.monthsUntilDepletion!).toBeGreaterThan(24);
    expect(depleting.monthsUntilDepletion!).toBeLessThan(120);

    const table = buildWithdrawalComparisonTable(500000, 0.105, 0.045);
    expect(table).toHaveLength(6);
    expect(table[0].monthlyWithdrawalPct).toBe(0.33);
    expect(table[5].monthlyWithdrawalPct).toBe(2);
    expect(table[5].monthlyWithdrawal).toBe(10000);

    // Regressão: capital zero deve preservar percentuais distintos (evita cards fantasmas 0,0%)
    const zeroTable = buildWithdrawalComparisonTable(0, 0.105, 0.045, [0.5, 1.0, 1.5]);
    expect(zeroTable).toHaveLength(3);
    expect(zeroTable.map((r) => r.monthlyWithdrawalPct)).toEqual([0.5, 1, 1.5]);
    expect(zeroTable.every((r) => r.monthlyWithdrawal === 0)).toBe(true);
    expect(zeroTable.every((r) => r.monthsUntilDepletion === null)).toBe(true);
  });

  it('suporta aportes pontuais extras e meses sem aporte (skip) com precisão contábil', () => {
    const baseInput = {
      mode: 'future_value' as const,
      initialCapital: 1000,
      contributionAmount: 500,
      contributionFrequency: 'monthly' as const,
      contributionTiming: 'end' as const,
      rateValue: 0.01,
      rateUnit: 'monthly' as const,
      termValue: 12,
      termUnit: 'months' as const,
      annualInflation: 0.045,
      incomeTaxMode: 'exempt' as const,
    };

    const baseline = runInvestmentSimulation(baseInput);
    const withExtra = runInvestmentSimulation({
      ...baseInput,
      variableContributions: [{ fromMonth: 6, toMonth: 6, amount: 5000, kind: 'extra' }],
    });
    const m6 = withExtra.schedule.find((r) => r.month === 6)!;
    expect(m6.contribution).toBe(5500);
    expect(m6.extraContribution).toBe(5000);
    expect(withExtra.totalInvested).toBe(baseline.totalInvested + 5000);
    expect(withExtra.grossFutureValue).toBeGreaterThan(baseline.grossFutureValue + 5000);

    const withSkip = runInvestmentSimulation({
      ...baseInput,
      variableContributions: [{ fromMonth: 3, toMonth: 4, amount: 0, kind: 'skip' }],
    });
    expect(withSkip.schedule.find((r) => r.month === 3)?.contribution).toBe(0);
    expect(withSkip.schedule.find((r) => r.month === 3)?.isSkipped).toBe(true);
    expect(withSkip.schedule.find((r) => r.month === 4)?.contribution).toBe(0);
    expect(withSkip.schedule.find((r) => r.month === 4)?.isSkipped).toBe(true);
    expect(withSkip.schedule.find((r) => r.month === 3)?.monthlyYield).toBeGreaterThan(0);
    expect(withSkip.totalInvested).toBe(baseline.totalInvested - 1000);

    const combined = runInvestmentSimulation({
      ...baseInput,
      variableContributions: [
        { fromMonth: 6, toMonth: 6, amount: 5000, kind: 'extra' },
        { fromMonth: 3, toMonth: 4, amount: 0, kind: 'skip' },
      ],
    });
    expect(combined.totalInvested).toBe(1000 + 10 * 500 + 5000);
  });

  it('suporta edição (override) de aporte em mês específico e prevalece a regra mais recente', () => {
    const baseInput = {
      mode: 'future_value' as const,
      initialCapital: 1000,
      contributionAmount: 500,
      contributionFrequency: 'monthly' as const,
      contributionTiming: 'end' as const,
      rateValue: 0.01,
      rateUnit: 'monthly' as const,
      termValue: 6,
      termUnit: 'months' as const,
      annualInflation: 0.045,
      incomeTaxMode: 'exempt' as const,
    };

    const edited = runInvestmentSimulation({
      ...baseInput,
      variableContributions: [
        { fromMonth: 2, toMonth: 2, amount: 1200, kind: 'override' },
        { fromMonth: 4, toMonth: 4, amount: 0, kind: 'override' },
        // Regra mais recente para M2 deve sobrescrever a anterior
        { fromMonth: 2, toMonth: 2, amount: 800, kind: 'override' },
      ],
    });

    const m1 = edited.schedule.find((r) => r.month === 1)!;
    const m2 = edited.schedule.find((r) => r.month === 2)!;
    const m4 = edited.schedule.find((r) => r.month === 4)!;

    expect(m1.isOverridden).toBe(false);
    expect(m1.contribution).toBe(500);
    expect(m2.isOverridden).toBe(true);
    expect(m2.contribution).toBe(800);
    expect(m4.isOverridden).toBe(true);
    expect(m4.contribution).toBe(0);
    expect(edited.totalInvested).toBe(1000 + 4 * 500 + 800 + 0);
  });
});
