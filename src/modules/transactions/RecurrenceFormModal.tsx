import { useEffect, useMemo, useState } from 'react';
import { RECURRENCE_FREQUENCY_LABELS } from '@/domain/defaults';
import { recurrenceInputSchema } from '@/domain/schemas';
import type { Recurrence, RecurrenceFrequency } from '@/domain/types';
import { getCurrentIsoDate } from '@/engine';
import { useAppStore } from '@/stores/useAppStore';
import { createId } from '@/utils/id';
import { Modal } from '@/components/ui/Modal';
import { CurrencyInput } from '@/components/ui/CurrencyInput';

interface RecurrenceFormModalProps {
  open: boolean;
  onClose: () => void;
  editingRecurrence?: Recurrence | null;
}

export function RecurrenceFormModal({
  open,
  onClose,
  editingRecurrence,
}: RecurrenceFormModalProps) {
  const rawAccounts = useAppStore((s) => s.data.accounts);
  const rawCategories = useAppStore((s) => s.data.categories);
  const accounts = useMemo(() => rawAccounts.filter((a) => !a.archived), [rawAccounts]);
  const categories = useMemo(() => rawCategories.filter((c) => !c.archived), [rawCategories]);
  const saveRecurrence = useAppStore((s) => s.saveRecurrence);

  const [description, setDescription] = useState('');
  const [type, setType] = useState<'income' | 'expense'>('expense');
  const [amount, setAmount] = useState(0);
  const [frequency, setFrequency] = useState<RecurrenceFrequency>('monthly');
  const [dayOfMonth, setDayOfMonth] = useState(5);
  const [accountId, setAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [startDate, setStartDate] = useState(getCurrentIsoDate());
  const [endDate, setEndDate] = useState('');
  const [active, setActive] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const filteredCategories = categories.filter((c) => c.type === type);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingRecurrence) {
      setDescription(editingRecurrence.description);
      setType(editingRecurrence.type);
      setAmount(editingRecurrence.amount);
      setFrequency(editingRecurrence.frequency);
      setDayOfMonth(editingRecurrence.dayOfMonth);
      setAccountId(editingRecurrence.accountId);
      setCategoryId(editingRecurrence.categoryId);
      setStartDate(editingRecurrence.startDate);
      setEndDate(editingRecurrence.endDate ?? '');
      setActive(editingRecurrence.active);
    } else {
      setDescription('');
      setType('expense');
      setAmount(0);
      setFrequency('monthly');
      setDayOfMonth(5);
      setAccountId(accounts[0]?.id ?? '');
      setCategoryId(categories.find((c) => c.type === 'expense')?.id ?? '');
      setStartDate(getCurrentIsoDate());
      setEndDate('');
      setActive(true);
    }
  }, [open, editingRecurrence, accounts.length]);

  useEffect(() => {
    if (!open) return;
    if (!filteredCategories.some((c) => c.id === categoryId)) {
      setCategoryId(filteredCategories[0]?.id ?? '');
    }
  }, [type, open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = recurrenceInputSchema.safeParse({
      description,
      type,
      amount,
      frequency,
      dayOfMonth: Number(dayOfMonth),
      accountId,
      categoryId,
      startDate,
      endDate: endDate || undefined,
      active,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Dados inválidos.');
      return;
    }

    setSaving(true);
    try {
      const now = new Date().toISOString();
      await saveRecurrence({
        id: editingRecurrence?.id ?? createId('rec'),
        ...parsed.data,
        createdAt: editingRecurrence?.createdAt ?? now,
        updatedAt: now,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar recorrência.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingRecurrence ? 'Editar Recorrência' : 'Nova Recorrência'}
      subtitle="Gere automaticamente lançamentos previstos de salários e despesas fixas sem duplicidade."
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
            form="recurrence-form"
            disabled={saving || accounts.length === 0}
            className="rounded-xl bg-emerald-600 px-4 py-2 text-[13px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
          >
            {saving ? 'Salvando...' : 'Salvar Recorrência'}
          </button>
        </>
      }
    >
      <form id="recurrence-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[12px] text-rose-600 dark:text-rose-300">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="sm:col-span-2">
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Descrição *
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex.: Aluguel, Salário, Internet"
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">Tipo</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as 'income' | 'expense')}
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] focus:border-emerald-500 focus:outline-none"
            >
              <option value="expense">Despesa</option>
              <option value="income">Receita</option>
            </select>
          </div>

          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">Valor *</label>
            <CurrencyInput value={amount} onChange={setAmount} />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Frequência
            </label>
            <select
              value={frequency}
              onChange={(e) => setFrequency(e.target.value as RecurrenceFrequency)}
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] focus:border-emerald-500 focus:outline-none"
            >
              {Object.entries(RECURRENCE_FREQUENCY_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Dia de vencimento (1–31)
            </label>
            <input
              type="number"
              min={1}
              max={31}
              value={dayOfMonth}
              onChange={(e) => setDayOfMonth(Number(e.target.value))}
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] tabular-nums focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">Conta *</label>
            <select
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] focus:border-emerald-500 focus:outline-none"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Categoria *
            </label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] focus:border-emerald-500 focus:outline-none"
            >
              {filteredCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Data inicial
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] tabular-nums focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Data final (opcional)
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] tabular-nums focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        <label className="flex items-center gap-2 text-[12.5px] text-app-text-muted cursor-pointer">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
            className="accent-emerald-600"
          />
          Recorrência ativa
        </label>
      </form>
    </Modal>
  );
}
