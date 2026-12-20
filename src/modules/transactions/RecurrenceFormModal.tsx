import { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { RECURRENCE_FREQUENCY_LABELS } from '@/domain/defaults';
import { categoryInputSchema, recurrenceInputSchema } from '@/domain/schemas';
import type { Recurrence, RecurrenceFrequency } from '@/domain/types';
import { getCurrentIsoDate, getCurrentMonth } from '@/engine';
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
  const saveCategory = useAppStore((s) => s.saveCategory);
  const saveTransaction = useAppStore((s) => s.saveTransaction);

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
  const [createCurrentMonthPending, setCreateCurrentMonthPending] = useState(true);
  const [newCatOpen, setNewCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatEssential, setNewCatEssential] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const filteredCategories = categories.filter((c) => c.type === type);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setNewCatOpen(false);
    setNewCatName('');
    setNewCatEssential(true);
    setCreateCurrentMonthPending(true);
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

  const handleCreateQuickCategory = async () => {
    const parsed = categoryInputSchema.safeParse({
      name: newCatName.trim(),
      type,
      isEssential: type === 'expense' ? newCatEssential : false,
      isTax: false,
      isProvision: false,
      color: type === 'income' ? '#10B981' : '#0EA5E9',
      icon: 'Tag',
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Informe um nome válido.');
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
      const recId = editingRecurrence?.id ?? createId('rec');
      await saveRecurrence({
        id: recId,
        ...parsed.data,
        createdAt: editingRecurrence?.createdAt ?? now,
        updatedAt: now,
      });
      if (!editingRecurrence && createCurrentMonthPending && parsed.data.active) {
        const month = getCurrentMonth();
        const [y, m] = month.split('-').map(Number);
        const lastDay = new Date(y, m, 0).getDate();
        const clampedDay = Math.min(lastDay, Math.max(1, parsed.data.dayOfMonth));
        const dueIso = `${month}-${String(clampedDay).padStart(2, '0')}`;
        await saveTransaction({
          id: createId('tx'),
          description: parsed.data.description,
          type: parsed.data.type,
          status: 'pending',
          amount: parsed.data.amount,
          date: dueIso,
          dueDate: dueIso,
          accountId: parsed.data.accountId,
          categoryId: parsed.data.categoryId,
          recurrenceId: recId,
          competenceMonth: month,
          createdAt: now,
          updatedAt: now,
        });
      }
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
                {newCatOpen ? 'Cancelar' : 'Nova'}
              </button>
            </div>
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
            {newCatOpen && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-2.5 space-y-2">
                <input
                  type="text"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="Ex.: Telefone, Internet..."
                  className="w-full rounded-lg border border-app-border bg-app-surface px-2.5 py-1.5 text-[12.5px]"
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
                      Essencial
                    </label>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    onClick={() => void handleCreateQuickCategory()}
                    className="rounded-lg bg-emerald-600 px-3 py-1 text-[11.5px] font-semibold text-white hover:bg-emerald-500"
                  >
                    Criar
                  </button>
                </div>
              </div>
            )}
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

        <div className="space-y-2">
          <label className="flex items-center gap-2 text-[12.5px] text-app-text-muted cursor-pointer">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="accent-emerald-600"
            />
            Recorrência ativa
          </label>
          {!editingRecurrence && (
            <label className="flex items-center gap-2 text-[12.5px] text-app-text cursor-pointer">
              <input
                type="checkbox"
                checked={createCurrentMonthPending}
                onChange={(e) => setCreateCurrentMonthPending(e.target.checked)}
                className="accent-emerald-600"
              />
              Já lançar este mês em Contas a {type === 'expense' ? 'Pagar' : 'Receber'}
            </label>
          )}
        </div>
      </form>
    </Modal>
  );
}
