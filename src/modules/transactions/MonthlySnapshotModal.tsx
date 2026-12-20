import { useState } from 'react';
import { RefreshCw, Trash2, PencilLine } from 'lucide-react';
import { monthlySnapshotInputSchema } from '@/domain/schemas';
import type { MonthlySnapshot } from '@/domain/types';
import {
  formatBRL,
  formatMonthLabel,
  getCurrentMonth,
  roundMoney,
} from '@/engine';
import { useAppStore } from '@/stores/useAppStore';
import { Modal } from '@/components/ui/Modal';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { Badge } from '@/components/ui/Badge';

interface MonthlySnapshotModalProps {
  open: boolean;
  onClose: () => void;
}

export function MonthlySnapshotModal({ open, onClose }: MonthlySnapshotModalProps) {
  const snapshots = useAppStore((s) => s.data.monthlySnapshots);
  const saveMonthlySnapshot = useAppStore((s) => s.saveMonthlySnapshot);
  const deleteMonthlySnapshot = useAppStore((s) => s.deleteMonthlySnapshot);
  const syncSnapshotNow = useAppStore((s) => s.syncSnapshotNow);

  const [month, setMonth] = useState(getCurrentMonth());
  const [operationalBalance, setOperationalBalance] = useState(0);
  const [emergencyReserveTotal, setEmergencyReserveTotal] = useState(0);
  const [retirementInvestedTotal, setRetirementInvestedTotal] = useState(0);
  const [goalInvestedTotal, setGoalInvestedTotal] = useState(0);
  const [totalDebtBalance, setTotalDebtBalance] = useState(0);
  const [grossIncome, setGrossIncome] = useState(0);
  const [taxesAndProvisions, setTaxesAndProvisions] = useState(0);
  const [netIncome, setNetIncome] = useState(0);
  const [essentialExpenses, setEssentialExpenses] = useState(0);
  const [totalExpenses, setTotalExpenses] = useState(0);
  const [passiveIncome, setPassiveIncome] = useState(0);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  const sorted = [...snapshots].sort((a, b) => b.month.localeCompare(a.month));

  const loadIntoForm = (snap: MonthlySnapshot) => {
    setMonth(snap.month);
    setOperationalBalance(snap.operationalBalance);
    setEmergencyReserveTotal(snap.emergencyReserveTotal);
    setRetirementInvestedTotal(snap.retirementInvestedTotal);
    setGoalInvestedTotal(snap.goalInvestedTotal);
    setTotalDebtBalance(snap.totalDebtBalance);
    setGrossIncome(snap.grossIncome);
    setTaxesAndProvisions(snap.taxesAndProvisions);
    setNetIncome(snap.netIncome);
    setEssentialExpenses(snap.essentialExpenses);
    setTotalExpenses(snap.totalExpenses);
    setPassiveIncome(snap.passiveIncome);
    setNotes(snap.notes ?? '');
    setError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = monthlySnapshotInputSchema.safeParse({
      month,
      operationalBalance,
      emergencyReserveTotal,
      retirementInvestedTotal,
      goalInvestedTotal,
      totalDebtBalance,
      grossIncome,
      taxesAndProvisions,
      netIncome,
      essentialExpenses,
      totalExpenses,
      passiveIncome,
      notes: notes || undefined,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Dados inválidos.');
      return;
    }

    const investedTotal = roundMoney(
      parsed.data.emergencyReserveTotal +
        parsed.data.retirementInvestedTotal +
        parsed.data.goalInvestedTotal,
    );
    const netWorth = roundMoney(
      parsed.data.operationalBalance + investedTotal - parsed.data.totalDebtBalance,
    );
    const now = new Date().toISOString();

    await saveMonthlySnapshot({
      id: `snap-${parsed.data.month}`,
      ...parsed.data,
      investedTotal,
      netWorth,
      sustainablePassiveIncome: parsed.data.passiveIncome,
      isManualOverride: true,
      createdAt: now,
      updatedAt: now,
    });
  };

  const previewInvested = roundMoney(
    emergencyReserveTotal + retirementInvestedTotal + goalInvestedTotal,
  );
  const previewNetWorth = roundMoney(operationalBalance + previewInvested - totalDebtBalance);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Histórico Patrimonial Mensal"
      subtitle="Acompanhe a evolução plurianual do patrimônio líquido, dívidas, investimentos (por finalidade) e renda passiva."
      size="xl"
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-app-border bg-app-surface-2 p-3">
          <div className="text-[12px] text-app-text-muted">
            O mês atual é recalculado automaticamente a partir dos lançamentos reais. Fechamentos manuais ficam protegidos contra sobrescrita.
          </div>
          <button
            type="button"
            onClick={() => void syncSnapshotNow(getCurrentMonth())}
            className="inline-flex items-center gap-1.5 rounded-lg border border-app-border bg-app-surface px-3 py-1.5 text-[12px] font-medium hover:bg-app-surface-hover"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Recalcular mês atual
          </button>
        </div>

        {/* Formulário de fechamento manual/histórico */}
        <form onSubmit={handleSave} className="space-y-3 rounded-2xl border border-app-border bg-app-surface-2/50 p-4">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-[13px] font-semibold">Registrar / Editar fechamento mensal</h4>
            <div className="text-[12px] tabular-nums">
              PL estimado: <strong className="text-emerald-500">{formatBRL(previewNetWorth)}</strong>
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-[12px] text-rose-500">
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-app-text-muted mb-1">Mês (AAAA-MM)</label>
              <input
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="w-full rounded-xl border border-app-border bg-app-surface px-3 py-2 text-[13px] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-app-text-muted mb-1">Saldo operacional</label>
              <CurrencyInput value={operationalBalance} onChange={setOperationalBalance} allowNegative />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-app-text-muted mb-1">Reserva emergência</label>
              <CurrencyInput value={emergencyReserveTotal} onChange={setEmergencyReserveTotal} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-app-text-muted mb-1">Aposentadoria</label>
              <CurrencyInput value={retirementInvestedTotal} onChange={setRetirementInvestedTotal} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-app-text-muted mb-1">Outros objetivos</label>
              <CurrencyInput value={goalInvestedTotal} onChange={setGoalInvestedTotal} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-app-text-muted mb-1">Saldo de dívidas</label>
              <CurrencyInput value={totalDebtBalance} onChange={setTotalDebtBalance} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-app-text-muted mb-1">Receita líquida</label>
              <CurrencyInput value={netIncome} onChange={setNetIncome} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-app-text-muted mb-1">Renda passiva</label>
              <CurrencyInput value={passiveIncome} onChange={setPassiveIncome} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-app-text-muted mb-1">Desp. essenciais</label>
              <CurrencyInput value={essentialExpenses} onChange={setEssentialExpenses} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-app-text-muted mb-1">Desp. totais</label>
              <CurrencyInput value={totalExpenses} onChange={setTotalExpenses} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-app-text-muted mb-1">Receita bruta</label>
              <CurrencyInput value={grossIncome} onChange={setGrossIncome} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-app-text-muted mb-1">Impostos/provisões</label>
              <CurrencyInput value={taxesAndProvisions} onChange={setTaxesAndProvisions} />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="rounded-xl bg-emerald-600 px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-emerald-500"
            >
              Salvar fechamento manual
            </button>
          </div>
        </form>

        {/* Tabela histórica */}
        <div className="overflow-x-auto rounded-xl border border-app-border">
          <table className="w-full text-left text-[12px]">
            <thead className="bg-app-surface-2 text-[11px] uppercase tracking-wider text-app-text-subtle border-b border-app-border">
              <tr>
                <th className="px-3 py-2.5">Mês</th>
                <th className="px-3 py-2.5 text-right">Patrimônio Líq.</th>
                <th className="px-3 py-2.5 text-right">Investido (Apos / Res / Obj)</th>
                <th className="px-3 py-2.5 text-right">Dívidas</th>
                <th className="px-3 py-2.5 text-right">Renda Passiva</th>
                <th className="px-3 py-2.5 text-center">Origem</th>
                <th className="px-3 py-2.5 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-app-border">
              {sorted.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-app-text-subtle">
                    Nenhum fechamento registrado ainda.
                  </td>
                </tr>
              ) : (
                sorted.map((s) => (
                  <tr key={s.id} className="hover:bg-app-surface-hover/50">
                    <td className="px-3 py-2.5 font-semibold tabular-nums whitespace-nowrap">
                      {formatMonthLabel(s.month)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatBRL(s.netWorth)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-app-text-muted">
                      <div>{formatBRL(s.investedTotal)}</div>
                      <div className="text-[10.5px] text-app-text-subtle">
                        {formatBRL(s.retirementInvestedTotal, false)} · {formatBRL(s.emergencyReserveTotal, false)} · {formatBRL(s.goalInvestedTotal, false)}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-rose-500">
                      {formatBRL(s.totalDebtBalance)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {formatBRL(s.passiveIncome)}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <Badge variant={s.isManualOverride ? 'amber' : 'sky'}>
                        {s.isManualOverride ? 'Manual' : 'Auto'}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => loadIntoForm(s)}
                        title="Editar"
                        className="rounded-lg p-1.5 text-app-text-muted hover:bg-app-surface-hover hover:text-app-text"
                      >
                        <PencilLine className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteMonthlySnapshot(s.id)}
                        title="Excluir"
                        className="rounded-lg p-1.5 text-app-text-muted hover:bg-rose-500/10 hover:text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}
