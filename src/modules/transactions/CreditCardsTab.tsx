import { useMemo, useState } from 'react';
import { CreditCard as CardIcon, Plus, PencilLine, Trash2, CheckCircle2 } from 'lucide-react';
import type { CreditCard } from '@/domain/types';
import {
  computeCardInvoiceSummary,
  formatBRL,
  formatMonthLabel,
  formatPercent,
  getCurrentIsoDate,
  getCurrentMonth,
} from '@/engine';
import { useAppStore } from '@/stores/useAppStore';
import { createId } from '@/utils/id';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { CreditCardFormModal } from './CreditCardFormModal';

export function CreditCardsTab() {
  const data = useAppStore((s) => s.data);
  const saveTransaction = useAppStore((s) => s.saveTransaction);
  const deleteCreditCard = useAppStore((s) => s.deleteCreditCard);
  const openQuickTxModal = useAppStore((s) => s.openQuickTxModal);
  const pushToast = useAppStore((s) => s.pushToast);

  const [invoiceMonth, setInvoiceMonth] = useState(getCurrentMonth());
  const [formOpen, setFormOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<CreditCard | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<CreditCard | null>(null);

  const categoryMap = useMemo(
    () => new Map(data.categories.map((c) => [c.id, c])),
    [data.categories],
  );
  const accountMap = useMemo(
    () => new Map(data.accounts.map((a) => [a.id, a])),
    [data.accounts],
  );

  const today = getCurrentIsoDate();

  const handlePayInvoice = async (card: CreditCard, remainingAmount: number) => {
    if (remainingAmount <= 0) return;
    const now = new Date().toISOString();
    await saveTransaction({
      id: createId('tx'),
      description: `Pagamento fatura ${card.name} (${formatMonthLabel(invoiceMonth)})`,
      type: 'card_payment',
      status: 'paid',
      amount: remainingAmount,
      date: today,
      paidAt: today,
      accountId: card.paymentAccountId,
      creditCardId: card.id,
      invoiceMonth,
      competenceMonth: invoiceMonth,
      createdAt: now,
      updatedAt: now,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <label className="text-[12px] font-medium text-app-text-muted">Mês da fatura:</label>
          <input
            type="month"
            value={invoiceMonth}
            onChange={(e) => setInvoiceMonth(e.target.value)}
            className="rounded-xl border border-app-border bg-app-surface px-3 py-1.5 text-[12.5px] tabular-nums"
          />
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingCard(null);
            setFormOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-[12px] font-semibold text-white hover:bg-emerald-500"
        >
          <Plus className="h-4 w-4" />
          Novo Cartão
        </button>
      </div>

      {data.creditCards.length === 0 ? (
        <EmptyState
          icon={CardIcon}
          title="Nenhum cartão cadastrado"
          description="Adicione seus cartões para acompanhar faturas e limite usado. Quando você paga a fatura, o sistema nunca duplica suas despesas."
          action={
            <button
              type="button"
              onClick={() => {
                setEditingCard(null);
                setFormOpen(true);
              }}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-emerald-500"
            >
              Cadastrar primeiro cartão
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {data.creditCards.map((card) => {
            const summary = computeCardInvoiceSummary(
              card,
              data.transactions,
              invoiceMonth,
              today,
            );
            const paymentAcc = accountMap.get(card.paymentAccountId);

            return (
              <Card key={card.id} className="overflow-hidden flex flex-col">
                <div className="p-4 border-b border-app-border flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="h-10 w-10 shrink-0 rounded-xl flex items-center justify-center text-white"
                      style={{ backgroundColor: card.color }}
                    >
                      <CardIcon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[14.5px] font-bold truncate">{card.name}</div>
                      <div className="text-[11px] text-app-text-subtle">
                        {card.brand ? `${card.brand} · ` : ''}
                        Fecha dia {card.closingDay} · Vence dia {card.dueDay} · Paga via{' '}
                        {paymentAcc?.name ?? '—'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCard(card);
                        setFormOpen(true);
                      }}
                      className="rounded-lg p-1.5 text-app-text-muted hover:bg-app-surface-hover"
                    >
                      <PencilLine className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(card)}
                      className="rounded-lg p-1.5 text-app-text-muted hover:bg-rose-500/12 hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="p-4 space-y-4 flex-1">
                  {/* Limit Progress */}
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11.5px] tabular-nums">
                      <span className="text-app-text-muted">
                        Limite usado: <strong>{formatBRL(summary.usedLimitTotal)}</strong>
                      </span>
                      <span className="text-app-text-subtle">
                        Disponível: {formatBRL(summary.availableLimit)} ({formatPercent(summary.utilizationPct, 0)})
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-app-surface-hover overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          summary.utilizationPct > 80 ? 'bg-rose-500' : 'bg-indigo-500'
                        }`}
                        style={{ width: `${Math.min(100, summary.utilizationPct)}%` }}
                      />
                    </div>
                  </div>

                  {/* Invoice Totals */}
                  <div className="rounded-xl border border-app-border bg-app-surface-2 p-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-[11px] text-app-text-subtle">
                        Fatura de {formatMonthLabel(invoiceMonth)}
                      </div>
                      <div className="text-[20px] font-bold tabular-nums text-app-text">
                        {formatBRL(summary.remainingAmount)}
                      </div>
                      {summary.paidAmount > 0 && (
                        <div className="text-[11px] text-emerald-500 tabular-nums">
                          Pago: {formatBRL(summary.paidAmount)} de {formatBRL(summary.invoiceTotal)}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {summary.isPaid ? (
                        <Badge variant="emerald" dot>
                          Fatura paga
                        </Badge>
                      ) : summary.remainingAmount > 0 ? (
                        <button
                          type="button"
                          onClick={() => void handlePayInvoice(card, summary.remainingAmount)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-[12px] font-semibold text-white hover:bg-emerald-500"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Pagar fatura
                        </button>
                      ) : (
                        <Badge variant="neutral">Sem gastos</Badge>
                      )}
                    </div>
                  </div>

                  {/* Invoice Items */}
                  <div className="space-y-1.5 max-h-[200px] overflow-y-auto">
                    {summary.transactions.length === 0 ? (
                      <p className="text-[12px] text-app-text-subtle text-center py-4">
                        Nenhuma compra nesta fatura.
                      </p>
                    ) : (
                      summary.transactions.map((tx) => {
                        const cat = tx.categoryId ? categoryMap.get(tx.categoryId) : undefined;
                        return (
                          <div
                            key={tx.id}
                            className="flex items-center justify-between gap-2 text-[12px] py-1.5 border-b border-app-border/60 last:border-0"
                          >
                            <div className="min-w-0">
                              <div className="font-medium truncate">{tx.description}</div>
                              <div className="text-[10.5px] text-app-text-subtle tabular-nums">
                                {tx.date.split('-').reverse().join('/')} · {cat?.name ?? 'Geral'}
                              </div>
                            </div>
                            <span className="font-semibold tabular-nums shrink-0">
                              {formatBRL(tx.amount)}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                <div className="px-4 py-3 border-t border-app-border bg-app-surface-2/40 flex justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      openQuickTxModal({
                        defaultType: 'expense',
                      })
                    }
                    className="text-[12px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                  >
                    + Lançar compra neste cartão
                  </button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <CreditCardFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        editingCard={editingCard}
      />
      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Excluir cartão"
        description={`Tem certeza de que deseja excluir "${confirmDelete?.name ?? ''}"?`}
        onConfirm={async () => {
          if (!confirmDelete) return;
          try {
            await deleteCreditCard(confirmDelete.id);
          } catch (err) {
            pushToast('error', err instanceof Error ? err.message : 'Erro ao excluir cartão.');
          }
          setConfirmDelete(null);
        }}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
