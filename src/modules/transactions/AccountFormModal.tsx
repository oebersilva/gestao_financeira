import { useEffect, useMemo, useState } from 'react';
import {
  ACCOUNT_PURPOSE_LABELS,
  ACCOUNT_TYPE_LABELS,
} from '@/domain/defaults';
import { accountInputSchema } from '@/domain/schemas';
import type { Account, AccountPurpose, AccountType } from '@/domain/types';
import { computeAccountBalance, formatBRL, roundMoney } from '@/engine';
import { useAppStore } from '@/stores/useAppStore';
import { createId } from '@/utils/id';
import { Modal } from '@/components/ui/Modal';
import { CurrencyInput } from '@/components/ui/CurrencyInput';

const COLOR_OPTIONS = ['#3B82F6', '#10B981', '#06B6D4', '#8B5CF6', '#F59E0B', '#F43F5E', '#64748B'];

interface AccountFormModalProps {
  open: boolean;
  onClose: () => void;
  editingAccount?: Account | null;
}

export function AccountFormModal({ open, onClose, editingAccount }: AccountFormModalProps) {
  const saveAccount = useAppStore((s) => s.saveAccount);
  const transactions = useAppStore((s) => s.data.transactions);
  const investmentMovements = useAppStore((s) => s.data.investmentMovements);

  const txDelta = useMemo(() => {
    if (!editingAccount) return 0;
    const currentReal = computeAccountBalance(
      editingAccount,
      transactions,
      undefined,
      investmentMovements,
    );
    return roundMoney(currentReal - editingAccount.initialBalance);
  }, [editingAccount, transactions, investmentMovements]);

  const [name, setName] = useState('');
  const [institution, setInstitution] = useState('');
  const [type, setType] = useState<AccountType>('checking');
  const [purpose, setPurpose] = useState<AccountPurpose>('operational');
  const [initialBalance, setInitialBalance] = useState(0);
  const [color, setColor] = useState('#3B82F6');
  const [archived, setArchived] = useState(false);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingAccount) {
      setName(editingAccount.name);
      setInstitution(editingAccount.institution ?? '');
      setType(editingAccount.type);
      setPurpose(editingAccount.purpose);
      setInitialBalance(
        computeAccountBalance(editingAccount, transactions, undefined, investmentMovements),
      );
      setColor(editingAccount.color);
      setArchived(editingAccount.archived);
      setNotes(editingAccount.notes ?? '');
    } else {
      setName('');
      setInstitution('');
      setType('checking');
      setPurpose('operational');
      setInitialBalance(0);
      setColor('#3B82F6');
      setArchived(false);
      setNotes('');
    }
  }, [open, editingAccount]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const resolvedInitialBalance = editingAccount
      ? roundMoney(initialBalance - txDelta)
      : initialBalance;

    const parsed = accountInputSchema.safeParse({
      name,
      institution: institution || undefined,
      type,
      purpose,
      initialBalance: resolvedInitialBalance,
      color,
      archived,
      notes: notes || undefined,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Dados inválidos.');
      return;
    }

    setSaving(true);
    try {
      const now = new Date().toISOString();
      await saveAccount({
        id: editingAccount?.id ?? createId('acc'),
        ...parsed.data,
        createdAt: editingAccount?.createdAt ?? now,
        updatedAt: now,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar conta.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingAccount ? 'Editar Conta' : 'Nova Conta'}
      subtitle="Defina a finalidade patrimonial para separar reserva de emergência, aposentadoria e outros objetivos."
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
            form="account-form"
            disabled={saving}
            className="rounded-xl bg-emerald-600 px-4 py-2 text-[13px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
          >
            {saving ? 'Salvando...' : 'Salvar Conta'}
          </button>
        </>
      }
    >
      <form id="account-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[12px] text-rose-600 dark:text-rose-300">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="sm:col-span-2">
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Nome da conta *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Conta Corrente, Corretora XP, Reserva Selic"
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Instituição
            </label>
            <input
              type="text"
              value={institution}
              onChange={(e) => setInstitution(e.target.value)}
              placeholder="Ex.: Nubank, Itaú, BTG"
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Tipo de conta
            </label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as AccountType)}
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] focus:border-emerald-500 focus:outline-none"
            >
              {Object.entries(ACCOUNT_TYPE_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Finalidade patrimonial *
            </label>
            <select
              value={purpose}
              onChange={(e) => setPurpose(e.target.value as AccountPurpose)}
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] focus:border-emerald-500 focus:outline-none"
            >
              {Object.entries(ACCOUNT_PURPOSE_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              {editingAccount ? 'Qual é o saldo REAL hoje no banco?' : 'Saldo inicial'}
            </label>
            <CurrencyInput value={initialBalance} onChange={setInitialBalance} allowNegative />
            <p className="mt-1 text-[11px] text-app-text-subtle">
              {initialBalance < 0
                ? `Saldo negativo (${formatBRL(initialBalance)}) — toque no botão − / + para alternar.`
                : editingAccount
                  ? 'Ex.: se estiver no vermelho (-1.186,18), toque no botão − e digite o valor. O app recalcula automaticamente sem apagar lançamentos.'
                  : 'Toque no botão + / − se a conta estiver no vermelho (cheque especial).'}
            </p>
          </div>
        </div>

        <div>
          <label className="block text-[12px] font-medium text-app-text-muted mb-1.5">
            Cor de identificação
          </label>
          <div className="flex flex-wrap gap-2">
            {COLOR_OPTIONS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                className={`h-7 w-7 rounded-full transition-transform ${
                  color === c ? 'ring-2 ring-offset-2 ring-emerald-500 scale-110 ring-offset-app-surface' : ''
                }`}
                style={{ backgroundColor: c }}
                aria-label={`Cor ${c}`}
              />
            ))}
          </div>
        </div>

        <div>
          <label className="block text-[12px] font-medium text-app-text-muted mb-1">
            Observações
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Notas opcionais sobre liquidez ou objetivo..."
            className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px] focus:border-emerald-500 focus:outline-none"
          />
        </div>

        {editingAccount && (
          <label className="flex items-center gap-2 text-[12.5px] text-app-text-muted cursor-pointer">
            <input
              type="checkbox"
              checked={archived}
              onChange={(e) => setArchived(e.target.checked)}
              className="rounded border-app-border accent-emerald-600"
            />
            Arquivar conta (oculta dos saldos ativos sem apagar histórico)
          </label>
        )}
      </form>
    </Modal>
  );
}
