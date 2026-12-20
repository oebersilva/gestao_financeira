import { describe, expect, it } from 'vitest';
import { computeEmergencyReservePlan } from '@/engine/emergencyReserve';

describe('engine/emergencyReserve', () => {
  it('calcula meta, progresso e tempo estimado com e sem rendimento', () => {
    const planNoYield = computeEmergencyReservePlan({
      monthlyEssentialExpenses: 4000,
      targetMonths: 6,
      currentReserveBalance: 12000,
      monthlyContribution: 2000,
      expectedAnnualYield: 0,
      startMonth: '2026-06',
    });

    expect(planNoYield.targetAmount).toBe(24000);
    expect(planNoYield.remainingAmount).toBe(12000);
    expect(planNoYield.progressPct).toBe(50);
    expect(planNoYield.monthsCovered).toBe(3);
    expect(planNoYield.monthsToTarget).toBe(6);
    expect(planNoYield.estimatedCompletionMonth).toBe('2026-12');

    const planWithYield = computeEmergencyReservePlan({
      monthlyEssentialExpenses: 4000,
      targetMonths: 6,
      currentReserveBalance: 12000,
      monthlyContribution: 2000,
      expectedAnnualYield: 0.1,
      startMonth: '2026-06',
    });
    expect(planWithYield.monthsToTarget!).toBeLessThanOrEqual(6);
  });

  it('trata aporte zero e rendimento zero sem erro ou infinito', () => {
    const plan = computeEmergencyReservePlan({
      monthlyEssentialExpenses: 3000,
      targetMonths: 3,
      currentReserveBalance: 0,
      monthlyContribution: 0,
      expectedAnnualYield: 0,
    });
    expect(plan.targetAmount).toBe(9000);
    expect(plan.monthsToTarget).toBeNull();
    expect(plan.estimatedCompletionMonth).toBeNull();
  });
});
