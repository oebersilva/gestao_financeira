import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus,
  Search,
  CheckCircle2,
  PencilLine,
  Trash2,
  ArrowLeftRight,
  Wallet,
  CalendarClock,
  Repeat,
  Play,
  Archive,
  CreditCard as CardIcon,
  TrendingUp,
  Upload,
} from 'lucide-react';
import {
  ACCOUNT_PURPOSE_LABELS,
  ACCOUNT_TYPE_LABELS,
  RECURRENCE_FREQUENCY_LABELS,
  TRANSACTION_STATUS_LABELS,
  TRANSACTION_TYPE_LABELS,
} from '@/domain/defaults';
import type {
  Account,
  AccountPurpose,
  Recurrence,
  TransactionStatus,
  TransactionType,
} from '@/domain/types';
import {
  computeAccountBalance,
  computeAccountProjectedBalance,
  computePeriodIncomeExpense,
  formatBRL,
  getCurrentIsoDate,
  getCurrentMonth,
} from '@/engine';
import { useAppStore } from '@/stores/useAppStore';
import { cn } from '@/utils/id';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { AccountFormModal } from './AccountFormModal';
import { RecurrenceFormModal } from './RecurrenceFormModal';
import { CreditCardsTab } from './CreditCardsTab';
import { CashFlowTab } from './CashFlowTab';
import { ImportStatementTab } from './ImportStatementTab';

type TabId = 'ledger' | 'payables' | 'accounts' | 'cards' | 'cashflow' | 'recurrences' | 'import';

const PURPOSE_BADGE_VARIANT: Record<AccountPurpose, 'sky' | 'cyan' | 'emerald' | 'violet'> = {
  operational: 'sky',
  emergency_reserve: 'cyan',
  retirement: 'emerald',
  goal: 'violet',
};

const STATUS_BADGE_VARIANT: Record<TransactionStatus, 'emerald' | 'amber' | 'sky' | 'neutral'> = {
  paid: 'emerald',
  pending: 'amber',
  scheduled: 'sky',
  cancelled: 'neutral',
};

