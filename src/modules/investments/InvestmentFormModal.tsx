import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import {
  ASSET_CLASS_LABELS,
  LIQUIDITY_LABELS,
  WEALTH_PURPOSE_LABELS,
} from '@/domain/defaults';
import { investmentInputSchema } from '@/domain/schemas';
import type {
  AssetClass,
  Investment,
  LiquidityType,
  WealthPurpose,
} from '@/domain/types';
import { useAppStore } from '@/stores/useAppStore';
import { createId } from '@/utils/id';
import { Modal } from '@/components/ui/Modal';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { HelpTip } from '@/components/ui/HelpTip';

interface InvestmentFormModalProps {
  open: boolean;
  onClose: () => void;
  editingInvestment?: Investment | null;
}

export function InvestmentFormModal({
  open,
  onClose,
  editingInvestment,
}: InvestmentFormModalProps) {
  const rawAccounts = useAppStore((s) => s.data.accounts);
  const accounts = useMemo(() => rawAccounts.filter((a) => !a.archived), [rawAccounts]);
  const saveInvestment = useAppStore((s) => s.saveInvestment);

  const [name, setName] = useState('');
  const [assetClass, setAssetClass] = useState<AssetClass>('tesouro_direto');
  const [purpose, setPurpose] = useState<WealthPurpose>('retirement');
  const [totalContributed, setTotalContributed] = useState(0);
  const [currentMarketValue, setCurrentMarketValue] = useState(0);
  const [ticker, setTicker] = useState('');
  const [institution, setInstitution] = useState('');
  const [accountId, setAccountId] = useState('');
  const [liquidity, setLiquidity] = useState<LiquidityType>('daily');
  const [indexer, setIndexer] = useState('');
  const [maturityDate, setMaturityDate] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [debitInitial, setDebitInitial] = useState(false);
  const [notes, setNotes] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingInvestment) {
      setName(editingInvestment.name);
      setAssetClass(editingInvestment.assetClass);
      setPurpose(editingInvestment.purpose);
      setTotalContributed(editingInvestment.totalContributed);
      setCurrentMarketValue(editingInvestment.currentMarketValue);
      setTicker(editingInvestment.ticker ?? '');
      setInstitution(editingInvestment.institution ?? '');
      setAccountId(editingInvestment.accountId ?? '');
      setLiquidity(editingInvestment.liquidity);
      setIndexer(editingInvestment.indexer ?? '');
      setMaturityDate(editingInvestment.maturityDate ?? '');
      setQuantity(editingInvestment.quantity);
      setDebitInitial(false);
      setNotes(editingInvestment.notes ?? '');
      setShowAdvanced(
        Boolean(
          editingInvestment.ticker ||
            editingInvestment.institution ||
            editingInvestment.indexer ||
            editingInvestment.maturityDate ||
            editingInvestment.notes,
        ),
      );
    } else {
      setName('');
      setAssetClass('tesouro_direto');
      setPurpose('retirement');
      setTotalContributed(0);
      setCurrentMarketValue(0);
      setTicker('');
      setInstitution('');
      setAccountId('');
      setLiquidity('daily');
      setIndexer('');
      setMaturityDate('');
      setQuantity(1);
      setDebitInitial(false);
      setNotes('');
      setShowAdvanced(false);
    }
  }, [open, editingInvestment]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const effectiveMarket = currentMarketValue > 0 ? currentMarketValue : totalContributed;
    const avgCost = quantity > 0 ? totalContributed / quantity : 0;

    const parsed = investmentInputSchema.safeParse({
      name,
      ticker: ticker || undefined,
      assetClass,
      purpose,
      institution: institution || undefined,
      accountId: accountId || undefined,
      liquidity,
      indexer: indexer || undefined,
      maturityDate: maturityDate || undefined,
      quantity: Number(quantity) >= 0 ? Number(quantity) : 1,
      averageCost: avgCost,
      currentMarketValue: effectiveMarket,
      totalContributed,
      totalRedeemed: editingInvestment?.totalRedeemed ?? 0,
      totalDividendsReceived: editingInvestment?.totalDividendsReceived ?? 0,
      priceUpdatedAt: new Date().toISOString(),
      notes: notes || undefined,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Verifique os campos informados.');
      return;
    }

    setSaving(true);
    try {
      const now = new Date().toISOString();
      await saveInvestment(
        {
          id: editingInvestment?.id ?? createId('inv'),
          ...parsed.data,
          createdAt: editingInvestment?.createdAt ?? now,
          updatedAt: now,
        },
        { debitInitialFromAccount: !editingInvestment && debitInitial },
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar investimento.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingInvestment ? 'Editar investimento' : 'Registrar dinheiro já aplicado'}
      subtitle="Use esta tela para acompanhar o que você já investiu (Poupança, CDB, Tesouro, Ações...). Para projetar juros e valor futuro, use a aba Simular & Planejar."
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
            form="investment-form"
            disabled={saving}
            className="rounded-xl bg-emerald-600 px-5 py-2 text-[13px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
          >
            {saving ? 'Salvando...' : 'Salvar ativo'}
          </button>
        </>
      }
    >
      <form id="investment-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[12px] text-rose-500">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="sm:col-span-2">
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Nome do investimento *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Tesouro Selic 2029, CDB 100% CDI, HGLG11"
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px]"
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Tipo de ativo *
            </label>
            <select
              value={assetClass}
              onChange={(e) => setAssetClass(e.target.value as AssetClass)}
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px]"
            >
              {Object.entries(ASSET_CLASS_LABELS).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Qual o objetivo deste dinheiro? *
              <HelpTip text="Mantemos sua Reserva de Emergência separada da Aposentadoria e de Outros Objetivos para nunca misturar sua segurança com investimentos de longo prazo." />
            </label>
            <select
              value={purpose}
              onChange={(e) => setPurpose(e.target.value as WealthPurpose)}
              className="w-full rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[13px]"
            >
              {Object.entries(WEALTH_PURPOSE_LABELS).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Valor aplicado (custo) *
            </label>
            <CurrencyInput
              value={totalContributed}
              onChange={(v) => {
                setTotalContributed(v);
                if (!editingInvestment && currentMarketValue === 0) setCurrentMarketValue(v);
              }}
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-app-text-muted mb-1">
              Valor atual hoje *
            </label>
            <CurrencyInput value={currentMarketValue} onChange={setCurrentMarketValue} />
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-app-text-muted hover:text-app-text"
        >
          {showAdvanced ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          {showAdvanced ? 'Ocultar detalhes' : 'Mais detalhes (ticker, liquidez, vencimento, corretora)'}
        </button>

        {showAdvanced && (
          <div className="space-y-3 rounded-xl border border-app-border bg-app-surface-2/60 p-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                  Código / Ticker
                </label>
                <input
                  type="text"
                  value={ticker}
                  onChange={(e) => setTicker(e.target.value.toUpperCase())}
                  placeholder="Ex.: IVVB11, ITUB4"
                  className="w-full rounded-xl border border-app-border bg-app-surface px-3 py-2 text-[12.5px] font-mono"
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                  Corretora / Banco
                </label>
                <input
                  type="text"
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                  placeholder="Ex.: BTG, XP, NuInvest"
                  className="w-full rounded-xl border border-app-border bg-app-surface px-3 py-2 text-[12.5px]"
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                  Liquidez
                </label>
                <select
                  value={liquidity}
                  onChange={(e) => setLiquidity(e.target.value as LiquidityType)}
                  className="w-full rounded-xl border border-app-border bg-app-surface px-3 py-2 text-[12.5px]"
                >
                  {Object.entries(LIQUIDITY_LABELS).map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                  Taxa / Indexador
                </label>
                <input
                  type="text"
                  value={indexer}
                  onChange={(e) => setIndexer(e.target.value)}
                  placeholder="Ex.: 105% CDI, IPCA+ 6,2%"
                  className="w-full rounded-xl border border-app-border bg-app-surface px-3 py-2 text-[12.5px]"
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                  Data de vencimento (opc.)
                </label>
                <input
                  type="date"
                  value={maturityDate}
                  onChange={(e) => setMaturityDate(e.target.value)}
                  className="w-full rounded-xl border border-app-border bg-app-surface px-3 py-2 text-[12.5px] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                  Quantidade de cotas/ações
                </label>
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                  className="w-full rounded-xl border border-app-border bg-app-surface px-3 py-2 text-[12.5px] tabular-nums"
                />
              </div>
              {accounts.length > 0 && (
                <div className="sm:col-span-2 space-y-2">
                  <label className="block text-[11.5px] font-medium text-app-text-muted">
                    Conta vinculada (opcional)
                  </label>
                  <select
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    className="w-full rounded-xl border border-app-border bg-app-surface px-3 py-2 text-[12.5px]"
                  >
                    <option value="">Sem vínculo com conta</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                  {!editingInvestment && accountId && (
                    <label className="inline-flex items-center gap-2 text-[12px] text-app-text-muted cursor-pointer">
                      <input
                        type="checkbox"
                        checked={debitInitial}
                        onChange={(e) => setDebitInitial(e.target.checked)}
                        className="accent-emerald-600"
                      />
                      Debitar o valor aplicado do saldo desta conta agora (sem lançar como despesa)
                    </label>
                  )}
                </div>
              )}
            </div>
            <div>
              <label className="block text-[11.5px] font-medium text-app-text-muted mb-1">
                Observações
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-xl border border-app-border bg-app-surface px-3 py-2 text-[12.5px]"
              />
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
}
