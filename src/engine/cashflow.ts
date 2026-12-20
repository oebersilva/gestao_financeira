import type { WorkspaceData } from '@/domain/types';
import {
  Decimal,
  addMoney,
  roundMoney,
  subMoney,
  toDecimal,
} from './money';
import {
  computeAccountBalance,
  getCurrentMonth,
  monthOfDate,
  shiftMonth,
} from './accounting';
import { computeCardInvoiceSummary } from './creditCard';

export interface ProjectedCashFlowMonth {
  month: string; // YYYY-MM
  openingBalance: number;
  inflows: number;
  outflows: number;
  cardInvoicesOutflow: number;
  debtInstallmentsOutflow: number;
  netFlow: number;
  closingBalance: number;
  hasDeficit: boolean;
}

/**
 * Projeta o fluxo de caixa mensal (contas operacionais) combinando:
 * - Saldo inicial realizado nas contas operacionais
 * - Lançamentos pendentes/agendados do mês
 * - Recorrências ativas ainda não materializadas naquele mês
 * - Faturas de cartão em aberto com vencimento naquele mês
 * - Parcelas de dívida pendentes ainda não vinculadas a transação
 */
export function computeProjectedCashFlow(
  data: WorkspaceData,
  monthsAhead = 6,
  startMonth: string = getCurrentMonth(),
): ProjectedCashFlowMonth[] {
  const operationalAccounts = data.accounts.filter(
    (a) => !a.archived && a.purpose === 'operational',
  );
  const opAccountIds = new Set(operationalAccounts.map((a) => a.id));

  let runningBalance = new Decimal(0);
  for (const acc of operationalAccounts) {
    runningBalance = addMoney(runningBalance, computeAccountBalance(acc, data.transactions));
  }

  // Índice de recorrências já materializadas
  const materializedRecurrenceKeys = new Set<string>();
  for (const tx of data.transactions) {
    if (tx.recurrenceId && tx.status !== 'cancelled') {
      materializedRecurrenceKeys.add(`${tx.recurrenceId}::${tx.competenceMonth ?? monthOfDate(tx.date)}`);
    }
  }

  // Índice de parcelas já vinculadas a transação
  const linkedInstallmentIds = new Set<string>();
  for (const tx of data.transactions) {
    if (tx.debtInstallmentId && tx.status !== 'cancelled') {
      linkedInstallmentIds.add(tx.debtInstallmentId);
    }
  }

  const activeCards = data.creditCards.filter((c) => !c.archived);
  const result: ProjectedCashFlowMonth[] = [];

  for (let i = 0; i < monthsAhead; i += 1) {
    const month = shiftMonth(startMonth, i);
    const opening = runningBalance;
    let inflows = new Decimal(0);
    let outflows = new Decimal(0);
    let cardInvoicesOutflow = new Decimal(0);
    let debtInstallmentsOutflow = new Decimal(0);

    // 1. Transações pendentes/agendadas não pagas (não duplica compras no cartão)
    for (const tx of data.transactions) {
      if (tx.status !== 'pending' && tx.status !== 'scheduled') continue;
      if (tx.creditCardId && tx.type === 'expense') continue;
      const targetMonth = monthOfDate(tx.dueDate ?? tx.date);
      if (targetMonth !== month) continue;

      if (tx.type === 'income' && opAccountIds.has(tx.accountId)) {
        inflows = addMoney(inflows, tx.amount);
      } else if ((tx.type === 'expense' || tx.type === 'card_payment') && opAccountIds.has(tx.accountId)) {
        outflows = addMoney(outflows, tx.amount);
      } else if (tx.type === 'transfer') {
        if (opAccountIds.has(tx.accountId) && (!tx.destinationAccountId || !opAccountIds.has(tx.destinationAccountId))) {
          outflows = addMoney(outflows, tx.amount);
        } else if (tx.destinationAccountId && opAccountIds.has(tx.destinationAccountId) && !opAccountIds.has(tx.accountId)) {
          inflows = addMoney(inflows, tx.amount);
        }
      }
    }

    // 2. Recorrências ativas ainda não materializadas
    const [ty, tm] = month.split('-').map(Number);
    for (const rec of data.recurrences) {
      if (!rec.active) continue;
      const startM = monthOfDate(rec.startDate);
      if (month < startM) continue;
      if (rec.endDate && month > monthOfDate(rec.endDate)) continue;
      if (materializedRecurrenceKeys.has(`${rec.id}::${month}`)) continue;

      const [sy, sm] = startM.split('-').map(Number);
      const diff = (ty - sy) * 12 + (tm - sm);
      const hits =
        rec.frequency === 'monthly' ||
        rec.frequency === 'weekly' ||
        (rec.frequency === 'quarterly' && diff % 3 === 0) ||
        (rec.frequency === 'semiannual' && diff % 6 === 0) ||
        (rec.frequency === 'annual' && diff % 12 === 0);
      if (!hits) continue;

      const mult = rec.frequency === 'weekly' ? 4 : 1;
      const amt = toDecimal(rec.amount).times(mult);
      if (rec.type === 'income' && (opAccountIds.size === 0 || opAccountIds.has(rec.accountId))) {
        inflows = addMoney(inflows, amt);
      } else if (rec.type === 'expense' && (opAccountIds.size === 0 || opAccountIds.has(rec.accountId))) {
        outflows = addMoney(outflows, amt);
      }
    }

    // 3. Faturas de cartão em aberto com competência neste mês
    for (const card of activeCards) {
      const summary = computeCardInvoiceSummary(card, data.transactions, month);
      if (summary.remainingAmount > 0) {
        cardInvoicesOutflow = addMoney(cardInvoicesOutflow, summary.remainingAmount);
      }
    }

    // 4. Parcelas de dívida pendentes ainda sem transação vinculada
    for (const inst of data.debtInstallments) {
      if (inst.status === 'paid') continue;
      if (linkedInstallmentIds.has(inst.id)) continue;
      if (monthOfDate(inst.dueDate) !== month) continue;
      debtInstallmentsOutflow = addMoney(debtInstallmentsOutflow, inst.totalAmount);
    }

    const totalOut = addMoney(addMoney(outflows, cardInvoicesOutflow), debtInstallmentsOutflow);
    const netFlow = subMoney(inflows, totalOut);
    const closing = addMoney(opening, netFlow);

    result.push({
      month,
      openingBalance: roundMoney(opening),
      inflows: roundMoney(inflows),
      outflows: roundMoney(totalOut),
      cardInvoicesOutflow: roundMoney(cardInvoicesOutflow),
      debtInstallmentsOutflow: roundMoney(debtInstallmentsOutflow),
      netFlow: roundMoney(netFlow),
      closingBalance: roundMoney(closing),
      hasDeficit: closing.lt(0),
    });

    runningBalance = closing;
  }

  return result;
}
