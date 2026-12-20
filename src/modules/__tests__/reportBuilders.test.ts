import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES, DEFAULT_USER_SETTINGS } from '@/domain/defaults';
import { buildDemoWorkspaceData } from '@/data/seed/demoData';
import type { WorkspaceData } from '@/domain/types';
import { REPORT_CATALOG, buildReportDataset } from '@/modules/reports/reportBuilders';

describe('modules/reports/reportBuilders', () => {
  const range = { startDate: '2026-01-01', endDate: '2026-12-31' };

  it('constrói todos os 9 relatórios com cabeçalhos e resumos no modo Demo', () => {
    const demo = buildDemoWorkspaceData('2026-06');
    expect(REPORT_CATALOG).toHaveLength(9);

    for (const meta of REPORT_CATALOG) {
      const ds = buildReportDataset(meta.id, demo, range);
      expect(ds.id).toBe(meta.id);
      expect(ds.columns.length).toBeGreaterThan(2);
      expect(ds.summaryPairs.length).toBeGreaterThan(0);
      expect(ds.rows.length).toBeGreaterThan(0);
    }
  });

  it('lida com ambiente Real completamente vazio sem lançar erros', () => {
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

    for (const meta of REPORT_CATALOG) {
      expect(() => buildReportDataset(meta.id, empty, range)).not.toThrow();
    }
  });
});
