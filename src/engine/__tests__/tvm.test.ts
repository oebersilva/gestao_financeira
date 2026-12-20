import { describe, expect, it } from 'vitest';
import {
  calculateHp12cAmortization,
  calculateIRR,
  calculateNPV,
  solveFV,
  solveI,
  solveNExact,
  solveNHp12c,
  solvePMT,
  solvePV,
} from '@/engine/tvm';

describe('engine/tvm', () => {
  it('resolve FV, PV, PMT, n e i corretamente em modo END e BEGIN', () => {
    // Caso clássico: PV = -10000, n = 24, i = 1% a.m., PMT = 0 -> FV = 12697.35
    const fv = solveFV({ n: 24, i: 0.01, pv: -10000, pmt: 0, begin: false }).toNumber();
    expect(fv).toBeCloseTo(12697.3465, 2);

    const pvBack = solvePV({ n: 24, i: 0.01, pmt: 0, fv, begin: false }).toNumber();
    expect(pvBack).toBeCloseTo(-10000, 2);

    // Financiamento PRICE: PV = 20000, n = 36, i = 1.5% a.m.
    const pmt = solvePMT({ n: 36, i: 0.015, pv: 20000, fv: 0, begin: false }).toNumber();
    expect(pmt).toBeCloseTo(-723.0479, 2);

    // Modo BEGIN (antecipado) produz parcela menor
    const pmtBegin = solvePMT({ n: 36, i: 0.015, pv: 20000, fv: 0, begin: true }).toNumber();
    expect(Math.abs(pmtBegin)).toBeLessThan(Math.abs(pmt));
    expect(pmtBegin).toBeCloseTo(pmt / 1.015, 2);

    // Taxa i converge com precisão
    const solvedI = solveI({ n: 36, pv: 20000, pmt, fv: 0, begin: false }).toNumber();
    expect(solvedI).toBeCloseTo(0.015, 6);

    // n exato e arredondamento HP12C para cima
    const nExact = solveNExact({ i: 0.01, pv: -10000, pmt: 0, fv: 12697.35, begin: false }).toNumber();
    expect(nExact).toBeCloseTo(24, 2);
    const nHp = solveNHp12c({ i: 0.01, pv: -10000, pmt: 0, fv: 13000, begin: false }).toNumber();
    expect(nHp).toBe(27);
  });

  it('trata taxa zero e taxas negativas válidas sem divisão por zero', () => {
    expect(solveFV({ n: 12, i: 0, pv: -1000, pmt: -100, begin: false }).toNumber()).toBe(2200);
    expect(solvePMT({ n: 10, i: 0, pv: 1000, fv: 0, begin: false }).toNumber()).toBe(-100);
    expect(solvePV({ n: 10, i: 0, pmt: -100, fv: 0, begin: false }).toNumber()).toBe(1000);
    expect(solveNExact({ i: 0, pv: -1000, pmt: -200, fv: 2000, begin: false }).toNumber()).toBe(5);
    expect(solveI({ n: 12, pv: -1000, pmt: 0, fv: 1000, begin: false }).toNumber()).toBeCloseTo(0, 8);

    // Taxa negativa válida (-2% a.m.)
    const negFv = solveFV({ n: 12, i: -0.02, pv: -10000, pmt: 0, begin: false }).toNumber();
    expect(negFv).toBeCloseTo(10000 * Math.pow(0.98, 12), 2);
    const negIBack = solveI({ n: 12, pv: -10000, pmt: 0, fv: negFv, begin: false }).toNumber();
    expect(negIBack).toBeCloseTo(-0.02, 6);
  });

  it('calcula NPV, IRR e AMORT corretamente', () => {
    const cfs = [{ amount: 4000, count: 3 }];
    const npv = calculateNPV(0.1, -10000, cfs).toNumber();
    expect(npv).toBeCloseTo(-52.592, 2);

    const irr = calculateIRR(-10000, cfs).toNumber();
    expect(irr).toBeCloseTo(0.09701, 4);
    expect(calculateNPV(irr, -10000, cfs).toNumber()).toBeCloseTo(0, 2);

    const amort = calculateHp12cAmortization({
      pv: 20000,
      i: 0.015,
      pmt: -723.0479,
      periods: 1,
      begin: false,
    });
    expect(amort.interest.toNumber()).toBeCloseTo(-300, 1);
    expect(amort.principal.toNumber()).toBeCloseTo(-423.05, 1);
    expect(amort.balance.toNumber()).toBeCloseTo(19576.95, 1);
  });
});
