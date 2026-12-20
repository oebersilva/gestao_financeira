import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES, DEFAULT_USER_SETTINGS } from '@/domain/defaults';
import type { Account, CreditCard, Transaction, WorkspaceData } from '@/domain/types';
import {
  buildInstallmentPurchaseDrafts,
  computeCardInvoiceSummary,
  computeInvoiceMonth,
  computeTotalOpenCardLiability,
} from '@/engine/creditCard';
import { computeAccountBalance, computeDashboardMetrics } from '@/engine/accounting';

const ts = '2026-01-01T00:00:00.000Z';

const checking: Account = {
  id: 'acc-1',
  name: 'Conta Corrente',
  type: 'checking',
  purpose: 'operational',
  initialBalance: 5000,
  color: '#3B82F6',
  archived: false,
  createdAt: ts,
  updatedAt: ts,
};

const card: CreditCard = {
  id: 'card-1',
  name: 'Card Main',
  paymentAccountId: 'acc-1',
  limitAmount: 10000,
  closingDay: 20,
  dueDay: 28,
  color: '#6366F1',
  archived: false,
  createdAt: ts,
  updatedAt: ts,
};

describe('engine/creditCard', () => {
  it('define corretamente o mês da fatura conforme o dia de fechamento', () => {
    expect(computeInvoiceMonth('2026-05-19', 20)).toBe('2026-05');
    expect(computeInvoiceMonth('2026-05-20', 20)).toBe('2026-06');
    expect(computeInvoiceMonth('2026-12-25', 20)).toBe('2027-01');
  });

  it('divide compras parceladas com centavos exatos (resíduo na 1ª parcela)', () => {
    const drafts = buildInstallmentPurchaseDrafts({
      description: 'Notebook',
      totalAmount: 100,
      installments: 3,
      purchaseDate: '2026-05-10',
      card,
      categoryId: 'cat-exp-education',
    });

    expect(drafts).toHaveLength(3);
    expect(drafts[0].amount).toBe(33.34);
    expect(drafts[1].amount).toBe(33.33);
    expect(drafts[2].amount).toBe(33.33);
    expect(drafts.map((d) => d.invoiceMonth)).toEqual(['2026-05', '2026-06', '2026-07']);
  });

  it('mantém Patrimônio Líquido neutro ao pagar fatura de cartão e não duplica despesas', () => {
    const purchase: Transaction = {
      id: 'tx-p1',
      description: 'Supermercado cartão',
      type: 'expense',
      status: 'paid',
      amount: 1000,
      date: '2026-05-10',
      accountId: 'acc-1',
      creditCardId: 'card-1',
      invoiceMonth: '2026-05',
      categoryId: 'cat-exp-food',
      createdAt: ts,
      updatedAt: ts,
    };

    const baseData: WorkspaceData = {
      settings: { ...DEFAULT_USER_SETTINGS },
      accounts: [checking],
      creditCards: [card],
      categories: DEFAULT_CATEGORIES,
      transactions: [purchase],
      recurrences: [],
      debts: [],
      debtInstallments: [],
      investments: [],
      investmentMovements: [],
      milestones: [],
      simulationScenarios: [],
      monthlySnapshots: [],
    };

    const range = { startDate: '2026-05-01', endDate: '2026-05-31' };
    const beforePay = computeDashboardMetrics(baseData, range);

    // Compra no cartão NÃO debita conta corrente, mas reduz PL via fatura em aberto
    expect(computeAccountBalance(checking, [purchase])).toBe(5000);
    expect(beforePay.monthlyExpenses).toBe(1000);
    expect(beforePay.openCreditCardInvoices).toBe(1000);
    expect(beforePay.netWorth).toBe(4000);

    const payment: Transaction = {
      id: 'tx-pay1',
      description: 'Pagamento fatura',
      type: 'card_payment',
      status: 'paid',
      amount: 1000,
      date: '2026-05-28',
      paidAt: '2026-05-28',
      accountId: 'acc-1',
      creditCardId: 'card-1',
      invoiceMonth: '2026-05',
      createdAt: ts,
      updatedAt: ts,
    };

    const afterPay = computeDashboardMetrics(
      { ...baseData, transactions: [purchase, payment] },
      range,
    );

    // Após pagar: saldo caiu R$ 1.000, fatura zerou, despesa continua R$ 1.000 e PL continua R$ 4.000!
    expect(computeAccountBalance(checking, [purchase, payment])).toBe(4000);
    expect(afterPay.monthlyExpenses).toBe(1000);
    expect(afterPay.openCreditCardInvoices).toBe(0);
    expect(afterPay.netWorth).toBe(4000);
    expect(computeTotalOpenCardLiability([card], [purchase, payment])).toBe(0);

    const summary = computeCardInvoiceSummary(card, [purchase, payment], '2026-05');
    expect(summary.isPaid).toBe(true);
    expect(summary.remainingAmount).toBe(0);
  });

  it('suporta fatura resumida sem detalhamento de compras e quita sem duplicar despesa', () => {
    const summaryInvoiceTx: Transaction = {
      id: 'tx-card-summary-card-1-2026-12',
      description: 'Fatura resumida — Card Main (dez/26)',
      type: 'expense',
      status: 'paid',
      amount: 2450.75,
      date: '2026-12-19',
      accountId: 'acc-1',
      creditCardId: 'card-1',
      invoiceMonth: '2026-12',
      competenceMonth: '2026-12',
      categoryId: 'cat-exp-other',
      tags: ['fatura_resumida'],
      createdAt: ts,
      updatedAt: ts,
    };

    const beforePay = computeCardInvoiceSummary(card, [summaryInvoiceTx], '2026-12');
    expect(beforePay.invoiceTotal).toBe(2450.75);
    expect(beforePay.remainingAmount).toBe(2450.75);
    expect(beforePay.usedLimitTotal).toBe(2450.75);
    expect(beforePay.isPaid).toBe(false);
    expect(computeTotalOpenCardLiability([card], [summaryInvoiceTx])).toBe(2450.75);

    const payment: Transaction = {
      id: 'tx-pay-dec',
      description: 'Pagamento fatura Card Main (dez/26)',
      type: 'card_payment',
      status: 'paid',
      amount: 2450.75,
      date: '2026-12-28',
      paidAt: '2026-12-28',
      accountId: 'acc-1',
      creditCardId: 'card-1',
      invoiceMonth: '2026-12',
      competenceMonth: '2026-12',
      createdAt: ts,
      updatedAt: ts,
    };

    const afterPay = computeCardInvoiceSummary(card, [summaryInvoiceTx, payment], '2026-12');
    expect(afterPay.isPaid).toBe(true);
    expect(afterPay.remainingAmount).toBe(0);
    expect(afterPay.usedLimitTotal).toBe(0);
    expect(computeTotalOpenCardLiability([card], [summaryInvoiceTx, payment])).toBe(0);
  });
});
