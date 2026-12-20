import { describe, expect, it } from 'vitest';
import {
  calculateNominalRate,
  calculateRealRate,
  convertRate,
  percentToRate,
  rateToPercent,
} from '@/engine/rates';

describe('engine/rates', () => {
  it('trata taxa zero sem erros ou divisão por zero', () => {
    expect(convertRate(0, 'monthly', 'annual').toNumber()).toBe(0);
    expect(convertRate(0, 'annual', 'daily_252').toNumber()).toBe(0);
    expect(calculateRealRate(0, 0).toNumber()).toBe(0);
  });

  it('converte corretamente entre mensal, anual e diária (252/365)', () => {
    const annualFromMonthly = convertRate(0.01, 'monthly', 'annual').toNumber();
    expect(annualFromMonthly).toBeCloseTo(0.1268250301, 8);

    const monthlyFromAnnual = convertRate(annualFromMonthly, 'annual', 'monthly').toNumber();
    expect(monthlyFromAnnual).toBeCloseTo(0.01, 8);

    const daily252 = convertRate(0.1, 'annual', 'daily_252').toNumber();
    const roundTrip = convertRate(daily252, 'daily_252', 'annual').toNumber();
    expect(roundTrip).toBeCloseTo(0.1, 10);

    const daily365 = convertRate(0.1, 'annual', 'daily_365').toNumber();
    expect(daily365).toBeLessThan(daily252);
  });

  it('suporta taxas negativas válidas (> -100%) e rejeita <= -100%', () => {
    const negAnnual = convertRate(-0.01, 'monthly', 'annual').toNumber();
    expect(negAnnual).toBeCloseTo(Math.pow(0.99, 12) - 1, 8);

    expect(() => convertRate(-1, 'monthly', 'annual')).toThrow();
    expect(() => convertRate(-1.2, 'annual', 'monthly')).toThrow();
    expect(() => calculateRealRate(-1, 0.04)).toThrow();
    expect(() => calculateRealRate(0.1, -1)).toThrow();
  });

  it('calcula taxa real e nominal pela equação de Fisher', () => {
    const real = calculateRealRate(0.1, 0.045).toNumber();
    expect(real).toBeCloseTo(1.1 / 1.045 - 1, 10);

    const nominalBack = calculateNominalRate(real, 0.045).toNumber();
    expect(nominalBack).toBeCloseTo(0.1, 10);
  });

  it('converte percentual <-> decimal corretamente', () => {
    expect(percentToRate(10.5)).toBe(0.105);
    expect(rateToPercent(0.105)).toBe(10.5);
  });
});
