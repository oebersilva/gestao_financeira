import { useEffect, useState } from 'react';
import type { Investment } from '@/domain/types';
import { formatBRL, formatPercent } from '@/engine';
import { useAppStore } from '@/stores/useAppStore';
import { Modal } from '@/components/ui/Modal';
import { CurrencyInput } from '@/components/ui/CurrencyInput';

interface UpdateValuationModalProps {
  open: boolean;
  onClose: () => void;
  investment: Investment | null;
}

export function UpdateValuationModal({
  open,
  onClose,
  investment,
}: UpdateValuationModalProps) {
  const updateInvestmentValuation = useAppStore((s) => s.updateInvestmentValuation);
  const [newValue, setNewValue] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && investment) {
      setNewValue(investment.currentMarketValue);
    }
  }, [open, investment]);

  if (!investment) return null;

  const delta = newValue - investment.currentMarketValue;
  const deltaPct =
    investment.currentMarketValue > 0 ? (delta / investment.currentMarketValue) * 100 : 0;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateInvestmentValuation(investment.id, newValue);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Atualizar valor atual"
      subtitle={`${investment.name}${investment.ticker ? ` (${investment.ticker})` : ''}`}
      size="sm"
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
            form="valuation-form"
            disabled={saving}
            className="rounded-xl bg-emerald-600 px-4 py-2 text-[13px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
          >
            {saving ? 'Salvando...' : 'Atualizar valor'}
          </button>
        </>
      }
    >
      <form id="valuation-form" onSubmit={handleSave} className="space-y-4">
        <div className="rounded-xl border border-app-border bg-app-surface-2 px-3.5 py-2.5 text-[12px] flex justify-between">
          <span className="text-app-text-muted">Último valor informado:</span>
          <strong className="tabular-nums">{formatBRL(investment.currentMarketValue)}</strong>
        </div>

        <div>
          <label className="block text-[12px] font-medium text-app-text-muted mb-1">
            Novo saldo / valor de mercado hoje
          </label>
          <CurrencyInput value={newValue} onChange={setNewValue} />
        </div>

        <div className="flex items-center justify-between text-[12px] px-1">
          <span className="text-app-text-muted">Variação desta atualização:</span>
          <strong
            className={`tabular-nums ${
              delta > 0 ? 'text-emerald-500' : delta < 0 ? 'text-rose-500' : 'text-app-text-muted'
            }`}
          >
            {delta >= 0 ? '+' : ''}
            {formatBRL(delta)} ({deltaPct >= 0 ? '+' : ''}
            {formatPercent(deltaPct, 1)})
          </strong>
        </div>

        <p className="text-[11px] text-app-text-subtle leading-relaxed">
          Atualização manual transparente: a plataforma registra a data desta atualização e nunca inventa cotações automáticas.
        </p>
      </form>
    </Modal>
  );
}
