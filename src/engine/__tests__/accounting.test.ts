import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES, DEFAULT_USER_SETTINGS } from '@/domain/defaults';
import type { Account, Recurrence, Transaction, WorkspaceData } from '@/domain/types';
import {
  buildExpenseDistribution,
  buildHistoricalSeries,
  computeAccountBalance,
  computeDashboardMetrics,
  computePeriodIncomeExpense,
  computeRecurrenceDrafts,
  computeSustainablePassiveIncome,
  computeWealthBuckets,
  getCurrentMonth,
  getMonthDateRange,
  shiftMonth,
} from '@/engine/accounting';

const ts = '2026-01-01T00:00:00.000Z';

function makeBaseData(overrides?: Partial<WorkspaceData>): WorkspaceData {
  const accounts: Account[] = [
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
    {
      id: 'acc-res',
      name: 'Reserva Selic',
      type: 'savings',
      purpose: 'emergency_reserve',
      initialBalance: 10000,
      color: '#06B6D4',
      archived: false,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'acc-ret',
      name: 'Aposentadoria',
      type: 'brokerage',
      purpose: 'retirement',
      initialBalance: 50000,
      color: '#10B981',
      archived: false,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'acc-goal',
      name: 'Objetivo Casa',
      type: 'digital_wallet',
      purpose: 'goal',
      initialBalance: 5000,
      color: '#8B5CF6',
      archived: false,
      createdAt: ts,
      updatedAt: ts,
    },
  ];

  return {
    settings: { ...DEFAULT_USER_SETTINGS },
    accounts,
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
    ...overrides,
  };
}