function formatDateBR(iso: string): string {
  const [y, m, d] = iso.split('-');
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

export function TransactionsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as TabId | null) ?? 'ledger';
  const [activeTab, setActiveTab] = useState<TabId>(
    ['ledger', 'payables', 'accounts', 'cards', 'cashflow', 'recurrences', 'import'].includes(initialTab)
      ? initialTab
      : 'ledger',
  );

  // Filters
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<'all' | TransactionType>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | TransactionStatus>('all');
  const [filterAccount, setFilterAccount] = useState<string>('all');
  const [filterMonth, setFilterMonth] = useState<string>(''); // '' = todos os meses

  // Modals
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [recModalOpen, setRecModalOpen] = useState(false);
  const [editingRec, setEditingRec] = useState<Recurrence | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{
    kind: 'tx' | 'account' | 'rec';
    id: string;
    label: string;
  } | null>(null);

  const data = useAppStore((s) => s.data);
  const openQuickTxModal = useAppStore((s) => s.openQuickTxModal);
  const markTransactionPaid = useAppStore((s) => s.markTransactionPaid);
  const deleteTransaction = useAppStore((s) => s.deleteTransaction);
  const deleteAccount = useAppStore((s) => s.deleteAccount);
  const saveRecurrence = useAppStore((s) => s.saveRecurrence);
  const deleteRecurrence = useAppStore((s) => s.deleteRecurrence);
  const generateMonthRecurrences = useAppStore((s) => s.generateMonthRecurrences);
  const pushToast = useAppStore((s) => s.pushToast);

  const accountMap = useMemo(
    () => new Map(data.accounts.map((a) => [a.id, a])),
    [data.accounts],
  );
  const categoryMap = useMemo(
    () => new Map(data.categories.map((c) => [c.id, c])),
    [data.categories],
  );

  const switchTab = (tab: TabId) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  const filteredTx = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.transactions.filter((tx) => {
      if (filterType !== 'all' && tx.type !== filterType) return false;
      if (filterStatus !== 'all' && tx.status !== filterStatus) return false;
      if (filterAccount !== 'all' && tx.accountId !== filterAccount && tx.destinationAccountId !== filterAccount) {
        return false;
      }
      if (filterMonth && !tx.date.startsWith(filterMonth)) return false;
      if (q) {
        const catName = tx.categoryId ? categoryMap.get(tx.categoryId)?.name.toLowerCase() ?? '' : '';
        const accName = accountMap.get(tx.accountId)?.name.toLowerCase() ?? '';
        const match =
          tx.description.toLowerCase().includes(q) ||
          catName.includes(q) ||
          accName.includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [data.transactions, filterType, filterStatus, filterAccount, filterMonth, search, categoryMap, accountMap]);

  const ledgerSummary = useMemo(() => {
    const dates = filteredTx.map((t) => t.date).sort();
    const range = {
      startDate: dates[0] ?? '2000-01-01',
      endDate: dates[dates.length - 1] ?? '2099-12-31',
    };
    return computePeriodIncomeExpense(filteredTx, data.categories, range);
  }, [filteredTx, data.categories]);

  const today = getCurrentIsoDate();
  const payables = useMemo(
    () =>
      data.transactions
        .filter((t) => t.type === 'expense' && (t.status === 'pending' || t.status === 'scheduled'))
        .sort((a, b) => (a.dueDate ?? a.date).localeCompare(b.dueDate ?? b.date)),
    [data.transactions],
  );
  const receivables = useMemo(
    () =>
      data.transactions
        .filter((t) => t.type === 'income' && (t.status === 'pending' || t.status === 'scheduled'))
        .sort((a, b) => (a.dueDate ?? a.date).localeCompare(b.dueDate ?? b.date)),
    [data.transactions],
  );

  const groupedAccounts = useMemo(() => {
    const purposes: AccountPurpose[] = ['operational', 'emergency_reserve', 'retirement', 'goal'];
    return purposes.map((purpose) => ({
      purpose,
      label: ACCOUNT_PURPOSE_LABELS[purpose],
      items: data.accounts
        .filter((a) => a.purpose === purpose)
        .map((a) => ({
          account: a,
          balance: computeAccountBalance(a, data.transactions),
          projected: computeAccountProjectedBalance(a, data.transactions),
        })),
    }));
  }, [data.accounts, data.transactions]);

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    try {
      if (confirmDelete.kind === 'tx') await deleteTransaction(confirmDelete.id);
      if (confirmDelete.kind === 'account') await deleteAccount(confirmDelete.id);
      if (confirmDelete.kind === 'rec') await deleteRecurrence(confirmDelete.id);
      setConfirmDelete(null);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Erro ao excluir registro.');
      setConfirmDelete(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-nowrap overflow-x-auto no-scrollbar max-w-full rounded-xl border border-app-border bg-app-surface p-1 gap-0.5">
          {[
            { id: 'ledger' as TabId, label: 'Extrato', icon: ArrowLeftRight },
            { id: 'payables' as TabId, label: `A Pagar (${payables.length + receivables.length})`, icon: CalendarClock },
            { id: 'accounts' as TabId, label: `Contas (${data.accounts.filter((a) => !a.archived).length})`, icon: Wallet },
            { id: 'cards' as TabId, label: `Cartões (${data.creditCards.length})`, icon: CardIcon },
            { id: 'cashflow' as TabId, label: 'Fluxo Projetado', icon: TrendingUp },
            { id: 'recurrences' as TabId, label: 'Recorrências', icon: Repeat },
            { id: 'import' as TabId, label: 'Importar', icon: Upload },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => switchTab(tab.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors',
                  active
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'text-app-text-muted hover:bg-app-surface-hover hover:text-app-text',
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeTab === 'accounts' && (
            <>
              <button
                type="button"
                onClick={() => openQuickTxModal({ defaultType: 'transfer' })}
                className="inline-flex items-center gap-1.5 rounded-xl border border-app-border bg-app-surface px-3 py-2 text-[12px] font-medium hover:bg-app-surface-hover"
              >
                <ArrowLeftRight className="h-3.5 w-3.5 text-sky-500" />
                Transferir
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingAccount(null);
                  setAccountModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-[12px] font-semibold text-white hover:bg-emerald-500"
              >
                <Plus className="h-4 w-4" />
                Nova Conta
              </button>
            </>
          )}
          {activeTab === 'recurrences' && (
            <>
              <button
                type="button"
                onClick={() => void generateMonthRecurrences(getCurrentMonth())}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[12px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
              >
                <Play className="h-3.5 w-3.5" />
                Gerar mês atual
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingRec(null);
                  setRecModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-[12px] font-semibold text-white hover:bg-emerald-500"
              >
                <Plus className="h-4 w-4" />
                Nova Recorrência
              </button>
            </>
          )}
          {activeTab === 'ledger' && (
            <button
              type="button"
              onClick={() => openQuickTxModal({ defaultType: 'expense' })}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-[12px] font-semibold text-white hover:bg-emerald-500"
            >
              <Plus className="h-4 w-4" />
              Novo Lançamento
            </button>
          )}
          {activeTab === 'payables' && (
            <>
              <button
                type="button"
                onClick={() =>
                  openQuickTxModal({ defaultType: 'income', defaultStatus: 'pending' })
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-[12px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
              >
                <Plus className="h-3.5 w-3.5" />
                A Receber
              </button>
              <button
                type="button"
                onClick={() =>
                  openQuickTxModal({ defaultType: 'expense', defaultStatus: 'pending' })
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-[12px] font-semibold text-white hover:bg-rose-500"
              >
                <Plus className="h-4 w-4" />
                Nova Conta a Pagar
              </button>
            </>
          )}
        </div>
      </div>

      {/* TAB 1: EXTRATO */}
      {activeTab === 'ledger' && (
        <div className="space-y-4">
          {/* Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <Card className="p-3.5">
              <div className="text-[11px] text-app-text-subtle">Renda Bruta</div>
              <div className="mt-1 text-[15px] font-bold tabular-nums text-app-text">
                {formatBRL(ledgerSummary.grossIncome)}
              </div>
            </Card>
            <Card className="p-3.5">
              <div className="text-[11px] text-app-text-subtle">Impostos & Provisões</div>
              <div className="mt-1 text-[15px] font-bold tabular-nums text-amber-600 dark:text-amber-400">
                {formatBRL(ledgerSummary.totalTaxesAndProvisions)}
              </div>
            </Card>
            <Card className="p-3.5">
              <div className="text-[11px] text-app-text-subtle">Renda Líquida</div>
              <div className="mt-1 text-[15px] font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                {formatBRL(ledgerSummary.netIncome)}
              </div>
            </Card>
            <Card className="p-3.5">
              <div className="text-[11px] text-app-text-subtle">Despesas</div>
              <div className="mt-1 text-[15px] font-bold tabular-nums text-rose-600 dark:text-rose-400">
                {formatBRL(ledgerSummary.totalExpenses)}
              </div>
            </Card>
            <Card className="p-3.5 col-span-2 lg:col-span-1">
              <div className="text-[11px] text-app-text-subtle">Resultado (Cap. Invest.)</div>
              <div
                className={cn(
                  'mt-1 text-[15px] font-bold tabular-nums',
                  ledgerSummary.investmentCapacity >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400',
                )}
              >
                {formatBRL(ledgerSummary.investmentCapacity)}
              </div>
            </Card>
          </div>

          {/* Filter Bar */}
          <Card className="p-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <div className="relative lg:col-span-2">
                <Search className="h-4 w-4 text-app-text-subtle absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar por descrição, conta ou categoria..."
                  className="w-full rounded-xl border border-app-border bg-app-surface-2 pl-9 pr-3 py-2 text-[12.5px] focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value as 'all' | TransactionType)}
                className="rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[12.5px]"
              >
                <option value="all">Todos os tipos</option>
                {Object.entries(TRANSACTION_TYPE_LABELS).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value as 'all' | TransactionStatus)}
                className="rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 text-[12.5px]"
              >
                <option value="all">Todos os status</option>
                {Object.entries(TRANSACTION_STATUS_LABELS).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <select
                  value={filterAccount}
                  onChange={(e) => setFilterAccount(e.target.value)}
                  className="flex-1 min-w-0 rounded-xl border border-app-border bg-app-surface-2 px-2.5 py-2 text-[12.5px]"
                >
                  <option value="all">Todas contas</option>
                  {data.accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                <input
                  type="month"
                  value={filterMonth}
                  onChange={(e) => setFilterMonth(e.target.value)}
                  title="Filtrar por mês"
                  className="w-[130px] rounded-xl border border-app-border bg-app-surface-2 px-2 py-2 text-[12px] tabular-nums"
                />
              </div>
            </div>
          </Card>

          {/* Table / Mobile Cards */}
          {filteredTx.length === 0 ? (
            <EmptyState
              icon={ArrowLeftRight}
              title="Nenhuma movimentação encontrada"
              description="Ajuste os filtros ou registre um novo lançamento para começar a construir seu histórico."
              action={
                <button
                  type="button"
                  onClick={() => openQuickTxModal({ defaultType: 'expense' })}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-emerald-500"
                >
                  Novo Lançamento
                </button>
              }
            />
          ) : (
            <Card className="overflow-hidden">
              {/* Mobile card list */}
              <div className="md:hidden divide-y divide-app-border">
                {filteredTx.map((tx) => {
                  const acc = accountMap.get(tx.accountId);
                  const dest = tx.destinationAccountId
                    ? accountMap.get(tx.destinationAccountId)
                    : undefined;
                  const cat = tx.categoryId ? categoryMap.get(tx.categoryId) : undefined;
                  const isIncome = tx.type === 'income';
                  const isExpense = tx.type === 'expense';
                  return (
                    <div key={tx.id} className="p-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-semibold text-[13.5px] text-app-text truncate">
                            {tx.description}
                          </div>
                          <div className="text-[11px] text-app-text-subtle tabular-nums">
                            {formatDateBR(tx.date)} · {acc?.name ?? 'Conta'}
                            {tx.type === 'transfer' && dest ? ` → ${dest.name}` : ''}
                          </div>
                        </div>
                        <div
                          className={cn(
                            'font-bold text-[13.5px] tabular-nums shrink-0',
                            isIncome && 'text-emerald-500',
                            isExpense && 'text-rose-500',
                          )}
                        >
                          {isIncome ? '+ ' : isExpense ? '− ' : ''}
                          {formatBRL(tx.amount)}
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {cat ? (
                            <Badge variant="neutral">{cat.name}</Badge>
                          ) : (
                            <Badge variant={tx.type === 'transfer' ? 'sky' : 'violet'}>
                              {TRANSACTION_TYPE_LABELS[tx.type]}
                            </Badge>
                          )}
                          <Badge variant={STATUS_BADGE_VARIANT[tx.status]} dot>
                            {TRANSACTION_STATUS_LABELS[tx.status]}
                          </Badge>
                        </div>
                        <div className="flex items-center gap-1">
                          {(tx.status === 'pending' || tx.status === 'scheduled') && (
                            <button
                              type="button"
                              onClick={() => void markTransactionPaid(tx)}
                              className="rounded-lg p-1.5 text-emerald-500 hover:bg-emerald-500/12"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openQuickTxModal({ editingTx: tx })}
                            className="rounded-lg p-1.5 text-app-text-muted hover:bg-app-surface-hover"
                          >
                            <PencilLine className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({ kind: 'tx', id: tx.id, label: tx.description })
                            }
                            className="rounded-lg p-1.5 text-app-text-muted hover:bg-rose-500/12 hover:text-rose-500"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-[12.5px]">
                  <thead className="bg-app-surface-2 text-[11px] uppercase tracking-wider text-app-text-subtle border-b border-app-border">
                    <tr>
                      <th className="px-4 py-3">Data</th>
                      <th className="px-4 py-3">Descrição & Conta</th>
                      <th className="px-4 py-3">Categoria / Tipo</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Valor</th>
                      <th className="px-4 py-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-app-border">
                    {filteredTx.map((tx) => {
                      const acc = accountMap.get(tx.accountId);
                      const dest = tx.destinationAccountId
                        ? accountMap.get(tx.destinationAccountId)
                        : undefined;
                      const cat = tx.categoryId ? categoryMap.get(tx.categoryId) : undefined;
                      const isIncome = tx.type === 'income';
                      const isExpense = tx.type === 'expense';
                      return (
                        <tr key={tx.id} className="hover:bg-app-surface-hover/50 transition-colors">
                          <td className="px-4 py-3 tabular-nums whitespace-nowrap text-app-text-muted">
                            {formatDateBR(tx.date)}
                          </td>
                          <td className="px-4 py-3 min-w-[200px]">
                            <div className="font-semibold text-app-text">{tx.description}</div>
                            <div className="text-[11px] text-app-text-subtle">
                              {acc?.name ?? 'Conta removida'}
                              {tx.type === 'transfer' && dest ? ` → ${dest.name}` : ''}
                            </div>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            {cat ? (
                              <span className="inline-flex items-center gap-1.5 text-[12px]">
                                <span
                                  className="h-2 w-2 rounded-full"
                                  style={{ backgroundColor: cat.color }}
                                />
                                {cat.name}
                              </span>
                            ) : (
                              <Badge variant={tx.type === 'transfer' ? 'sky' : 'violet'}>
                                {TRANSACTION_TYPE_LABELS[tx.type]}
                              </Badge>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <Badge variant={STATUS_BADGE_VARIANT[tx.status]} dot>
                              {TRANSACTION_STATUS_LABELS[tx.status]}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
                            <div
                              className={cn(
                                'font-semibold',
                                isIncome && 'text-emerald-600 dark:text-emerald-400',
                                isExpense && 'text-rose-600 dark:text-rose-400',
                                !isIncome && !isExpense && 'text-app-text',
                              )}
                            >
                              {isIncome ? '+ ' : isExpense ? '− ' : ''}
                              {formatBRL(tx.amount)}
                            </div>
                            {isIncome && tx.grossAmount && tx.grossAmount > tx.amount && (
                              <div className="text-[10.5px] text-app-text-subtle">
                                Bruto: {formatBRL(tx.grossAmount)}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              {(tx.status === 'pending' || tx.status === 'scheduled') && (
                                <button
                                  type="button"
                                  onClick={() => void markTransactionPaid(tx)}
                                  title="Marcar como pago"
                                  className="rounded-lg p-1.5 text-emerald-500 hover:bg-emerald-500/12"
                                >
                                  <CheckCircle2 className="h-4 w-4" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openQuickTxModal({ editingTx: tx })}
                                title="Editar"
                                className="rounded-lg p-1.5 text-app-text-muted hover:bg-app-surface-hover hover:text-app-text"
                              >
                                <PencilLine className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmDelete({
                                    kind: 'tx',
                                    id: tx.id,
                                    label: tx.description,
                                  })
                                }
                                title="Excluir"
                                className="rounded-lg p-1.5 text-app-text-muted hover:bg-rose-500/12 hover:text-rose-500"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* TAB 2: CONTAS A PAGAR E RECEBER */}
      {activeTab === 'payables' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[14px] font-semibold text-rose-500">Contas a Pagar</h3>
              <Badge variant="rose">
                {formatBRL(payables.reduce((acc, p) => acc + p.amount, 0))}
              </Badge>
            </div>
            {payables.length === 0 ? (
              <p className="text-[12.5px] text-app-text-subtle py-6 text-center">
                Nenhuma conta a pagar pendente ou agendada.
              </p>
            ) : (
              <div className="space-y-2">
                {payables.map((tx) => {
                  const due = tx.dueDate ?? tx.date;
                  const overdue = due < today;
                  return (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-app-border bg-app-surface-2 p-3"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[13px] truncate">{tx.description}</div>
                        <div className="text-[11px] text-app-text-subtle tabular-nums">
                          Venc.: {formatDateBR(due)}{' '}
                          {overdue && (
                            <span className="ml-1 font-semibold text-rose-500">(Atrasada)</span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-semibold text-[13px] tabular-nums text-rose-500 mr-1">
                          {formatBRL(tx.amount)}
                        </span>
                        <button
                          type="button"
                          onClick={() => void markTransactionPaid(tx)}
                          className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500"
                        >
                          Liquidar
                        </button>
                        <button
                          type="button"
                          onClick={() => openQuickTxModal({ editingTx: tx })}
                          title="Editar"
                          className="rounded-lg p-1.5 text-app-text-muted hover:bg-app-surface-hover hover:text-app-text"
                        >
                          <PencilLine className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDelete({ kind: 'tx', id: tx.id, label: tx.description })
                          }
                          title="Excluir"
                          className="rounded-lg p-1.5 text-app-text-muted hover:bg-rose-500/12 hover:text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[14px] font-semibold text-emerald-500">Contas a Receber</h3>
              <Badge variant="emerald">
                {formatBRL(receivables.reduce((acc, r) => acc + r.amount, 0))}
              </Badge>
            </div>
            {receivables.length === 0 ? (
              <p className="text-[12.5px] text-app-text-subtle py-6 text-center">
                Nenhuma conta a receber pendente ou agendada.
              </p>
            ) : (
              <div className="space-y-2">
                {receivables.map((tx) => {
                  const due = tx.dueDate ?? tx.date;
                  return (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-app-border bg-app-surface-2 p-3"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[13px] truncate">{tx.description}</div>
                        <div className="text-[11px] text-app-text-subtle tabular-nums">
                          Previsto: {formatDateBR(due)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-semibold text-[13px] tabular-nums text-emerald-500 mr-1">
                          {formatBRL(tx.amount)}
                        </span>
                        <button
                          type="button"
                          onClick={() => void markTransactionPaid(tx)}
                          className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500"
                        >
                          Receber
                        </button>
                        <button
                          type="button"
                          onClick={() => openQuickTxModal({ editingTx: tx })}
                          title="Editar"
                          className="rounded-lg p-1.5 text-app-text-muted hover:bg-app-surface-hover hover:text-app-text"
                        >
                          <PencilLine className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDelete({ kind: 'tx', id: tx.id, label: tx.description })
                          }
                          title="Excluir"
                          className="rounded-lg p-1.5 text-app-text-muted hover:bg-rose-500/12 hover:text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 3: CONTAS & TRANSFERÊNCIAS */}
      {activeTab === 'accounts' && (
        <div className="space-y-5">
          {data.accounts.length === 0 ? (
            <EmptyState
              icon={Wallet}
              title="Nenhuma conta cadastrada"
              description="Crie contas separando seu caixa operacional da reserva de emergência, aposentadoria e outros objetivos."
              action={
                <button
                  type="button"
                  onClick={() => {
                    setEditingAccount(null);
                    setAccountModalOpen(true);
                  }}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-emerald-500"
                >
                  Criar primeira conta
                </button>
              }
            />
          ) : (
            groupedAccounts.map(
              (group) =>
                group.items.length > 0 && (
                  <div key={group.purpose} className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <Badge variant={PURPOSE_BADGE_VARIANT[group.purpose]} dot>
                        {group.label}
                      </Badge>
                      <span className="text-[12.5px] font-semibold tabular-nums text-app-text">
                        Total:{' '}
                        {formatBRL(
                          group.items.reduce(
                            (acc, item) => (item.account.archived ? acc : acc + item.balance),
                            0,
                          ),
                        )}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {group.items.map(({ account, balance, projected }) => (
                        <Card
                          key={account.id}
                          className={cn('p-4 space-y-3', account.archived && 'opacity-60')}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className="h-9 w-9 shrink-0 rounded-xl flex items-center justify-center text-white text-[12px] font-bold"
                                style={{ backgroundColor: account.color }}
                              >
                                {account.name.slice(0, 2).toUpperCase()}
                              </span>
                              <div className="min-w-0">
                                <div className="text-[13.5px] font-semibold truncate flex items-center gap-1.5">
                                  {account.name}
                                  {account.archived && <Archive className="h-3.5 w-3.5 text-app-text-subtle" />}
                                </div>
                                <div className="text-[11px] text-app-text-subtle truncate">
                                  {account.institution ? `${account.institution} · ` : ''}
                                  {ACCOUNT_TYPE_LABELS[account.type]}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingAccount(account);
                                  setAccountModalOpen(true);
                                }}
                                title="Editar conta"
                                className="rounded-lg p-1.5 text-app-text-muted hover:bg-app-surface-hover hover:text-app-text"
                              >
                                <PencilLine className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmDelete({
                                    kind: 'account',
                                    id: account.id,
                                    label: account.name,
                                  })
                                }
                                title="Excluir conta"
                                className="rounded-lg p-1.5 text-app-text-muted hover:bg-rose-500/12 hover:text-rose-500"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                          <div className="border-t border-app-border pt-2.5 space-y-2.5">
                            <div className="flex items-end justify-between">
                              <div>
                                <div className="text-[10.5px] text-app-text-subtle">Saldo realizado</div>
                                <div
                                  className={cn(
                                    'text-[18px] font-bold tabular-nums',
                                    balance >= 0 ? 'text-app-text' : 'text-rose-500',
                                  )}
                                >
                                  {formatBRL(balance)}
                                </div>
                              </div>
                              <div className="text-right">
                                <div className="text-[10.5px] text-app-text-subtle">Projetado</div>
                                <div className="text-[12.5px] font-medium tabular-nums text-app-text-muted">
                                  {formatBRL(projected)}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingAccount(account);
                                setAccountModalOpen(true);
                              }}
                              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-app-border bg-app-surface-2 hover:bg-app-surface-hover py-1.5 text-[11.5px] font-semibold text-app-text transition-colors"
                            >
                              <PencilLine className="h-3.5 w-3.5 text-emerald-500" />
                              Ajustar saldo atual
                            </button>
                          </div>
                        </Card>
                      ))}
                    </div>
                  </div>
                ),
            )
          )}
        </div>
      )}

      {/* TAB 4: RECORRÊNCIAS */}
      {activeTab === 'recurrences' && (
        <div className="space-y-3">
          {data.recurrences.length === 0 ? (
            <EmptyState
              icon={Repeat}
              title="Nenhuma recorrência configurada"
              description="Cadastre salários, aluguel, plano de saúde e assinaturas para gerar os lançamentos previstos do mês com 1 clique."
              action={
                <button
                  type="button"
                  onClick={() => {
                    setEditingRec(null);
                    setRecModalOpen(true);
                  }}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-emerald-500"
                >
                  Criar recorrência
                </button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {data.recurrences.map((rec) => {
                const acc = accountMap.get(rec.accountId);
                const cat = categoryMap.get(rec.categoryId);
                return (
                  <Card key={rec.id} className={cn('p-4', !rec.active && 'opacity-60')}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h4 className="text-[13.5px] font-semibold truncate">{rec.description}</h4>
                          <Badge variant={rec.active ? 'emerald' : 'neutral'}>
                            {rec.active ? 'Ativa' : 'Pausada'}
                          </Badge>
                        </div>
                        <div className="mt-1 text-[11.5px] text-app-text-subtle">
                          {RECURRENCE_FREQUENCY_LABELS[rec.frequency]} · Dia {rec.dayOfMonth} · {acc?.name ?? '—'} · {cat?.name ?? '—'}
                        </div>
                      </div>
                      <div
                        className={cn(
                          'text-[15px] font-bold tabular-nums shrink-0',
                          rec.type === 'income' ? 'text-emerald-500' : 'text-rose-500',
                        )}
                      >
                        {formatBRL(rec.amount)}
                      </div>
                    </div>
                    <div className="mt-3 pt-2.5 border-t border-app-border flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void saveRecurrence({
                            ...rec,
                            active: !rec.active,
                            updatedAt: new Date().toISOString(),
                          })
                        }
                        className="rounded-lg border border-app-border px-2.5 py-1 text-[11.5px] font-medium hover:bg-app-surface-hover"
                      >
                        {rec.active ? 'Pausar' : 'Reativar'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingRec(rec);
                          setRecModalOpen(true);
                        }}
                        className="rounded-lg p-1.5 text-app-text-muted hover:bg-app-surface-hover hover:text-app-text"
                      >
                        <PencilLine className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDelete({ kind: 'rec', id: rec.id, label: rec.description })
                        }
                        className="rounded-lg p-1.5 text-app-text-muted hover:bg-rose-500/12 hover:text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: CARTÕES DE CRÉDITO */}
      {activeTab === 'cards' && <CreditCardsTab />}

      {/* TAB 6: FLUXO DE CAIXA PROJETADO */}
      {activeTab === 'cashflow' && <CashFlowTab />}

      {/* TAB 7: IMPORTAÇÃO CSV / EXCEL */}
      {activeTab === 'import' && <ImportStatementTab />}

      {/* Modals */}
      <AccountFormModal
        open={accountModalOpen}
        onClose={() => setAccountModalOpen(false)}
        editingAccount={editingAccount}
      />
      <RecurrenceFormModal
        open={recModalOpen}
        onClose={() => setRecModalOpen(false)}
        editingRecurrence={editingRec}
      />
      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Confirmar exclusão"
        description={`Tem certeza de que deseja excluir "${confirmDelete?.label ?? ''}"? Esta ação não pode ser desfeita.`}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
