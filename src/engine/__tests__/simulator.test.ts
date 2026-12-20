import { describe, expect, it } from 'vitest';
import { runInvestmentSimulation, type InvestmentSimulatorInput } from '@/engine/simulator';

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
});
