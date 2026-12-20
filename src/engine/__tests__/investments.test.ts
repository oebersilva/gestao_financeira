import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES, DEFAULT_USER_SETTINGS } from '@/domain/defaults';
import type { Account, Investment, InvestmentMovement, WorkspaceData } from '@/domain/types';
import {
  computeAssetMetrics,
  computeMonthlyDividendsSeries,
  computePortfolioSummary,
} from '@/engine/investments';
import {
  computeAccountBalance,
  computeDashboardMetrics,
} from '@/engine/accounting';

const ts = '2025-01-01T00:00:00.000Z';

describe('engine/investments', () => {
  it('calcula rentabilidade nominal, real (Fisher) e trata custo zero sem NaN', () => {
    const asset: Investment = {
      id: 'inv-1',
      name: 'Tesouro IPCA+',
      assetClass: 'tesouro_direto',
      purpose: 'retirement',
      liquidity: 'd1',
      quantity: 1,
      averageCost: 10000,
      currentMarketValue: 11000,
      totalContributed: 10000,
      totalRedeemed: 0,
      totalDividendsReceived: 0,
      priceUpdatedAt: '2026-01-01T00:00:00.000Z',
      createdAt: ts,
      updatedAt: ts,
    };

    const movs: InvestmentMovement[] = [
      {
        id: 'm1',
        investmentId: 'inv-1',
        type: 'contribution',
        date: '2025-01-01',
        grossAmount: 10000,
        feeAmount: 0,
        taxAmount: 0,
        netAmount: 10000,
        createdAt: ts,
        updatedAt: ts,
      },
    ];

    const metrics = computeAssetMetrics(asset, movs, 0.045, '2026-01-01');
    expect(metrics.nominalReturnPct).toBe(10);
    // Real = (1.10 / 1.045) - 1 = ~5.26%
    expect(metrics.realReturnPct).toBeCloseTo(5.26, 1);
    expect(metrics.holdingYears).toBe(1);
    expect(metrics.isPriceStale).toBe(false);

    // Ativo com custo zero não gera NaN/Infinity
    const zeroCost = computeAssetMetrics(
      { ...asset, totalContributed: 0, currentMarketValue: 500 },
      [],
      0.045,
      '2026-01-01',
    );
    expect(zeroCost.nominalReturnPct).toBe(0);
    expect(zeroCost.realReturnPct).toBe(0);
    expect(Number.isFinite(zeroCost.yieldOnCostPct)).toBe(true);
  });

  it('mantém separação estrita por finalidade e soma de alocação = 100%', () => {
    const invs: Investment[] = [
      {
        id: 'a',
        name: 'Selic',
        assetClass: 'tesouro_direto',
        purpose: 'emergency_reserve',
        liquidity: 'daily',
        quantity: 1,
        averageCost: 20000,
        currentMarketValue: 20000,
        totalContributed: 20000,
        totalRedeemed: 0,
        totalDividendsReceived: 0,
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: 'b',
        name: 'IVVB11',
        assetClass: 'etf',
        purpose: 'retirement',
        liquidity: 'd1',
        quantity: 100,
        averageCost: 300,
        currentMarketValue: 50000,
        totalContributed: 30000,
        totalRedeemed: 0,
        totalDividendsReceived: 0,
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: 'c',
        name: 'LCI',
        assetClass: 'lci',
        purpose: 'goal',
        liquidity: 'maturity',
        maturityDate: '2027-06-01',
        quantity: 1,
        averageCost: 30000,
        currentMarketValue: 30000,
        totalContributed: 30000,
        totalRedeemed: 0,
        totalDividendsReceived: 0,
        createdAt: ts,
        updatedAt: ts,
      },
    ];

    const summary = computePortfolioSummary(invs, [], 0.045, '2026-01-01');
    expect(summary.totalMarketValue).toBe(100000);
    expect(summary.byPurpose.emergency_reserve.amount).toBe(20000);
    expect(summary.byPurpose.retirement.amount).toBe(50000);
    expect(summary.byPurpose.goal.amount).toBe(30000);
    const pctSum = summary.byAssetClass.reduce((acc, c) => acc + c.percentage, 0);
    expect(pctSum).toBeCloseTo(100, 1);
    expect(summary.upcomingMaturities).toHaveLength(1);
    expect(summary.upcomingMaturities[0].investmentId).toBe('c');
  });

  it('garante neutralidade no Patrimônio Líquido ao investir e resgatar de conta vinculada', () => {
    const acc: Account = {
      id: 'acc-op',
      name: 'Conta Corrente',
      type: 'checking',
      purpose: 'operational',
      initialBalance: 10000,
      color: '#3B82F6',
      archived: false,
      createdAt: ts,
      updatedAt: ts,
    };
    const inv: Investment = {
      id: 'inv-x',
      name: 'CDB',
      assetClass: 'cdb',
      purpose: 'retirement',
      accountId: 'acc-op',
      liquidity: 'daily',
      quantity: 1,
      averageCost: 4000,
      currentMarketValue: 4000,
      totalContributed: 4000,
      totalRedeemed: 0,
      totalDividendsReceived: 0,
      createdAt: ts,
      updatedAt: ts,
    };
    const contrib: InvestmentMovement = {
      id: 'mov-c1',
      investmentId: 'inv-x',
      type: 'contribution',
      date: '2026-06-05',
      grossAmount: 4000,
      feeAmount: 0,
      taxAmount: 0,
      netAmount: 4000,
      linkedAccountId: 'acc-op',
      createdAt: ts,
      updatedAt: ts,
    };

    const data: WorkspaceData = {
      settings: { ...DEFAULT_USER_SETTINGS },
      accounts: [acc],
      creditCards: [],
      categories: DEFAULT_CATEGORIES,
      transactions: [],
      recurrences: [],
      debts: [],
      debtInstallments: [],
      investments: [inv],
      investmentMovements: [contrib],
      milestones: [],
      simulationScenarios: [],
      monthlySnapshots: [],
    };

    // Conta caiu de 10k -> 6k, ativo subiu 4k -> PL continua exatamente 10k e despesa continua 0!
    expect(computeAccountBalance(acc, [], undefined, [contrib])).toBe(6000);
    const metrics = computeDashboardMetrics(data, {
      startDate: '2026-06-01',
      endDate: '2026-06-30',
    });
    expect(metrics.netWorth).toBe(10000);
    expect(metrics.monthlyExpenses).toBe(0);
    expect(metrics.retirementInvestedTotal).toBe(4000);
  });

  it('monta série mensal de proventos de 12 meses', () => {
    const movs: InvestmentMovement[] = [
      {
        id: 'd1',
        investmentId: 'inv-1',
        type: 'dividend',
        date: '2026-06-15',
        grossAmount: 150,
        feeAmount: 0,
        taxAmount: 0,
        netAmount: 150,
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: 'd2',
        investmentId: 'inv-1',
        type: 'jcp',
        date: '2026-06-20',
        grossAmount: 100,
        feeAmount: 0,
        taxAmount: 15,
        netAmount: 85,
        createdAt: ts,
        updatedAt: ts,
      },
    ];
    const series = computeMonthlyDividendsSeries(movs, 12, '2026-06');
    expect(series).toHaveLength(12);
    expect(series[11]).toEqual({ month: '2026-06', amount: 235 });
  });
});
