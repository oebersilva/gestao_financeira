import { useEffect, useMemo, useState } from 'react';
import { creditCardInputSchema } from '@/domain/schemas';
import type { CreditCard } from '@/domain/types';
import { useAppStore } from '@/stores/useAppStore';
import { createId } from '@/utils/id';
import { Modal } from '@/components/ui/Modal';
import { CurrencyInput } from '@/components/ui/CurrencyInput';

const COLORS = ['#6366F1', '#8B5CF6', '#EC4899', '#3B82F6', '#10B981', '#F59E0B', '#334155'];

interface CreditCardFormModalProps {
  open: boolean;
  onClose: () => void;
  editingCard?: CreditCard | null;
}

export function CreditCardFormModal({
  open,
  onClose,
  editingCard,
}: CreditCardFormModalProps) {
  const rawAccounts = useAppStore((s) => s.data.accounts);
  const accounts = useMemo(() => rawAccounts.filter((a) => !a.archived), [rawAccounts]);
  const saveCreditCard = useAppStore((s) => s.saveCreditCard);

  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [paymentAccountId, setPaymentAccountId] = useState('');
  const [limitAmount, setLimitAmount] = useState(5000);
  const [closingDay, setClosingDay] = useState(20);
  const [dueDay, setDueDay] = useState(28);
  const [color, setColor] = useState('#6366F1');
  const [archived, setArchived] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingCard) {
      setName(editingCard.name);
      setBrand(editingCard.brand ?? '');
      setPaymentAccountId(editingCard.paymentAccountId);
      setLimitAmount(editingCard.limitAmount);
      setClosingDay(editingCard.closingDay);
      setDueDay(editingCard.dueDay);
      setColor(editingCard.color);
      setArchived(editingCard.archived);
    } else {
      setName('');
      setBrand('');
      setPaymentAccountId(accounts[0]?.id ?? '');
      setLimitAmount(5000);
      setClosingDay(20);
      setDueDay(28);
      setColor('#6366F1');
      setArchived(false);
    }
  }, [open, editingCard, accounts.length]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsed = creditCardInputSchema.safeParse({
      name,
      brand: brand || undefined,
      paymentAccountId,
      limitAmount,
      closingDay: Number(closingDay),
      dueDay: Number(dueDay),
      color,
      archived,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Dados inválidos.');
      return;
    }

    setSaving(true);
    try {
      const now = new Date().toISOString();
      await saveCreditCard({
        id: editingCard?.id ?? createId('card'),
        ...parsed.data,
        createdAt: editingCard?.createdAt ?? now,
        updatedAt: now,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar cartão.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingCard ? 'Editar cartão' : 'Novo cartão de crédito'}
      subtitle="As compras entram na fatura e o pagamento dela nunca duplica suas despesas."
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
            form="card-form"
            disabled={saving || accounts.length === 0}
            className="rounded-xl bg-emerald-600 px-4 py-2 text-[13px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
          >
            {saving ? 'Salvando...' : 'Salvar cartão'}
          </button>
        </>
      }
    >
      <form id="card-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[12px] text-rose-500">
            {error}
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Nome do cartão *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Nubank, Black, Inter"
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Bandeira (opcional)
            </label>
            <input
              type="text"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="Ex.: Visa, Mastercard"
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Limite total
            </label>
            <CurrencyInput value={limitAmount} onChange={setLimitAmount} />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Conta que paga a fatura *
            </label>
            <select
              value={paymentAccountId}
              onChange={(e) => setPaymentAccountId(e.target.value)}
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px]"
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
              Dia de fechamento (1–31)
            </label>
            <input
              type="number"
              min={1}
              max={31}
              value={closingDay}
              onChange={(e) => setClosingDay(Number(e.target.value))}
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] tabular-nums"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Dia de vencimento (1–31)
            </label>
            <input
              type="number"
              min={1}
              max={31}
              value={dueDay}
              onChange={(e) => setDueDay(Number(e.target.value))}
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] tabular-nums"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              className={`h-7 w-7 rounded-full transition-transform ${
                color === c ? 'ring-2 ring-offset-2 ring-emerald-500 scale-110 ring-offset-app-surface' : ''
              }`}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>

        {editingCard && (
          <label className="flex items-center gap-2 text-[12.5px] text-app-text-muted cursor-pointer">
            <input
              type="checkbox"
              checked={archived}
              onChange={(e) => setArchived(e.target.checked)}
              className="accent-emerald-600"
            />
            Arquivar cartão
          </label>
        )}
      </form>
    </Modal>
  );
}