describe('engine/accounting', () => {
  it('exclui transferências entre contas próprias e pagamentos de fatura de receitas/despesas', () => {
    const data = makeBaseData({
      transactions: [
        {
          id: 't1',
          description: 'Salário',
          type: 'income',
          status: 'paid',
          amount: 7500,
          grossAmount: 10000,
          taxAmount: 1800,
          provisionAmount: 700,
          date: '2026-06-05',
          accountId: 'acc-op',
          categoryId: 'cat-inc-salary',
          createdAt: ts,
          updatedAt: ts,
        },
        {
          id: 't2',
          description: 'Compra supermercado (cartão)',
          type: 'expense',
          status: 'paid',
          amount: 1200,
          date: '2026-06-10',
          accountId: 'acc-op',
          categoryId: 'cat-exp-food',
          createdAt: ts,
          updatedAt: ts,
        },
        {
          id: 't3',
          description: 'Transferência para aposentadoria',
          type: 'transfer',
          status: 'paid',
          amount: 2000,
          date: '2026-06-12',
          accountId: 'acc-op',
          destinationAccountId: 'acc-ret',
          createdAt: ts,
          updatedAt: ts,
        },
        {
          id: 't4',
          description: 'Pagamento de fatura cartão',
          type: 'card_payment',
          status: 'paid',
          amount: 1200,
          date: '2026-06-20',
          accountId: 'acc-op',
          createdAt: ts,
          updatedAt: ts,
        },
      ],
    });

    const summary = computePeriodIncomeExpense(data.transactions, data.categories, {
      startDate: '2026-06-01',
      endDate: '2026-06-30',
    });

    expect(summary.grossIncome).toBe(10000);
    expect(summary.incomeTaxes).toBe(1800);
    expect(summary.incomeProvisions).toBe(700);
    expect(summary.netIncome).toBe(7500);
    expect(summary.totalExpenses).toBe(1200);
    expect(summary.investmentCapacity).toBe(6300);
    expect(summary.excludedTransfersCount).toBe(1);
    expect(summary.excludedCardPaymentsCount).toBe(1);

    // Saldos reais refletem débito/crédito da transferência e pagamento de fatura
    expect(computeAccountBalance(data.accounts[0], data.transactions)).toBe(1000 + 7500 - 1200 - 2000 - 1200);
    expect(computeAccountBalance(data.accounts[2], data.transactions)).toBe(50000 + 2000);
  });

  it('mantém separação estrita entre Reserva de Emergência, Aposentadoria e Outros Objetivos', () => {
    const data = makeBaseData({
      investments: [
        {
          id: 'inv-1',
          name: 'Tesouro Selic',
          assetClass: 'tesouro_direto',
          purpose: 'emergency_reserve',
          liquidity: 'daily',
          quantity: 1,
          averageCost: 8000,
          currentMarketValue: 8500,
          totalContributed: 8000,
          totalRedeemed: 0,
          totalDividendsReceived: 0,
          createdAt: ts,
          updatedAt: ts,
        },
        {
          id: 'inv-2',
          name: 'IVVB11',
          assetClass: 'etf',
          purpose: 'retirement',
          liquidity: 'd1',
          quantity: 100,
          averageCost: 250,
          currentMarketValue: 30000,
          totalContributed: 25000,
          totalRedeemed: 0,
          totalDividendsReceived: 0,
          createdAt: ts,
          updatedAt: ts,
        },
      ],
    });

    const buckets = computeWealthBuckets(data);
    expect(buckets.operationalBalance).toBe(1000);
    expect(buckets.emergencyReserveTotal).toBe(18500); // 10k conta + 8.5k ativo
    expect(buckets.retirementInvestedTotal).toBe(80000); // 50k conta + 30k ativo
    expect(buckets.goalInvestedTotal).toBe(5000);
    expect(buckets.investedTotal).toBe(103500);
  });

  it('protege o Índice de Liberdade Financeira contra pico excepcional de um único mês', () => {
    const txs: Transaction[] = [
      // 11 meses recebendo R$ 500 de dividendos
      ...Array.from({ length: 11 }, (_, idx) => ({
        id: `y-${idx}`,
        description: 'Dividendos',
        type: 'income' as const,
        status: 'paid' as const,
        amount: 500,
        date: `2026-${String(idx + 1).padStart(2, '0')}-15`,
        accountId: 'acc-ret',
        categoryId: 'cat-inc-yield',
        createdAt: ts,
        updatedAt: ts,
      })),
      // 1 mês atípico com R$ 50.000
      {
        id: 'y-spike',
        description: 'Rendimento extraordinário único',
        type: 'income',
        status: 'paid',
        amount: 50000,
        date: '2026-12-15',
        accountId: 'acc-ret',
        categoryId: 'cat-inc-yield',
        createdAt: ts,
        updatedAt: ts,
      },
    ];

    const sustainable = computeSustainablePassiveIncome(txs, DEFAULT_CATEGORIES, [], '2026-12');
    // Sem proteção seria ~4625/mês; com teto de 2x a mediana (1000) fica em (11*500 + 1000)/12 = 541.67
    expect(sustainable).toBeLessThan(600);
    expect(sustainable).toBeCloseTo(541.67, 1);

    // Único mês isolado também deve ser diluído em 12 meses
    const singleMonthSustainable = computeSustainablePassiveIncome(
      [txs[11]],
      DEFAULT_CATEGORIES,
      [],
      '2026-12',
    );
    expect(singleMonthSustainable).toBeCloseTo(50000 / 12, 1);
  });

  it('evita divisão por zero no Índice de Liberdade quando despesas essenciais forem zero', () => {
    const data = makeBaseData();
    const metrics = computeDashboardMetrics(data, {
      startDate: '2026-06-01',
      endDate: '2026-06-30',
    });
    expect(metrics.financialIndependencePct).toBe(0);
    expect(metrics.emergencyReserveTarget).toBe(0);
    expect(metrics.emergencyReserveProgressPct).toBe(0);
    expect(metrics.netWorth).toBe(66000);
  });

  it('gera recorrências mensais de forma idempotente (sem duplicar)', () => {
    const recurrences: Recurrence[] = [
      {
        id: 'rec-1',
        description: 'Aluguel',
        type: 'expense',
        amount: 2500,
        frequency: 'monthly',
        dayOfMonth: 31, // deve ajustar para último dia de fevereiro (28 em 2026)
        accountId: 'acc-op',
        categoryId: 'cat-exp-housing',
        startDate: '2026-01-01',
        active: true,
        createdAt: ts,
        updatedAt: ts,
      },
    ];

    const drafts1 = computeRecurrenceDrafts(recurrences, [], '2026-02');
    expect(drafts1).toHaveLength(1);
    expect(drafts1[0].date).toBe('2026-02-28');

    const persisted: Transaction[] = [
      { ...drafts1[0], id: 'tx-gen-1', createdAt: ts, updatedAt: ts },
    ];
    const drafts2 = computeRecurrenceDrafts(recurrences, persisted, '2026-02');
    expect(drafts2).toHaveLength(0);
  });

  it('reflete saldo operacional negativo corretamente no Saldo Disponível e Patrimônio Líquido', () => {
    const data = makeBaseData({
      accounts: [
        {
          id: 'acc-op',
          name: 'Conta Corrente',
          type: 'checking',
          purpose: 'operational',
          initialBalance: -850,
          color: '#3B82F6',
          archived: false,
          createdAt: ts,
          updatedAt: ts,
        },
        {
          id: 'acc-res',
          name: 'Reserva Poupança',
          type: 'savings',
          purpose: 'emergency_reserve',
          initialBalance: 500,
          color: '#06B6D4',
          archived: false,
          createdAt: ts,
          updatedAt: ts,
        },
      ],
    });
    const metrics = computeDashboardMetrics(data, {
      startDate: '2026-12-01',
      endDate: '2026-12-31',
    });
    expect(metrics.availableBalance).toBe(-850);
    expect(metrics.emergencyReserveTotal).toBe(500);
    expect(metrics.netWorth).toBe(-350);
  });

  it('não dilui 1 mês de despesas essenciais em 12 meses quando o filtro é anual', () => {
    const data = makeBaseData({
      transactions: [
        {
          id: 'tx-ess-1',
          description: 'Aluguel',
          type: 'expense',
          status: 'paid',
          amount: 2000,
          date: '2026-12-05',
          accountId: 'acc-op',
          categoryId: 'cat-exp-housing',
          createdAt: ts,
          updatedAt: ts,
        },
      ],
    });
    const metrics = computeDashboardMetrics(data, {
      startDate: '2026-01-01',
      endDate: '2026-12-31',
    });
    // Com apenas 1 mês de gastos dentro do ano, a meta de reserva (6m) deve ser 6 * 2000 = 12000 (não 1000!)
    expect(metrics.emergencyReserveTarget).toBe(12000);
  });

  it('atualiza ao vivo os gráficos do mês atual mesmo quando existe snapshot automático desatualizado', () => {
    const currentMonth = getCurrentMonth();
    const data = makeBaseData({
      accounts: [
        {
          id: 'acc-op',
          name: 'Conta Corrente',
          type: 'checking',
          purpose: 'operational',
          initialBalance: -420,
          color: '#3B82F6',
          archived: false,
          createdAt: ts,
          updatedAt: ts,
        },
        {
          id: 'acc-res',
          name: 'Reserva Poupança',
          type: 'savings',
          purpose: 'emergency_reserve',
          initialBalance: 1000,
          color: '#06B6D4',
          archived: false,
          createdAt: ts,
          updatedAt: ts,
        },
      ],
      monthlySnapshots: [
        {
          id: `snap-${currentMonth}`,
          month: currentMonth,
          operationalBalance: 99999,
          emergencyReserveTotal: 0,
          retirementInvestedTotal: 0,
          goalInvestedTotal: 0,
          investedTotal: 0,
          totalDebtBalance: 0,
          netWorth: 99999,
          grossIncome: 0,
          taxesAndProvisions: 0,
          netIncome: 0,
          essentialExpenses: 0,
          totalExpenses: 0,
          passiveIncome: 0,
          sustainablePassiveIncome: 0,
          isManualOverride: false,
          createdAt: ts,
          updatedAt: ts,
        },
      ],
    });

    const series = buildHistoricalSeries(data, {
      startDate: `${currentMonth}-01`,
      endDate: `${currentMonth}-28`,
    });
    expect(series).toHaveLength(1);
    expect(series[0].emergencyReserveTotal).toBe(1000);
    expect(series[0].netWorth).toBe(580);
  });

  it('considera despesas de cartão (pagas e pendentes, por invoiceMonth) em Despesas sem duplicar no pagamento da fatura', () => {
    const data = makeBaseData({
      creditCards: [
        {
          id: 'card-1',
          name: 'Cartão Itaú',
          paymentAccountId: 'acc-op',
          limitAmount: 10000,
          closingDay: 15,
          dueDay: 25,
          color: '#F59E0B',
          archived: false,
          createdAt: ts,
          updatedAt: ts,
        },
      ],
      transactions: [
        {
          id: 'tx-sal',
          description: 'Salário',
          type: 'income',
          status: 'paid',
          amount: 5000,
          date: '2026-12-05',
          accountId: 'acc-op',
          categoryId: 'cat-inc-salary',
          createdAt: ts,
          updatedAt: ts,
        },
        {
          id: 'tx-pix',
          description: 'Energia',
          type: 'expense',
          status: 'paid',
          amount: 176.05,
          date: '2026-12-08',
          accountId: 'acc-op',
          categoryId: 'cat-exp-utilities',
          createdAt: ts,
          updatedAt: ts,
        },
        {
          id: 'tx-card-pending',
          description: 'Fatura Cartão Itaú',
          type: 'expense',
          status: 'pending',
          amount: 2951,
          date: '2026-11-28',
          creditCardId: 'card-1',
          invoiceMonth: '2026-12',
          accountId: 'acc-op',
          categoryId: 'cat-exp-other',
          createdAt: ts,
          updatedAt: ts,
        },
        {
          id: 'tx-card-pay',
          description: 'Pagamento fatura',
          type: 'card_payment',
          status: 'paid',
          amount: 2951,
          date: '2026-12-25',
          creditCardId: 'card-1',
          invoiceMonth: '2026-12',
          accountId: 'acc-op',
          createdAt: ts,
          updatedAt: ts,
        },
      ],
    });

    const range = { startDate: '2026-12-01', endDate: '2026-12-31' };
    const summary = computePeriodIncomeExpense(data.transactions, data.categories, range);
    expect(summary.cardExpenses).toBe(2951);
    expect(summary.totalExpenses).toBeCloseTo(3127.05, 2);
    expect(summary.investmentCapacity).toBeCloseTo(1872.95, 2);
    expect(summary.excludedCardPaymentsCount).toBe(1);

    const metrics = computeDashboardMetrics(data, range);
    expect(metrics.monthlyCardExpenses).toBe(2951);
    expect(metrics.monthlyExpenses).toBeCloseTo(3127.05, 2);

    const dist = buildExpenseDistribution(data.transactions, data.categories, range);
    expect(dist.find((d) => d.categoryId === 'cat-exp-other')?.amount).toBe(2951);
    expect(dist.find((d) => d.categoryId === 'cat-exp-utilities')?.amount).toBeCloseTo(176.05, 2);
  });

  it('inclui faturas abertas (mês seguinte sem tag e mês anterior em aberto) no mês atual sem duplicar no histórico multi-mês', () => {
    const currentMonth = getCurrentMonth();
    const prevMonth = shiftMonth(currentMonth, -1);
    const nextMonth = shiftMonth(currentMonth, 1);
    const twoMonthsAgo = shiftMonth(currentMonth, -2);

    const data = makeBaseData({
      creditCards: [
        {
          id: 'card-itau',
          name: 'Cartão Itaú',
          paymentAccountId: 'acc-op',
          limitAmount: 10000,
          closingDay: 15,
          dueDay: 25,
          color: '#F59E0B',
          archived: false,
          createdAt: ts,
          updatedAt: ts,
        },
      ],
      transactions: [
        {
          id: 'tx-pix-cur',
          description: 'Internet',
          type: 'expense',
          status: 'paid',
          amount: 100,
          date: `${currentMonth}-05`,
          accountId: 'acc-op',
          categoryId: 'cat-exp-utilities',
          createdAt: ts,
          updatedAt: ts,
        },
        // Fatura aberta do ciclo seguinte SEM tag fatura_resumida e com createdAt antigo
        {
          id: 'tx-next-open',
          description: 'Compra próxima fatura',
          type: 'expense',
          status: 'paid',
          amount: 800,
          date: `${nextMonth}-01`,
          creditCardId: 'card-itau',
          invoiceMonth: nextMonth,
          accountId: 'acc-op',
          categoryId: 'cat-exp-food',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: ts,
        },
        // Fatura aberta não paga do mês anterior
        {
          id: 'tx-prev-open',
          description: 'Fatura anterior aberta',
          type: 'expense',
          status: 'paid',
          amount: 450,
          date: `${prevMonth}-10`,
          creditCardId: 'card-itau',
          invoiceMonth: prevMonth,
          accountId: 'acc-op',
          categoryId: 'cat-exp-leisure',
          createdAt: ts,
          updatedAt: ts,
        },
        // Fatura antiga JÁ paga: não pode entrar no mês atual
        {
          id: 'tx-old-paid-exp',
          description: 'Fatura antiga paga',
          type: 'expense',
          status: 'paid',
          amount: 999,
          date: `${twoMonthsAgo}-10`,
          creditCardId: 'card-itau',
          invoiceMonth: twoMonthsAgo,
          accountId: 'acc-op',
          categoryId: 'cat-exp-health',
          createdAt: ts,
          updatedAt: ts,
        },
        {
          id: 'tx-old-paid-pay',
          description: 'Pagamento fatura antiga',
          type: 'card_payment',
          status: 'paid',
          amount: 999,
          date: `${twoMonthsAgo}-25`,
          creditCardId: 'card-itau',
          invoiceMonth: twoMonthsAgo,
          accountId: 'acc-op',
          createdAt: ts,
          updatedAt: ts,
        },
      ],
    });

    const curRange = getMonthDateRange(currentMonth);
    const metrics = computeDashboardMetrics(data, curRange);
    expect(metrics.monthlyCardExpenses).toBe(1250); // 800 + 450 (sem os 999 já pagos)
    expect(metrics.monthlyExpenses).toBe(1350); // 100 + 1250

    const dist = buildExpenseDistribution(data.transactions, data.categories, curRange);
    expect(dist.find((d) => d.categoryId === 'cat-exp-food')?.amount).toBe(800);
    expect(dist.find((d) => d.categoryId === 'cat-exp-leisure')?.amount).toBe(450);
    expect(dist.find((d) => d.categoryId === 'cat-exp-health')).toBeUndefined();

    // Série de mês único (filtro "Mês") bate com o KPI e a Pizza
    const singleSeries = buildHistoricalSeries(data, curRange);
    expect(singleSeries).toHaveLength(1);
    expect(singleSeries[0].cardExpenses).toBe(1250);
    expect(singleSeries[0].nonCardExpenses).toBe(100);
    expect(singleSeries[0].totalExpenses).toBe(1350);
    expect(singleSeries[0].openCardInvoices).toBe(1250);

    // Série multi-mês (ex.: trimestre) NÃO duplica a fatura aberta do mês anterior
    const multiSeries = buildHistoricalSeries(data, {
      startDate: `${prevMonth}-01`,
      endDate: curRange.endDate,
    });
    const prevPoint = multiSeries.find((p) => p.month === prevMonth)!;
    const curPoint = multiSeries.find((p) => p.month === currentMonth)!;
    expect(prevPoint.cardExpenses).toBe(450);
    expect(prevPoint.openCardInvoices).toBe(0);
    expect(curPoint.cardExpenses).toBe(800);
    expect(curPoint.nonCardExpenses).toBe(100);
    expect(curPoint.openCardInvoices).toBe(1250);
  });
});
