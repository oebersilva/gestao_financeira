import { useEffect, useMemo, useState } from 'react';
import { INVESTMENT_MOVEMENT_LABELS } from '@/domain/defaults';
import { investmentMovementInputSchema } from '@/domain/schemas';
import type { Investment, InvestmentMovementType } from '@/domain/types';
import { formatBRL, getCurrentIsoDate, roundMoney } from '@/engine';
import { useAppStore } from '@/stores/useAppStore';
import { createId } from '@/utils/id';
import { Modal } from '@/components/ui/Modal';
import { CurrencyInput } from '@/components/ui/CurrencyInput';

interface InvestmentMovementModalProps {
  open: boolean;
  onClose: () => void;
  investment: Investment | null;
}

const MOVEMENT_TYPES: InvestmentMovementType[] = [
  'contribution',
  'redemption',
  'dividend',
  'jcp',
  'interest',
  'fee',
  'tax',
];

export function InvestmentMovementModal({
  open,
  onClose,
  investment,
}: InvestmentMovementModalProps) {
  const rawAccounts = useAppStore((s) => s.data.accounts);
  const accounts = useMemo(() => rawAccounts.filter((a) => !a.archived), [rawAccounts]);
  const recordInvestmentMovement = useAppStore((s) => s.recordInvestmentMovement);

  const [type, setType] = useState<InvestmentMovementType>('contribution');
  const [date, setDate] = useState(getCurrentIsoDate());
  const [grossAmount, setGrossAmount] = useState(0);
  const [feeAmount, setFeeAmount] = useState(0);
  const [taxAmount, setTaxAmount] = useState(0);
  const [quantity, setQuantity] = useState('');
  const [linkedAccountId, setLinkedAccountId] = useState('');
  const [createPassiveIncomeTx, setCreatePassiveIncomeTx] = useState(true);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !investment) return;
    setError(null);
    setType('contribution');
    setDate(getCurrentIsoDate());
    setGrossAmount(0);
    setFeeAmount(0);
    setTaxAmount(0);
    setQuantity('');
    setLinkedAccountId(investment.accountId ?? accounts[0]?.id ?? '');
    setCreatePassiveIncomeTx(true);
    setNotes('');
  }, [open, investment, accounts.length]);

  const isPassive = type === 'dividend' || type === 'jcp' || type === 'interest';
  const netAmount = Math.max(0, roundMoney(grossAmount - feeAmount - taxAmount));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!investment) return;
    setError(null);

    const parsedQty = quantity.trim() ? Number(quantity.replace(',', '.')) : undefined;
    const parsed = investmentMovementInputSchema.safeParse({
      investmentId: investment.id,
      type,
      date,
      quantity: parsedQty && Number.isFinite(parsedQty) ? parsedQty : undefined,
      unitPrice:
        parsedQty && parsedQty > 0 ? roundMoney(grossAmount / parsedQty) : undefined,
      grossAmount,
      feeAmount,
      taxAmount,
      linkedAccountId: linkedAccountId || undefined,
      notes: notes || undefined,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Dados inválidos.');
      return;
    }

    setSaving(true);
    try {
      const now = new Date().toISOString();
      await recordInvestmentMovement(
        {
          id: createId('mov'),
          ...parsed.data,
          netAmount: type === 'contribution' ? roundMoney(grossAmount + feeAmount) : netAmount,
          createdAt: now,
          updatedAt: now,
        },
        { createPassiveIncomeTx: isPassive && createPassiveIncomeTx },
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao registrar movimentação.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open && Boolean(investment)}
      onClose={onClose}
      title="Registrar movimentação"
      subtitle={investment ? `${investment.name}${investment.ticker ? ` (${investment.ticker})` : ''}` : ''}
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
            form="inv-mov-form"
            disabled={saving}
            className="rounded-xl bg-emerald-600 px-5 py-2 text-[13px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
          >
            {saving ? 'Registrando...' : 'Confirmar'}
          </button>
        </>
      }
    >
      <form id="inv-mov-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[12px] text-rose-500">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Operação
            </label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as InvestmentMovementType)}
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px]"
            >
              {MOVEMENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {INVESTMENT_MOVEMENT_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">Data *</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] tabular-nums"
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Valor bruto *
            </label>
            <CurrencyInput value={grossAmount} onChange={setGrossAmount} />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Quantidade (opc.)
            </label>
            <input
              type="text"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              placeholder="Ex.: 10"
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] tabular-nums"
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Taxas / Corretagem
            </label>
            <CurrencyInput value={feeAmount} onChange={setFeeAmount} />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Imposto retido (IR / IOF)
            </label>
            <CurrencyInput value={taxAmount} onChange={setTaxAmount} />
          </div>
        </div>

        <div className="rounded-xl border border-app-border bg-app-surface-2 px-3.5 py-2.5 flex justify-between text-[12.5px]">
          <span className="text-app-text-muted">
            {type === 'contribution' ? 'Total debitado (bruto + taxas):' : 'Valor líquido:'}
          </span>
          <strong className="tabular-nums text-emerald-500">
            {formatBRL(type === 'contribution' ? grossAmount + feeAmount : netAmount)}
          </strong>
        </div>

        {accounts.length > 0 && (
          <div className="space-y-2">
            <label className="block text-[12px] font-medium text-app-text-muted">
              Conta de origem/destino (opcional)
            </label>
            <select
              value={linkedAccountId}
              onChange={(e) => setLinkedAccountId(e.target.value)}
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px]"
            >
              <option value="">Não movimentar saldo de conta</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            {isPassive && linkedAccountId && (
              <label className="inline-flex items-center gap-2 text-[12px] text-app-text-muted cursor-pointer">
                <input
                  type="checkbox"
                  checked={createPassiveIncomeTx}
                  onChange={(e) => setCreatePassiveIncomeTx(e.target.checked)}
                  className="accent-emerald-600"
                />
                Somar automaticamente como Renda Passiva no Dashboard
              </label>
            )}
          </div>
        )}

        <div>
          <label className="block text-[12px] font-medium text-app-text-muted mb-1">
            Observações (opcional)
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ex.: Aporte mensal planejado"
            className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px]"
          />
        </div>
      </form>
    </Modal>
  );
}
