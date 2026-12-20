import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES, DEFAULT_USER_SETTINGS } from '@/domain/defaults';
import { buildDemoWorkspaceData } from '@/data/seed/demoData';
import type { WorkspaceData } from '@/domain/types';
import { generateFinancialAlerts } from '@/engine/intelligence';

describe('engine/intelligence', () => {
  it('retorna lista vazia com segurança quando o ambiente está vazio', () => {
    const empty: WorkspaceData = {
      settings: { ...DEFAULT_USER_SETTINGS },
      accounts: [],
      creditCards: [],
      categories: DEFAULT_CATEGORIES,
      transactions: [],
      recurrences: [],
      debts: [],
      debtInstallments: [],
      investments: [],
      investmentMovements: [],
      milestones: [],
      simulationScenarios: [],
      monthlySnapshots: [],
    };
    expect(generateFinancialAlerts(empty, '2026-06')).toEqual([]);
  });

  it('detecta dívidas caras, evolução patrimonial positiva e distância da independência no Demo', () => {
    const demo = buildDemoWorkspaceData('2026-06');
    const alerts = generateFinancialAlerts(demo, '2026-06');

    expect(alerts.length).toBeGreaterThanOrEqual(2);
    expect(alerts.some((a) => a.id === 'expensive_debts')).toBe(true);
    expect(alerts.some((a) => a.id === 'positive_net_worth')).toBe(true);
    expect(alerts.some((a) => a.id === 'fi_distance')).toBe(true);

    // Ordenação: críticos antes de positivos
    const critIdx = alerts.findIndex((a) => a.severity === 'critical');
    const posIdx = alerts.findIndex((a) => a.severity === 'positive');
    if (critIdx >= 0 && posIdx >= 0) {
      expect(critIdx).toBeLessThan(posIdx);
    }
  });
});
