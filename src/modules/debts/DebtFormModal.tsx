import { useEffect, useMemo, useState } from 'react';
import {
  AMORTIZATION_SYSTEM_LABELS,
  DEBT_TYPE_LABELS,
} from '@/domain/defaults';
import { debtInputSchema } from '@/domain/schemas';
import type { AmortizationSystem, Debt, DebtType } from '@/domain/types';
import {
  formatBRL,
  formatPercent,
  generateAmortizationSchedule,
  getCurrentIsoDate,
} from '@/engine';
import { useAppStore } from '@/stores/useAppStore';
import { createId } from '@/utils/id';
import { Modal } from '@/components/ui/Modal';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { HelpTip } from '@/components/ui/HelpTip';

interface DebtFormModalProps {
  open: boolean;
  onClose: () => void;
  editingDebt?: Debt | null;
}

export function DebtFormModal({ open, onClose, editingDebt }: DebtFormModalProps) {
  const rawAccounts = useAppStore((s) => s.data.accounts);
  const accounts = useMemo(() => rawAccounts.filter((a) => !a.archived), [rawAccounts]);
  const saveDebt = useAppStore((s) => s.saveDebt);

  const [name, setName] = useState('');
  const [creditor, setCreditor] = useState('');
  const [type, setType] = useState<DebtType>('loan');
  const [originalAmount, setOriginalAmount] = useState(0);
  const [currentBalance, setCurrentBalance] = useState(0);
  const [monthlyRatePct, setMonthlyRatePct] = useState(1.5);
  const [cetAnnualPct, setCetAnnualPct] = useState<string>('');
  const [system, setSystem] = useState<AmortizationSystem>('PRICE');
  const [totalInstallments, setTotalInstallments] = useState(12);
  const [paidInstallments, setPaidInstallments] = useState(0);
  const [installmentAmount, setInstallmentAmount] = useState(0);
  const [firstDueDate, setFirstDueDate] = useState(getCurrentIsoDate());
  const [linkedAccountId, setLinkedAccountId] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingDebt) {
      setName(editingDebt.name);
      setCreditor(editingDebt.creditor);
      setType(editingDebt.type);
      setOriginalAmount(editingDebt.originalAmount);
      setCurrentBalance(editingDebt.currentBalance);
      setMonthlyRatePct(Number((editingDebt.nominalInterestRateMonthly * 100).toFixed(4)));
      setCetAnnualPct(
        editingDebt.cetAnnual !== undefined
          ? String(Number((editingDebt.cetAnnual * 100).toFixed(2)))
          : '',
      );
      setSystem(editingDebt.amortizationSystem);
      setTotalInstallments(editingDebt.totalInstallments);
      setPaidInstallments(editingDebt.paidInstallments);
      setInstallmentAmount(editingDebt.installmentAmount ?? 0);
      setFirstDueDate(editingDebt.firstDueDate);
      setLinkedAccountId(editingDebt.linkedAccountId ?? '');
      setNotes(editingDebt.notes ?? '');
    } else {
      setName('');
      setCreditor('');
      setType('loan');
      setOriginalAmount(0);
      setCurrentBalance(0);
      setMonthlyRatePct(1.5);
      setCetAnnualPct('');
      setSystem('PRICE');
      setTotalInstallments(12);
      setPaidInstallments(0);
      setInstallmentAmount(0);
      setFirstDueDate(getCurrentIsoDate());
      setLinkedAccountId(accounts[0]?.id ?? '');
      setNotes('');
    }
  }, [open, editingDebt, accounts.length]);

  const preview = useMemo(() => {
    const remaining = Math.max(0, totalInstallments - paidInstallments);
    if (currentBalance <= 0 || remaining <= 0) return null;
    try {
      return generateAmortizationSchedule({
        principal: currentBalance,
        monthlyRate: Math.max(0, monthlyRatePct / 100),
        totalInstallments: remaining,
        system,
        customInstallment: system === 'CUSTOM' && installmentAmount > 0 ? installmentAmount : undefined,
        firstDueDate,
      });
    } catch {
      return null;
    }
  }, [currentBalance, monthlyRatePct, totalInstallments, paidInstallments, system, installmentAmount, firstDueDate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedCet = cetAnnualPct.trim()
      ? Number(cetAnnualPct.replace(',', '.')) / 100
      : undefined;

    const effectiveOriginal = originalAmount > 0 ? originalAmount : currentBalance;

    const parsed = debtInputSchema.safeParse({
      name,
      creditor,
      type,
      originalAmount: effectiveOriginal,
      currentBalance,
      nominalInterestRateMonthly: monthlyRatePct / 100,
      cetAnnual: parsedCet !== undefined && Number.isFinite(parsedCet) ? parsedCet : undefined,
      amortizationSystem: system,
      totalInstallments: Number(totalInstallments),
      paidInstallments: Number(paidInstallments),
      installmentAmount:
        system === 'CUSTOM'
          ? installmentAmount
          : preview?.firstInstallment ?? (installmentAmount || undefined),
      startDate: editingDebt?.startDate ?? getCurrentIsoDate(),
      firstDueDate,
      status: currentBalance <= 0 ? 'paid_off' : editingDebt?.status ?? 'active',
      linkedAccountId: linkedAccountId || undefined,
      notes: notes || undefined,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Verifique os dados informados.');
      return;
    }

    setSaving(true);
    try {
      const now = new Date().toISOString();
      await saveDebt(
        {
          id: editingDebt?.id ?? createId('debt'),
          ...parsed.data,
          createdAt: editingDebt?.createdAt ?? now,
          updatedAt: now,
        },
        true,
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar dívida.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingDebt ? 'Editar dívida' : 'Cadastrar dívida ou empréstimo'}
      subtitle="Geramos automaticamente o cronograma de parcelas, juros e custo total."
      size="lg"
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
            form="debt-form"
            disabled={saving}
            className="rounded-xl bg-emerald-600 px-5 py-2 text-[13px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
          >
            {saving ? 'Salvando...' : 'Salvar dívida'}
          </button>
        </>
      }
    >
      <form id="debt-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[12px] text-rose-500">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Nome da dívida *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Financiamento carro, Empréstimo banco"
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Credor / Instituição *
            </label>
            <input
              type="text"
              value={creditor}
              onChange={(e) => setCreditor(e.target.value)}
              placeholder="Ex.: Itaú, Nubank, Familiar"
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px]"
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">Tipo</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as DebtType)}
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px]"
            >
              {Object.entries(DEBT_TYPE_LABELS).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Saldo devedor atual *
            </label>
            <CurrencyInput
              value={currentBalance}
              onChange={(v) => {
                setCurrentBalance(v);
                if (!editingDebt && originalAmount === 0) setOriginalAmount(v);
              }}
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Valor original contratado
            </label>
            <CurrencyInput value={originalAmount} onChange={setOriginalAmount} />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Juros (% ao mês) *
              <HelpTip text="Taxa de juros cobrada por mês. Se só souber a taxa anual, pode converter depois ou informar aproximado." />
            </label>
            <input
              type="number"
              step="0.01"
              min={0}
              value={monthlyRatePct}
              onChange={(e) => setMonthlyRatePct(Number(e.target.value))}
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] tabular-nums"
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Como as parcelas são calculadas
              <HelpTip text="PRICE = parcela fixa do começo ao fim. SAC = começa maior e vai diminuindo todo mês (comum em imóveis/carros)." />
            </label>
            <select
              value={system}
              onChange={(e) => setSystem(e.target.value as AmortizationSystem)}
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px]"
            >
              {Object.entries(AMORTIZATION_SYSTEM_LABELS).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              CET anual % (opcional)
              <HelpTip text="Custo Efetivo Total: inclui juros + seguros + tarifas. Sempre ajuda a comparar qual dívida é mais cara." />
            </label>
            <input
              type="text"
              value={cetAnnualPct}
              onChange={(e) => setCetAnnualPct(e.target.value)}
              placeholder="Ex.: 21,5"
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] tabular-nums"
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Total de parcelas restantes *
            </label>
            <input
              type="number"
              min={1}
              max={600}
              value={totalInstallments}
              onChange={(e) => setTotalInstallments(Number(e.target.value))}
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] tabular-nums"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Próximo vencimento *
            </label>
            <input
              type="date"
              value={firstDueDate}
              onChange={(e) => setFirstDueDate(e.target.value)}
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] tabular-nums"
            />
          </div>

          {system === 'CUSTOM' && (
            <div>
              <label className="block text-[12px] font-medium text-app-text-muted mb-1">
                Valor da parcela fixa
              </label>
              <CurrencyInput value={installmentAmount} onChange={setInstallmentAmount} />
            </div>
          )}

          {accounts.length > 0 && (
            <div>
              <label className="block text-[12px] font-medium text-app-text-muted mb-1">
                Conta usada para pagar
              </label>
              <select
                value={linkedAccountId}
                onChange={(e) => setLinkedAccountId(e.target.value)}
                className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px]"
              >
                <option value="">Opcional</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Live Calculation Preview */}
        {preview && (
          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-[12px]">
            <div>
              <div className="text-app-text-subtle">1ª parcela estimada</div>
              <div className="font-bold tabular-nums text-app-text">
                {formatBRL(preview.firstInstallment)}
              </div>
            </div>
            <div>
              <div className="text-app-text-subtle">Última parcela</div>
              <div className="font-bold tabular-nums text-app-text">
                {formatBRL(preview.lastInstallment)}
              </div>
            </div>
            <div>
              <div className="text-app-text-subtle">Total de juros</div>
              <div className="font-bold tabular-nums text-rose-500">
                {formatBRL(preview.totalInterest)}
              </div>
            </div>
            <div>
              <div className="text-app-text-subtle">CET est. anual</div>
              <div className="font-bold tabular-nums text-amber-500">
                {formatPercent(preview.estimatedAnnualCet * 100, 1)}
              </div>
            </div>
          </div>
        )}

        <div>
          <label className="block text-[12px] font-medium text-app-text-muted mb-1">
            Anotações (opcional)
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ex.: Desconto para quitação antecipada..."
            className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px]"
          />
        </div>
      </form>
    </Modal>
  );
}
