import type { CreditCard, Transaction } from '@/domain/types';
import {
  Decimal,
  addMoney,
  divMoney,
  roundMoney,
  subMoney,
  toDecimal,
} from './money';
import {
  monthOfDate,
  shiftMonth,
  type NewTransactionDraft,
} from './accounting';

/**
 * Determina o mês de competência da fatura (`YYYY-MM`) com base no dia de fechamento.
 * Compras feitas no dia de fechamento ou após ele caem na fatura do mês seguinte.
 */
export function computeInvoiceMonth(purchaseDate: string, closingDay: number): string {
  const month = monthOfDate(purchaseDate);
  const day = Number(purchaseDate.slice(8, 10));
  if (day >= closingDay) {
    return shiftMonth(month, 1);
  }
  return month;
}

export interface CardInvoiceSummary {
  cardId: string;
  invoiceMonth: string;
  invoiceTotal: number;
  paidAmount: number;
  remainingAmount: number;
  usedLimitTotal: number;
  availableLimit: number;
  utilizationPct: number;
  isClosed: boolean;
  isPaid: boolean;
  transactions: Transaction[];
}

/**
 * Consolida a fatura de um cartão para um determinado mês sem duplicar despesas:
 * - Soma compras (`expense` com `creditCardId` e `invoiceMonth`).
 * - Subtrai pagamentos (`card_payment` com `creditCardId` e `invoiceMonth`).
 */
export function computeCardInvoiceSummary(
  card: CreditCard,
  transactions: ReadonlyArray<Transaction>,
  invoiceMonth: string,
  referenceDate?: string,
): CardInvoiceSummary {
  let invoiceTotal = new Decimal(0);
  let paidAmount = new Decimal(0);
  let allCardExpenses = new Decimal(0);
  let allCardPayments = new Decimal(0);
  const invoiceTxs: Transaction[] = [];

  for (const tx of transactions) {
    if (tx.status === 'cancelled' || tx.creditCardId !== card.id) continue;
    const txMonth = tx.invoiceMonth ?? computeInvoiceMonth(tx.date, card.closingDay);

    if (tx.type === 'expense') {
      allCardExpenses = addMoney(allCardExpenses, tx.amount);
      if (txMonth === invoiceMonth) {
        invoiceTotal = addMoney(invoiceTotal, tx.amount);
        invoiceTxs.push(tx);
      }
    } else if (tx.type === 'card_payment') {
      if (tx.status === 'paid') {
        allCardPayments = addMoney(allCardPayments, tx.amount);
        if (txMonth === invoiceMonth) {
          paidAmount = addMoney(paidAmount, tx.amount);
        }
      }
    }
  }

  const remainingAmount = Decimal.max(0, subMoney(invoiceTotal, paidAmount));
  const usedLimitTotal = Decimal.max(0, subMoney(allCardExpenses, allCardPayments));
  const availableLimit = Decimal.max(0, subMoney(card.limitAmount, usedLimitTotal));
  const utilizationPct =
    card.limitAmount > 0
      ? roundMoney(divMoney(usedLimitTotal, card.limitAmount).times(100))
      : 0;

  let isClosed = false;
  if (referenceDate) {
    const closingIso = `${invoiceMonth}-${String(Math.min(card.closingDay, 28)).padStart(2, '0')}`;
    isClosed = referenceDate >= closingIso;
  }

  return {
    cardId: card.id,
    invoiceMonth,
    invoiceTotal: roundMoney(invoiceTotal),
    paidAmount: roundMoney(paidAmount),
    remainingAmount: roundMoney(remainingAmount),
    usedLimitTotal: roundMoney(usedLimitTotal),
    availableLimit: roundMoney(availableLimit),
    utilizationPct,
    isClosed,
    isPaid: invoiceTotal.gt(0) && remainingAmount.lte(0.01),
    transactions: invoiceTxs.sort((a, b) => b.date.localeCompare(a.date)),
  };
}

/**
 * Total global em aberto em faturas de cartão de crédito (passivo de curto prazo).
 * É abatido do Patrimônio Líquido para que o pagamento da fatura seja neutro no PL.
 */
export function computeTotalOpenCardLiability(
  cards: ReadonlyArray<CreditCard>,
  transactions: ReadonlyArray<Transaction>,
): number {
  const activeCardIds = new Set(cards.filter((c) => !c.archived).map((c) => c.id));
  if (activeCardIds.size === 0) return 0;

  let totalExpenses = new Decimal(0);
  let totalPayments = new Decimal(0);

  for (const tx of transactions) {
    if (tx.status === 'cancelled' || !tx.creditCardId || !activeCardIds.has(tx.creditCardId)) {
      continue;
    }
    if (tx.type === 'expense') {
      totalExpenses = addMoney(totalExpenses, tx.amount);
    } else if (tx.type === 'card_payment' && tx.status === 'paid') {
      totalPayments = addMoney(totalPayments, tx.amount);
    }
  }

  return roundMoney(Decimal.max(0, subMoney(totalExpenses, totalPayments)));
}

/**
 * Divide uma compra parcelada no cartão em centavos exatos via decimal.js.
 * Qualquer centavo residual entra na 1ª parcela, garantindo soma === totalAmount.
 */
export function buildInstallmentPurchaseDrafts(input: {
  description: string;
  totalAmount: number;
  installments: number;
  purchaseDate: string;
  card: CreditCard;
  categoryId: string;
  notes?: string;
}): NewTransactionDraft[] {
  const count = Math.max(1, Math.min(48, Math.floor(input.installments)));
  const total = toDecimal(input.totalAmount);
  const firstInvoiceMonth = computeInvoiceMonth(input.purchaseDate, input.card.closingDay);

  const baseInstallment = total
    .dividedBy(count)
    .toDecimalPlaces(2, Decimal.ROUND_DOWN);
  const remainder = total.minus(baseInstallment.times(count));

  const drafts: NewTransactionDraft[] = [];
  for (let i = 0; i < count; i += 1) {
    const amount = i === 0 ? baseInstallment.plus(remainder) : baseInstallment;
    const invoiceMonth = shiftMonth(firstInvoiceMonth, i);
    const label =
      count > 1 ? `${input.description} (${i + 1}/${count})` : input.description;

    drafts.push({
      description: label,
      type: 'expense',
      status: 'paid', // despesa reconhecida no cartão na competência da fatura
      amount: roundMoney(amount),
      date: input.purchaseDate,
      accountId: input.card.paymentAccountId,
      creditCardId: input.card.id,
      invoiceMonth,
      categoryId: input.categoryId,
      competenceMonth: invoiceMonth,
      notes: input.notes,
    });
  }

  return drafts;
}
