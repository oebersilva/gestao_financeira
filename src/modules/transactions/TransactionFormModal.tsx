import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Plus, Repeat } from 'lucide-react';
import {
  RECURRENCE_FREQUENCY_LABELS,
  TRANSACTION_STATUS_LABELS,
  TRANSACTION_TYPE_LABELS,
} from '@/domain/defaults';
import { categoryInputSchema, transactionInputSchema } from '@/domain/schemas';
import type {
  RecurrenceFrequency,
  Transaction,
  TransactionStatus,
  TransactionType,
} from '@/domain/types';
import {
  buildInstallmentPurchaseDrafts,
  computeInvoiceMonth,
  formatBRL,
  getCurrentIsoDate,
  getCurrentMonth,
  roundMoney,
} from '@/engine';
import { useAppStore } from '@/stores/useAppStore';
import { cn, createId } from '@/utils/id';
import { Modal } from '@/components/ui/Modal';
import { CurrencyInput } from '@/components/ui/CurrencyInput';

interface TransactionFormModalProps {
  open: boolean;
  onClose: () => void;
  defaultType?: TransactionType;
  defaultStatus?: TransactionStatus;
  defaultCardId?: string;
  defaultInvoiceMonth?: string;
  defaultDestinationAccountId?: string;
  defaultDescription?: string;
  editingTx?: Transaction | null;
}

