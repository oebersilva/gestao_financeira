import { describe, expect, it } from 'vitest';
import type { Debt } from '@/domain/types';
import {
  calculatePricePayment,
  compareDebtStrategies,
  generateAmortizationSchedule,
  simulateEarlyPayoff,
  simulateExtraordinaryAmortization,
} from '@/engine/debt';

const ts = '2026-01-01T00:00:00.000Z';

describe('engine/debt', () => {
  it('calcula PRICE com taxa zero sem divisão por zero', () => {
    expect(calculatePricePayment(1200, 0, 12).toNumber()).toBe(100);
    const schedule = generateAmortizationSchedule({
      principal: 1200,
      monthlyRate: 0,
      totalInstallments: 12,
      system: 'PRICE',
      firstDueDate: '2026-02-10',
    });
    expect(schedule.rows).toHaveLength(12);
    expect(schedule.totalInterest).toBe(0);
    expect(schedule.totalPaid).toBe(1200);
    expect(schedule.rows[11].remainingBalanceAfter).toBe(0);
  });

  it('gera cronogramas PRICE, SAC e SAM zerando saldo final exatamente', () => {
    const price = generateAmortizationSchedule({
      principal: 10000,
      monthlyRate: 0.015,
      totalInstallments: 12,
      system: 'PRICE',
      firstDueDate: '2026-02-10',
    });
    const sac = generateAmortizationSchedule({
      principal: 10000,
      monthlyRate: 0.015,
      totalInstallments: 12,
      system: 'SAC',
      firstDueDate: '2026-02-10',
    });
    const sam = generateAmortizationSchedule({
      principal: 10000,
      monthlyRate: 0.015,
      totalInstallments: 12,
      system: 'SAM',
      firstDueDate: '2026-02-10',
    });

    expect(price.rows[11].remainingBalanceAfter).toBe(0);
    expect(sac.rows[11].remainingBalanceAfter).toBe(0);
    expect(sam.rows[11].remainingBalanceAfter).toBe(0);

    expect(sac.firstInstallment).toBeGreaterThan(sac.lastInstallment);
    expect(Math.abs(price.firstInstallment - price.rows[5].totalAmount)).toBeLessThan(0.05);
    expect(sac.totalInterest).toBeLessThan(price.totalInterest);
    expect(sam.totalInterest).toBeGreaterThan(sac.totalInterest);
    expect(sam.totalInterest).toBeLessThan(price.totalInterest);
  });

  it('simula amortização extraordinária (reduzir prazo economiza mais juros que reduzir parcela)', () => {
    const reduceTerm = simulateExtraordinaryAmortization({
      currentBalance: 20000,
      monthlyRate: 0.015,
      remainingInstallments: 24,
      system: 'PRICE',
      extraPayment: 4000,
      mode: 'reduce_term',
    });
    const reduceInstallment = simulateExtraordinaryAmortization({
      currentBalance: 20000,
      monthlyRate: 0.015,
      remainingInstallments: 24,
      system: 'PRICE',
      extraPayment: 4000,
      mode: 'reduce_installment',
    });

    expect(reduceTerm.monthsSaved).toBeGreaterThan(0);
    expect(reduceInstallment.newNextInstallment).toBeLessThan(reduceInstallment.originalNextInstallment);
    expect(reduceTerm.interestSaved).toBeGreaterThan(reduceInstallment.interestSaved);
  });

  it('simula quitação antecipada total', () => {
    const result = simulateEarlyPayoff({
      currentBalance: 10000,
      monthlyRate: 0.02,
      remainingInstallments: 12,
      system: 'PRICE',
    });
    expect(result.immediatePayoffAmount).toBe(10000);
    expect(result.totalInterestSaved).toBeGreaterThan(1000);
    expect(result.savingsPct).toBeGreaterThan(0);
  });

  it('Avalanche economiza juros igual ou maior que Bola de Neve', () => {
    const debts: Debt[] = [
      {
        id: 'd-big-cheap',
        name: 'Financiamento barato',
        creditor: 'Banco A',
        type: 'financing',
        originalAmount: 30000,
        currentBalance: 20000,
        nominalInterestRateMonthly: 0.01,
        amortizationSystem: 'PRICE',
        totalInstallments: 24,
        paidInstallments: 0,
        startDate: '2026-01-01',
        firstDueDate: '2026-02-01',
        status: 'active',
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: 'd-small-expensive',
        name: 'Empréstimo caro',
        creditor: 'Banco B',
        type: 'loan',
        originalAmount: 8000,
        currentBalance: 6000,
        nominalInterestRateMonthly: 0.035,
        amortizationSystem: 'PRICE',
        totalInstallments: 12,
        paidInstallments: 0,
        startDate: '2026-01-01',
        firstDueDate: '2026-02-01',
        status: 'active',
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: 'd-mid-exp',
        name: 'Cartão parcelado',
        creditor: 'Banco C',
        type: 'installment',
        originalAmount: 10000,
        currentBalance: 9000,
        nominalInterestRateMonthly: 0.045,
        amortizationSystem: 'PRICE',
        totalInstallments: 18,
        paidInstallments: 0,
        startDate: '2026-01-01',
        firstDueDate: '2026-02-01',
        status: 'active',
        createdAt: ts,
        updatedAt: ts,
      },
    ];

    const cmp = compareDebtStrategies(debts, 600);
    expect(cmp.avalanche.totalInterest).toBeLessThanOrEqual(cmp.snowball.totalInterest);
    expect(cmp.avalanche.interestSavedVsBaseline).toBeGreaterThan(0);
    expect(cmp.snowball.monthsToPayoff).toBeLessThan(cmp.baseline.monthsToPayoff);
    expect(cmp.avalanche.payoffOrder[0].debtId).toBe('d-mid-exp');
    expect(cmp.snowball.payoffOrder[0].debtId).toBe('d-small-expensive');
  });
});

