import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES, DEFAULT_USER_SETTINGS } from '@/domain/defaults';
import type { WorkspaceData } from '@/domain/types';
import { computeProjectedCashFlow } from '@/engine/cashflow';

const ts = '2026-01-01T00:00:00.000Z';

describe('engine/cashflow', () => {
  it('projeta saldo combinando saldo operacional, recorrências e sinaliza déficit', () => {
    const data: WorkspaceData = {
      settings: { ...DEFAULT_USER_SETTINGS },
      accounts: [
        {
          id: 'acc-op',
          name: 'Conta Corrente',
          type: 'checking',
          purpose: 'operational',
          initialBalance: 1000,
          color: '#3B82F6',
          archived: false,
          createdAt: ts,
          updatedAt: ts,
        },
      ],
      creditCards: [],
      categories: DEFAULT_CATEGORIES,
      transactions: [],
      recurrences: [
        {
          id: 'rec-inc',
          description: 'Salário',
          type: 'income',
          amount: 2000,
          frequency: 'monthly',
          dayOfMonth: 5,
          accountId: 'acc-op',
          categoryId: 'cat-inc-salary',
          startDate: '2026-01-05',
          active: true,
          createdAt: ts,
          updatedAt: ts,
        },
        {
          id: 'rec-exp',
          description: 'Despesa alta',
          type: 'expense',
          amount: 2800,
          frequency: 'monthly',
          dayOfMonth: 10,
          accountId: 'acc-op',
          categoryId: 'cat-exp-housing',
          startDate: '2026-01-10',
          active: true,
          createdAt: ts,
          updatedAt: ts,
        },
      ],
      debts: [],
      debtInstallments: [],
      investments: [],
      investmentMovements: [],
      milestones: [],
      simulationScenarios: [],
      monthlySnapshots: [],
    };

    const projection = computeProjectedCashFlow(data, 3, '2026-06');
    expect(projection).toHaveLength(3);
    // Mês 1: 1000 + 2000 - 2800 = 200
    expect(projection[0].closingBalance).toBe(200);
    expect(projection[0].hasDeficit).toBe(false);
    // Mês 2: 200 + 2000 - 2800 = -600 (déficit!)
    expect(projection[1].closingBalance).toBe(-600);
    expect(projection[1].hasDeficit).toBe(true);
    // Mês 3: -600 + 2000 - 2800 = -1400
    expect(projection[2].closingBalance).toBe(-1400);
  });
});