export function TransactionFormModal({
  open,
  onClose,
  defaultType = 'expense',
  defaultStatus = 'paid',
  defaultCardId,
  defaultInvoiceMonth,
  defaultDestinationAccountId,
  defaultDescription,
  editingTx,
}: TransactionFormModalProps) {
  const rawAccounts = useAppStore((s) => s.data.accounts);
  const rawCategories = useAppStore((s) => s.data.categories);
  const rawCards = useAppStore((s) => s.data.creditCards);
  const accounts = useMemo(() => rawAccounts.filter((a) => !a.archived), [rawAccounts]);
  const categories = useMemo(() => rawCategories.filter((c) => !c.archived), [rawCategories]);
  const cards = useMemo(() => rawCards.filter((c) => !c.archived), [rawCards]);
  const saveTransaction = useAppStore((s) => s.saveTransaction);
  const saveCategory = useAppStore((s) => s.saveCategory);
  const saveRecurrence = useAppStore((s) => s.saveRecurrence);
  const bulkImportTransactions = useAppStore((s) => s.bulkImportTransactions);

  const [type, setType] = useState<TransactionType>(defaultType);
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<TransactionStatus>(defaultStatus);
  const [amount, setAmount] = useState(0);
  const [useGrossBreakdown, setUseGrossBreakdown] = useState(false);
  const [grossAmount, setGrossAmount] = useState(0);
  const [taxAmount, setTaxAmount] = useState(0);
  const [provisionAmount, setProvisionAmount] = useState(0);
  const [date, setDate] = useState(getCurrentIsoDate());
  const [dueDate, setDueDate] = useState('');
  const [accountId, setAccountId] = useState('');
  const [destinationAccountId, setDestinationAccountId] = useState('');
  const [creditCardId, setCreditCardId] = useState('');
  const [invoiceMonth, setInvoiceMonth] = useState(getCurrentMonth());
  const [installments, setInstallments] = useState(1);
  const [categoryId, setCategoryId] = useState('');
  const [notes, setNotes] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  // Criação rápida de categoria inline
  const [newCatOpen, setNewCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatEssential, setNewCatEssential] = useState(true);
  // Recorrência rápida inline
  const [repeatMonthly, setRepeatMonthly] = useState(false);
  const [repeatFrequency, setRepeatFrequency] = useState<RecurrenceFrequency>('monthly');
  const [repeatDay, setRepeatDay] = useState<number>(new Date().getDate());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const filteredCategories = useMemo(
    () =>
      categories.filter((c) => (type === 'income' ? c.type === 'income' : c.type === 'expense')),
    [categories, type],
  );

  useEffect(() => {
    if (!open) return;
    setError(null);
    setNewCatOpen(false);
    setNewCatName('');
    setNewCatEssential(true);
    setRepeatMonthly(false);
    setRepeatFrequency('monthly');
    if (editingTx) {
      setType(editingTx.type);
      setDescription(editingTx.description);
      setStatus(editingTx.status);
      setAmount(editingTx.amount);
      const hasBreakdown = Boolean(
        editingTx.grossAmount || editingTx.taxAmount || editingTx.provisionAmount,
      );
      setUseGrossBreakdown(hasBreakdown);
      setGrossAmount(editingTx.grossAmount ?? editingTx.amount);
      setTaxAmount(editingTx.taxAmount ?? 0);
      setProvisionAmount(editingTx.provisionAmount ?? 0);
      setDate(editingTx.date);
      setDueDate(editingTx.dueDate ?? '');
      setAccountId(editingTx.accountId);
      setDestinationAccountId(editingTx.destinationAccountId ?? '');
      setCreditCardId(editingTx.creditCardId ?? '');
      setInvoiceMonth(editingTx.invoiceMonth ?? getCurrentMonth());
      setInstallments(1);
      setCategoryId(editingTx.categoryId ?? '');
      setNotes(editingTx.notes ?? '');
      setShowAdvanced(
        hasBreakdown ||
          editingTx.status !== 'paid' ||
          Boolean(editingTx.dueDate) ||
          Boolean(editingTx.notes),
      );
    } else {
      const today = getCurrentIsoDate();
      setType(defaultType);
      setDescription(defaultDescription ?? '');
      setStatus(defaultStatus);
      setAmount(0);
      setUseGrossBreakdown(false);
      setGrossAmount(0);
      setTaxAmount(0);
      setProvisionAmount(0);
      setDate(today);
      setDueDate(defaultStatus === 'pending' || defaultStatus === 'scheduled' ? today : '');
      setRepeatDay(Number(today.slice(8, 10)) || 10);
      const defaultOpAcc =
        accounts.find((a) => a.purpose === 'operational') ?? accounts[0];
      setAccountId(defaultOpAcc?.id ?? '');
      const fallbackDest =
        defaultDestinationAccountId &&
        accounts.some((a) => a.id === defaultDestinationAccountId)
          ? defaultDestinationAccountId
          : accounts.find((a) => a.id !== defaultOpAcc?.id)?.id ?? '';
      setDestinationAccountId(fallbackDest);
      setCreditCardId(defaultCardId ?? '');
      setInvoiceMonth(defaultInvoiceMonth ?? getCurrentMonth());
      setInstallments(1);
      const defaultCat = categories.find((c) =>
        defaultType === 'income' ? c.type === 'income' : c.type === 'expense',
      );
      setCategoryId(defaultCat?.id ?? '');
      setNotes('');
      setShowAdvanced(false);
    }
  }, [
    open,
    editingTx,
    defaultType,
    defaultStatus,
    defaultCardId,
    defaultInvoiceMonth,
    defaultDestinationAccountId,
    defaultDescription,
    accounts.length,
  ]);

  useEffect(() => {
    if (!open) return;
    if (type === 'income' || type === 'expense') {
      const valid = filteredCategories.some((c) => c.id === categoryId);
      if (!valid) {
        setCategoryId(filteredCategories[0]?.id ?? '');
      }
    }
  }, [type, open]);

  const computedNetIncome = Math.max(0, roundMoney(grossAmount - taxAmount - provisionAmount));
  const effectiveAmount = type === 'income' && useGrossBreakdown ? computedNetIncome : amount;
  const selectedCard = cards.find((c) => c.id === creditCardId);

  const handleCreateQuickCategory = async () => {
    const catType = type === 'income' ? 'income' : 'expense';
    const parsed = categoryInputSchema.safeParse({
      name: newCatName.trim(),
      type: catType,
      isEssential: catType === 'expense' ? newCatEssential : false,
      isTax: false,
      isProvision: false,
      color: catType === 'income' ? '#10B981' : '#0EA5E9',
      icon: 'Tag',
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Informe um nome válido para a categoria.');
      return;
    }
    const now = new Date().toISOString();
    const id = createId('cat');
    await saveCategory({
      id,
      ...parsed.data,
      isSystem: false,
      archived: false,
      createdAt: now,
      updatedAt: now,
    });
    setCategoryId(id);
    setNewCatName('');
    setNewCatOpen(false);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (accounts.length === 0) {
      setError('Cadastre ao menos uma conta antes de registrar movimentações.');
      return;
    }

    // Compra parcelada nova no cartão de crédito
    if (!editingTx && type === 'expense' && selectedCard && installments > 1) {
      if (!description.trim() || description.trim().length < 2) {
        setError('Informe uma descrição para a compra.');
        return;
      }
      if (effectiveAmount <= 0) {
        setError('O valor total deve ser maior que zero.');
        return;
      }
      setSaving(true);
      try {
        const drafts = buildInstallmentPurchaseDrafts({
          description: description.trim(),
          totalAmount: effectiveAmount,
          installments,
          purchaseDate: date,
          card: selectedCard,
          categoryId,
          notes: notes || undefined,
        });
        const now = new Date().toISOString();
        const txs: Transaction[] = drafts.map((d) => ({
          ...d,
          id: createId('tx'),
          createdAt: now,
          updatedAt: now,
        }));
        await bulkImportTransactions(txs);
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao parcelar compra.');
      } finally {
        setSaving(false);
      }
      return;
    }

    const resolvedInvoiceMonth =
      selectedCard && type === 'expense'
        ? computeInvoiceMonth(date, selectedCard.closingDay)
        : type === 'card_payment' && selectedCard
          ? invoiceMonth
          : undefined;

    const resolvedStatus = type === 'expense' && selectedCard ? 'paid' : status;

    const payload = {
      description,
      type,
      status: resolvedStatus,
      amount: effectiveAmount,
      grossAmount: type === 'income' && useGrossBreakdown ? grossAmount : undefined,
      taxAmount: type === 'income' && useGrossBreakdown ? taxAmount : undefined,
      provisionAmount: type === 'income' && useGrossBreakdown ? provisionAmount : undefined,
      date,
      dueDate: dueDate || undefined,
      paidAt: resolvedStatus === 'paid' ? editingTx?.paidAt ?? date : undefined,
      accountId:
        type === 'expense' && selectedCard ? selectedCard.paymentAccountId : accountId,
      destinationAccountId: type === 'transfer' ? destinationAccountId : undefined,
      creditCardId:
        (type === 'expense' || type === 'card_payment') && selectedCard
          ? selectedCard.id
          : undefined,
      invoiceMonth: resolvedInvoiceMonth,
      categoryId: type === 'income' || type === 'expense' ? categoryId : undefined,
      competenceMonth: resolvedInvoiceMonth ?? date.slice(0, 7),
      notes: notes || undefined,
    };

    const parsed = transactionInputSchema.safeParse(payload);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Verifique os campos do lançamento.');
      return;
    }

    setSaving(true);
    try {
      const now = new Date().toISOString();
      const canCreateRecurrence =
        (type === 'income' || type === 'expense') &&
        !selectedCard &&
        !editingTx?.recurrenceId &&
        repeatMonthly &&
        Boolean(parsed.data.categoryId);

      let linkedRecurrenceId = editingTx?.recurrenceId;
      if (canCreateRecurrence && parsed.data.categoryId) {
        const recId = createId('rec');
        const clampedDay = Math.min(31, Math.max(1, Math.round(repeatDay || Number((dueDate || date).slice(8, 10)) || 10)));
        await saveRecurrence({
          id: recId,
          description: parsed.data.description,
          type: type === 'income' ? 'income' : 'expense',
          amount: parsed.data.amount,
          grossAmount: parsed.data.grossAmount,
          taxAmount: parsed.data.taxAmount,
          provisionAmount: parsed.data.provisionAmount,
          frequency: repeatFrequency,
          dayOfMonth: clampedDay,
          accountId: parsed.data.accountId,
          categoryId: parsed.data.categoryId,
          startDate: parsed.data.dueDate ?? parsed.data.date,
          active: true,
          notes: parsed.data.notes,
          createdAt: now,
          updatedAt: now,
        });
        linkedRecurrenceId = recId;
      }

      await saveTransaction({
        id: editingTx?.id ?? createId('tx'),
        ...parsed.data,
        dueDate:
          parsed.data.dueDate ??
          (parsed.data.status === 'pending' || parsed.data.status === 'scheduled'
            ? parsed.data.date
            : undefined),
        competenceMonth:
          resolvedInvoiceMonth ?? (parsed.data.dueDate ?? parsed.data.date).slice(0, 7),
        recurrenceId: linkedRecurrenceId,
        debtInstallmentId: editingTx?.debtInstallmentId,
        importHash: editingTx?.importHash,
        tags: editingTx?.tags,
        createdAt: editingTx?.createdAt ?? now,
        updatedAt: now,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar movimentação.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingTx ? 'Editar lançamento' : 'Novo lançamento'}
      subtitle="Rápido no dia a dia. Toque em 'Mais detalhes' apenas quando precisar."
      size="md"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-app-border px-4 py-2 text-[13px] font-medium text-app-text-muted hover:bg-app-surface-hover"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="transaction-form"
            disabled={saving || accounts.length === 0}
            className="rounded-xl bg-emerald-600 px-5 py-2 text-[13px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
          >
            {saving ? 'Salvando...' : editingTx ? 'Atualizar' : 'Salvar'}
          </button>
        </>
      }
    >
      <form id="transaction-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[12px] text-rose-600 dark:text-rose-300">
            {error}
          </div>
        )}

        {/* Type Selector */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-xl border border-app-border bg-app-surface-2 p-1">
          {(['expense', 'income', 'transfer', 'card_payment'] as TransactionType[]).map((t) => {
            const active = type === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setType(t);
                  if (t !== 'expense' && t !== 'card_payment') setCreditCardId('');
                }}
                className={cn(
                  'rounded-lg px-2 py-2 text-[11.5px] font-semibold transition-colors',
                  active && t === 'expense' && 'bg-rose-500/15 text-rose-600 dark:text-rose-300',
                  active && t === 'income' && 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
                  active && t === 'transfer' && 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
                  active && t === 'card_payment' && 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
                  !active && 'text-app-text-muted hover:bg-app-surface-hover',
                )}
              >
                {t === 'card_payment' ? 'Pagar fatura' : TRANSACTION_TYPE_LABELS[t]}
              </button>
            );
          })}
        </div>

        {/* Core Everyday Fields */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              {!editingTx && type === 'expense' && selectedCard && installments > 1
                ? 'Valor total da compra *'
                : 'Valor *'}
            </label>
            <CurrencyInput
              value={type === 'income' && useGrossBreakdown ? computedNetIncome : amount}
              onChange={setAmount}
              disabled={type === 'income' && useGrossBreakdown}
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Data *
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] tabular-nums focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Descrição *
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                type === 'transfer'
                  ? 'Ex.: Guardar na reserva'
                  : type === 'income'
                    ? 'Ex.: Salário, Freelance, Dividendos'
                    : type === 'card_payment'
                      ? 'Ex.: Pagamento fatura cartão'
                      : 'Ex.: Mercado, Aluguel, Farmácia'
              }
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          {(type === 'income' || type === 'expense') && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-[12px] font-medium text-app-text-muted">
                  Categoria *
                </label>
                <button
                  type="button"
                  onClick={() => setNewCatOpen((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                >
                  <Plus className="h-3 w-3" />
                  {newCatOpen ? 'Cancelar' : 'Nova categoria'}
                </button>
              </div>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] focus:border-emerald-500 focus:outline-none"
              >
                {filteredCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                    {cat.type === 'expense' && cat.isEssential ? ' (Essencial)' : ''}
                  </option>
                ))}
              </select>

              {newCatOpen && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-2.5 space-y-2">
                  <input
                    type="text"
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder="Ex.: Telefone, Pets, Academia..."
                    className="w-full rounded-lg border border-app-border bg-app-surface px-2.5 py-1.5 text-[12.5px] focus:border-emerald-500 focus:outline-none"
                  />
                  <div className="flex items-center justify-between gap-2">
                    {type === 'expense' ? (
                      <label className="inline-flex items-center gap-1.5 text-[11.5px] text-app-text-muted cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newCatEssential}
                          onChange={(e) => setNewCatEssential(e.target.checked)}
                          className="accent-emerald-600"
                        />
                        Conta essencial
                      </label>
                    ) : (
                      <span />
                    )}
                    <button
                      type="button"
                      onClick={() => void handleCreateQuickCategory()}
                      className="rounded-lg bg-emerald-600 px-3 py-1 text-[11.5px] font-semibold text-white hover:bg-emerald-500"
                    >
                      Criar e usar
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Account or Credit Card Picker */}
          {type === 'expense' && cards.length > 0 ? (
            <div>
              <label className="block text-[12px] font-medium text-app-text-muted mb-1">
                Pago com
              </label>
              <select
                value={creditCardId ? `card:${creditCardId}` : `acc:${accountId}`}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val.startsWith('card:')) {
                    setCreditCardId(val.slice(5));
                  } else {
                    setCreditCardId('');
                    setAccountId(val.slice(4));
                    setInstallments(1);
                  }
                }}
                className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] focus:border-emerald-500 focus:outline-none"
              >
                <optgroup label="Contas bancárias">
                  {accounts.map((acc) => (
                    <option key={acc.id} value={`acc:${acc.id}`}>
                      {acc.name}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Cartões de crédito">
                  {cards.map((c) => (
                    <option key={c.id} value={`card:${c.id}`}>
                      Cartão: {c.name}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>
          ) : (
            <div>
              <label className="block text-[12px] font-medium text-app-text-muted mb-1">
                {type === 'transfer' ? 'Saiu de *' : 'Conta *'}
              </label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] focus:border-emerald-500 focus:outline-none"
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {type === 'transfer' && (
            <div>
              <label className="block text-[12px] font-medium text-app-text-muted mb-1">
                Foi para *
              </label>
              <select
                value={destinationAccountId}
                onChange={(e) => setDestinationAccountId(e.target.value)}
                className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] focus:border-emerald-500 focus:outline-none"
              >
                <option value="">Selecione...</option>
                {accounts
                  .filter((a) => a.id !== accountId)
                  .map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
              </select>
            </div>
          )}

          {/* Status rápido e vencimento SEMPRE visíveis para contas do dia a dia */}
          {(type === 'expense' || type === 'income') && !selectedCard && (
            <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-app-border bg-app-surface-2/60 p-3">
              <div>
                <span className="block text-[11.5px] font-medium text-app-text-muted mb-1.5">
                  Situação
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setStatus('paid')}
                    className={cn(
                      'rounded-lg border py-1.5 text-[11.5px] font-semibold transition-colors',
                      status === 'paid'
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'border-app-border text-app-text-muted hover:bg-app-surface-hover',
                    )}
                  >
                    {type === 'expense' ? 'Já paguei' : 'Já recebi'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStatus('pending');
                      if (!dueDate) setDueDate(date);
                    }}
                    className={cn(
                      'rounded-lg border py-1.5 text-[11.5px] font-semibold transition-colors',
                      status === 'pending' || status === 'scheduled'
                        ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        : 'border-app-border text-app-text-muted hover:bg-app-surface-hover',
                    )}
                  >
                    {type === 'expense' ? 'A pagar' : 'A receber'}
                  </button>
                </div>
              </div>
              {(status === 'pending' || status === 'scheduled') && (
                <div>
                  <label className="block text-[11.5px] font-medium text-app-text-muted mb-1.5">
                    Data de vencimento
                  </label>
                  <input
                    type="date"
                    value={dueDate || date}
                    onChange={(e) => {
                      setDueDate(e.target.value);
                      const d = Number(e.target.value.slice(8, 10));
                      if (d >= 1 && d <= 31) setRepeatDay(d);
                    }}
                    className="w-full rounded-lg border border-app-border bg-app-surface px-2.5 py-1.5 text-[12.5px] tabular-nums"
                  />
                </div>
              )}
            </div>
          )}

          {/* Opção de recorrência inline */}
          {(type === 'expense' || type === 'income') && !selectedCard && !editingTx?.recurrenceId && (
            <div className="sm:col-span-2 rounded-xl border border-app-border bg-app-surface-2/40 px-3 py-2.5 space-y-2.5">
              <label className="flex items-center gap-2 text-[12.5px] font-medium text-app-text cursor-pointer">
                <input
                  type="checkbox"
                  checked={repeatMonthly}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setRepeatMonthly(checked);
                    if (checked) {
                      const d = Number((dueDate || date).slice(8, 10));
                      if (d >= 1 && d <= 31) setRepeatDay(d);
                    }
                  }}
                  className="accent-emerald-600"
                />
                <Repeat className="h-3.5 w-3.5 text-emerald-500" />
                <span>Repetir todo mês (conta fixa / recorrente)</span>
              </label>

              {repeatMonthly && (
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <div>
                    <label className="block text-[11px] text-app-text-muted mb-1">Frequência</label>
                    <select
                      value={repeatFrequency}
                      onChange={(e) => setRepeatFrequency(e.target.value as RecurrenceFrequency)}
                      className="w-full rounded-lg border border-app-border bg-app-surface px-2.5 py-1.5 text-[12px]"
                    >
                      {Object.entries(RECURRENCE_FREQUENCY_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-app-text-muted mb-1">
                      Dia de vencimento
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={31}
                      value={repeatDay}
                      onChange={(e) => setRepeatDay(Number(e.target.value))}
                      className="w-full rounded-lg border border-app-border bg-app-surface px-2.5 py-1.5 text-[12px] tabular-nums"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Installment selector for new credit card purchase */}
          {!editingTx && type === 'expense' && selectedCard && (
            <div className="sm:col-span-2 flex items-center justify-between gap-3 rounded-xl border border-indigo-500/20 bg-indigo-500/5 px-3 py-2.5">
              <div className="text-[12px] text-app-text-muted">
                Compra no cartão <strong>{selectedCard.name}</strong> (não debita a conta agora).
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <label className="text-[11.5px] text-app-text-muted">Parcelas:</label>
                <select
                  value={installments}
                  onChange={(e) => setInstallments(Number(e.target.value))}
                  className="rounded-lg border border-app-border bg-app-surface px-2 py-1 text-[12px] tabular-nums"
                >
                  {Array.from({ length: 24 }, (_, idx) => idx + 1).map((n) => (
                    <option key={n} value={n}>
                      {n}x
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Card selector for card_payment */}
          {type === 'card_payment' && cards.length > 0 && (
            <>
              <div>
                <label className="block text-[12px] font-medium text-app-text-muted mb-1">
                  Cartão da fatura
                </label>
                <select
                  value={creditCardId}
                  onChange={(e) => setCreditCardId(e.target.value)}
                  className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px]"
                >
                  <option value="">Sem vínculo específico</option>
                  {cards.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-app-text-muted mb-1">
                  Mês da fatura
                </label>
                <input
                  type="month"
                  value={invoiceMonth}
                  onChange={(e) => setInvoiceMonth(e.target.value)}
                  className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] tabular-nums"
                />
              </div>
            </>
          )}
        </div>

        {/* Progressive Disclosure Toggle */}
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-app-text-muted hover:text-app-text"
        >
          {showAdvanced ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          {showAdvanced ? 'Ocultar detalhes' : 'Mais detalhes (status, impostos, vencimento, notas)'}
        </button>

        {showAdvanced && (
          <div className="space-y-3 rounded-xl border border-app-border bg-app-surface-2/60 p-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                  Situação
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as TransactionStatus)}
                  className="w-full rounded-xl border border-app-border bg-app-surface px-3 py-2 text-[12.5px]"
                >
                  {Object.entries(TRANSACTION_STATUS_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              {(status === 'pending' || status === 'scheduled') && (
                <div>
                  <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                    Data de vencimento
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full rounded-xl border border-app-border bg-app-surface px-3 py-2 text-[12.5px] tabular-nums"
                  />
                </div>
              )}
            </div>

            {type === 'income' && (
              <div className="space-y-2 pt-2 border-t border-app-border">
                <label className="inline-flex items-center gap-2 text-[12px] font-medium text-app-text-muted cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useGrossBreakdown}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setUseGrossBreakdown(checked);
                      if (checked && grossAmount === 0) setGrossAmount(amount);
                    }}
                    className="accent-emerald-600"
                  />
                  Separar Renda Bruta, Impostos e Provisões
                </label>

                {useGrossBreakdown && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-app-text-muted mb-1">Bruta</label>
                      <CurrencyInput value={grossAmount} onChange={setGrossAmount} />
                    </div>
                    <div>
                      <label className="block text-[11px] text-app-text-muted mb-1">Impostos</label>
                      <CurrencyInput value={taxAmount} onChange={setTaxAmount} />
                    </div>
                    <div>
                      <label className="block text-[11px] text-app-text-muted mb-1">Provisões</label>
                      <CurrencyInput value={provisionAmount} onChange={setProvisionAmount} />
                    </div>
                    <div className="sm:col-span-3 flex items-center justify-between text-[12px]">
                      <span className="text-app-text-muted">Líquido disponível:</span>
                      <strong className="text-emerald-500 tabular-nums">
                        {formatBRL(computedNetIncome)}
                      </strong>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                Observações
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Anotação opcional..."
                className="w-full rounded-xl border border-app-border bg-app-surface px-3 py-2 text-[12.5px]"
              />
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
}
