import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Plus,
  TrendingUp,
  PieChart as PieIcon,
  CalendarClock,
  ArrowLeftRight,
  RefreshCw,
  PencilLine,
  Trash2,
  Sparkles,
  PiggyBank,
  AlertCircle,
  Wallet,
  Calculator,
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  AreaChart,
  Area,
} from 'recharts';
import {
  ASSET_CLASS_COLORS,
  ASSET_CLASS_LABELS,
  INVESTMENT_MOVEMENT_LABELS,
  LIQUIDITY_LABELS,
  WEALTH_PURPOSE_LABELS,
} from '@/domain/defaults';
import type { Investment, WealthPurpose } from '@/domain/types';
import {
  computeMonthlyDividendsSeries,
  computePortfolioSummary,
  formatBRL,
  formatCompactBRL,
  formatMonthLabel,
  formatPercent,
} from '@/engine';
import { useAppStore } from '@/stores/useAppStore';
import { cn } from '@/utils/id';
import { Card, CardHeader } from '@/components/ui/Card';
import { KpiCard } from '@/components/ui/KpiCard';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { HelpTip } from '@/components/ui/HelpTip';
import { InvestmentFormModal } from './InvestmentFormModal';
import { InvestmentMovementModal } from './InvestmentMovementModal';
import { UpdateValuationModal } from './UpdateValuationModal';
import { InvestmentSimulatorView } from '@/modules/calculator/InvestmentSimulatorView';

type InvTab = 'portfolio' | 'simulate' | 'allocation' | 'movements' | 'liquidity';
type PurposeFilter = 'all' | WealthPurpose;

const PURPOSE_BADGE: Record<WealthPurpose, 'emerald' | 'cyan' | 'violet'> = {
  retirement: 'emerald',
  emergency_reserve: 'cyan',
  goal: 'violet',
};

export function InvestmentsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const data = useAppStore((s) => s.data);
  const theme = useAppStore((s) => s.theme);
  const deleteInvestment = useAppStore((s) => s.deleteInvestment);
  const deleteInvestmentMovement = useAppStore((s) => s.deleteInvestmentMovement);

  const initialTabParam = searchParams.get('tab') as InvTab | null;
  const [activeTab, setActiveTab] = useState<InvTab>(
    initialTabParam && ['portfolio', 'simulate', 'allocation', 'movements', 'liquidity'].includes(initialTabParam)
      ? initialTabParam
      : 'portfolio',
  );
  const [purposeFilter, setPurposeFilter] = useState<PurposeFilter>('all');

  const switchTab = (tab: InvTab) => {
    setActiveTab(tab);
    setSearchParams(tab === 'portfolio' ? {} : { tab });
  };

  const [formOpen, setFormOpen] = useState(false);
  const [editingInv, setEditingInv] = useState<Investment | null>(null);
  const [movingInv, setMovingInv] = useState<Investment | null>(null);
  const [valuingInv, setValuingInv] = useState<Investment | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{
    kind: 'inv' | 'mov';
    id: string;
    label: string;
  } | null>(null);

  const filteredInvestments = useMemo(
    () =>
      purposeFilter === 'all'
        ? data.investments
        : data.investments.filter((i) => i.purpose === purposeFilter),
    [data.investments, purposeFilter],
  );

  const filteredIds = useMemo(
    () => new Set(filteredInvestments.map((i) => i.id)),
    [filteredInvestments],
  );

  const filteredMovements = useMemo(
    () =>
      data.investmentMovements
        .filter((m) => purposeFilter === 'all' || filteredIds.has(m.investmentId))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [data.investmentMovements, purposeFilter, filteredIds],
  );

  const summary = useMemo(
    () =>
      computePortfolioSummary(
        filteredInvestments,
        filteredMovements,
        data.settings.expectedAnnualInflation,
      ),
    [filteredInvestments, filteredMovements, data.settings.expectedAnnualInflation],
  );

  const dividendSeries = useMemo(
    () =>
      computeMonthlyDividendsSeries(filteredMovements, 12).map((p) => ({
        ...p,
        label: formatMonthLabel(p.month),
      })),
    [filteredMovements],
  );

  const evolutionSeries = useMemo(
    () =>
      data.monthlySnapshots.slice(-12).map((s) => ({
        label: formatMonthLabel(s.month),
        total: s.investedTotal,
        retirement: s.retirementInvestedTotal,
        reserve: s.emergencyReserveTotal,
        goal: s.goalInvestedTotal,
      })),
    [data.monthlySnapshots],
  );

  const invMap = useMemo(
    () => new Map(data.investments.map((i) => [i.id, i])),
    [data.investments],
  );

  const axisColor = theme === 'dark' ? '#94a3b8' : '#475569';
  const gridColor = theme === 'dark' ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.08)';

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    if (confirmDelete.kind === 'inv') await deleteInvestment(confirmDelete.id);
    if (confirmDelete.kind === 'mov') await deleteInvestmentMovement(confirmDelete.id);
    setConfirmDelete(null);
  };

  return (
    <div className="space-y-5">
      {/* Purpose Filter & CTA */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-nowrap overflow-x-auto no-scrollbar max-w-full rounded-xl border border-app-border bg-app-surface p-1 gap-0.5">
          {(
            [
              { id: 'all', label: 'Toda a carteira' },
              { id: 'retirement', label: 'Aposentadoria' },
              { id: 'emergency_reserve', label: 'Reserva de Emergência' },
              { id: 'goal', label: 'Outros Objetivos' },
            ] as Array<{ id: PurposeFilter; label: string }>
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setPurposeFilter(f.id)}
              className={cn(
                'rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors',
                purposeFilter === f.id
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'text-app-text-muted hover:bg-app-surface-hover',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => switchTab('simulate')}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2 text-[12.5px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
          >
            <Calculator className="h-4 w-4" />
            Simular investimento
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingInv(null);
              setFormOpen(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-[12.5px] font-semibold text-white hover:bg-emerald-500"
          >
            <Plus className="h-4 w-4" />
            Já tenho aplicado
          </button>
        </div>
      </div>

      {/* Transparency Notice */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-500/20 bg-sky-500/8 px-3.5 py-2 text-[12px] text-sky-800 dark:text-sky-200">
        <div className="flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 text-sky-500" />
          <span>
            Valores atualizados manualmente por você — <strong>nunca inventamos cotações ou rentabilidades</strong>. Rentabilidade real descontando inflação de {formatPercent(data.settings.expectedAnnualInflation * 100, 1)} a.a.
          </span>
        </div>
        {summary.staleValuationCount > 0 && (
          <Badge variant="amber">
            {summary.staleValuationCount} ativo(s) sem atualizar há 30+ dias
          </Badge>
        )}
      </div>

      {/* 5 Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <KpiCard
          label="Patrimônio Investido"
          value={formatBRL(summary.totalMarketValue)}
          subtitle={`${filteredInvestments.length} ativo(s) na seleção`}
          icon={PiggyBank}
          tone="accent"
        />
        <KpiCard
          label="Total Aplicado (Líquido)"
          value={formatBRL(summary.netContributed)}
          subtitle={`Aportado ${formatCompactBRL(summary.totalContributed)} · Resg. ${formatCompactBRL(summary.totalRedeemed)}`}
          icon={Wallet}
          tone="info"
        />
        <KpiCard
          label="Resultado Total"
          value={`${summary.totalReturnValue >= 0 ? '+' : ''}${formatBRL(summary.totalReturnValue)}`}
          subtitle={`Ganho + proventos − taxas/IR (${formatBRL(summary.totalFeesAndTaxes, false)})`}
          icon={TrendingUp}
          tone={summary.totalReturnValue >= 0 ? 'positive' : 'negative'}
        />
        <KpiCard
          label="Rentabilidade Nominal"
          value={`${summary.nominalReturnPct >= 0 ? '+' : ''}${formatPercent(summary.nominalReturnPct, 2)}`}
          subtitle={`Real (acima da inflação): ${summary.realReturnPct >= 0 ? '+' : ''}${formatPercent(summary.realReturnPct, 2)}`}
          icon={TrendingUp}
          tone={summary.realReturnPct >= 0 ? 'positive' : 'warning'}
        />
        <KpiCard
          label="Proventos Recebidos"
          value={formatBRL(summary.totalDividendsReceived)}
          subtitle="Dividendos, JCP e juros acumulados"
          icon={Sparkles}
          tone="positive"
        />
      </div>

      {/* Tabs */}
      <div className="flex flex-nowrap overflow-x-auto no-scrollbar max-w-full rounded-xl border border-app-border bg-app-surface p-1 gap-0.5">
        {[
          { id: 'portfolio' as InvTab, label: 'Minha Carteira', icon: PiggyBank },
          { id: 'simulate' as InvTab, label: 'Simular & Planejar', icon: Calculator },
          { id: 'allocation' as InvTab, label: 'Alocação & Gráficos', icon: PieIcon },
          { id: 'movements' as InvTab, label: `Movimentações (${filteredMovements.length})`, icon: ArrowLeftRight },
          { id: 'liquidity' as InvTab, label: 'Vencimentos & Liquidez', icon: CalendarClock },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => switchTab(t.id)}
              className={cn(
                'inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors',
                activeTab === t.id
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'text-app-text-muted hover:bg-app-surface-hover',
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB: SIMULAR & PLANEJAR */}
      {activeTab === 'simulate' && (
        <div className="space-y-3">
          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-4 py-3 text-[12.5px] text-app-text-muted">
            <strong className="text-app-text">Quer planejar antes de investir?</strong> Escolha abaixo se vai fazer aporte inicial ou começar do zero, informe o prazo e os juros, e descubra quanto vai juntar — ou quanto precisa investir por mês.
          </div>
          <InvestmentSimulatorView
            onSendToHp12c={() => navigate('/calculadora?tool=hp12c')}
          />
        </div>
      )}

      {/* TAB 1: CARTEIRA */}
      {activeTab === 'portfolio' && (
        <div>
          {filteredInvestments.length === 0 ? (
            <EmptyState
              icon={PiggyBank}
              title="Comece planejando ou registrando o que já guardou"
              description="Quer saber quanto vai render com aporte inicial (ou do zero), prazo e juros? Use o Simulador. Se você já tem dinheiro aplicado (Poupança, CDB, Tesouro...), registre abaixo."
              action={
                <>
                  <button
                    type="button"
                    onClick={() => switchTab('simulate')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-emerald-500"
                  >
                    <Calculator className="h-4 w-4" />
                    Simular um plano (aporte, prazo e juros)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingInv(null);
                      setFormOpen(true);
                    }}
                    className="rounded-xl border border-app-border bg-app-surface px-4 py-2 text-[12.5px] font-medium hover:bg-app-surface-hover"
                  >
                    Registrar dinheiro já aplicado
                  </button>
                </>
              }
            />
          ) : (
            <Card className="overflow-hidden">
              {/* Mobile card list */}
              <div className="md:hidden divide-y divide-app-border">
                {filteredInvestments.map((inv) => {
                  const m = summary.assetMetrics[inv.id];
                  return (
                    <div key={inv.id} className="p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-semibold text-[13.5px] text-app-text truncate">
                            {inv.name} {inv.ticker ? `(${inv.ticker})` : ''}
                          </div>
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            <Badge variant={PURPOSE_BADGE[inv.purpose]} dot>
                              {WEALTH_PURPOSE_LABELS[inv.purpose]}
                            </Badge>
                            <Badge variant="neutral">{ASSET_CLASS_LABELS[inv.assetClass]}</Badge>
                          </div>
                        </div>
                        <div className="text-right tabular-nums shrink-0">
                          <div className="font-bold text-[14px]">{formatBRL(inv.currentMarketValue)}</div>
                          <div
                            className={`text-[11px] font-semibold ${
                              (m?.nominalReturnPct ?? 0) >= 0 ? 'text-emerald-500' : 'text-rose-500'
                            }`}
                          >
                            {(m?.nominalReturnPct ?? 0) >= 0 ? '+' : ''}
                            {formatPercent(m?.nominalReturnPct ?? 0, 2)} (Real:{' '}
                            {formatPercent(m?.realReturnPct ?? 0, 1)})
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between pt-1 border-t border-app-border/60 text-[11.5px]">
                        <span className="text-app-text-subtle tabular-nums">
                          Aplicado: {formatBRL(inv.totalContributed, false)}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setValuingInv(inv)}
                            className="rounded-lg p-1.5 text-sky-500 hover:bg-sky-500/12"
                            title="Atualizar valor"
                          >
                            <RefreshCw className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setMovingInv(inv)}
                            className="rounded-lg p-1.5 text-emerald-500 hover:bg-emerald-500/12"
                            title="Movimentar"
                          >
                            <ArrowLeftRight className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingInv(inv);
                              setFormOpen(true);
                            }}
                            className="rounded-lg p-1.5 text-app-text-muted hover:bg-app-surface-hover"
                          >
                            <PencilLine className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({ kind: 'inv', id: inv.id, label: inv.name })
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
                      <th className="px-4 py-3">Ativo & Finalidade</th>
                      <th className="px-4 py-3">Classe / Liquidez</th>
                      <th className="px-4 py-3 text-right">Aplicado</th>
                      <th className="px-4 py-3 text-right">Valor Atual</th>
                      <th className="px-4 py-3 text-right">
                        Retorno (Nom. / Real)
                        <HelpTip text="Rentabilidade Real desconta a inflação estimada pela equação de Fisher, mostrando seu ganho real de poder de compra." />
                      </th>
                      <th className="px-4 py-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-app-border">
                    {filteredInvestments.map((inv) => {
                      const m = summary.assetMetrics[inv.id];
                      return (
                        <tr key={inv.id} className="hover:bg-app-surface-hover/50 transition-colors">
                          <td className="px-4 py-3 min-w-[210px]">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-app-text">{inv.name}</span>
                              {inv.ticker && (
                                <code className="rounded bg-app-surface-hover px-1.5 py-0.5 font-mono text-[10.5px]">
                                  {inv.ticker}
                                </code>
                              )}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              <Badge variant={PURPOSE_BADGE[inv.purpose]} dot>
                                {WEALTH_PURPOSE_LABELS[inv.purpose]}
                              </Badge>
                              {m?.isPriceStale && (
                                <Badge variant="amber">Atualizar valor</Badge>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="text-app-text font-medium">
                              {ASSET_CLASS_LABELS[inv.assetClass]}
                            </div>
                            <div className="text-[11px] text-app-text-subtle">
                              {LIQUIDITY_LABELS[inv.liquidity]}
                              {inv.indexer ? ` · ${inv.indexer}` : ''}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-app-text-muted">
                            {formatBRL(inv.totalContributed)}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            <div className="font-bold text-app-text">
                              {formatBRL(inv.currentMarketValue)}
                            </div>
                            {inv.priceUpdatedAt && (
                              <div className="text-[10.5px] text-app-text-subtle">
                                Atual.: {inv.priceUpdatedAt.slice(0, 10).split('-').reverse().join('/')}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                            <div
                              className={`font-semibold ${
                                (m?.nominalReturnPct ?? 0) >= 0 ? 'text-emerald-500' : 'text-rose-500'
                              }`}
                            >
                              {(m?.nominalReturnPct ?? 0) >= 0 ? '+' : ''}
                              {formatPercent(m?.nominalReturnPct ?? 0, 2)}
                            </div>
                            <div className="text-[11px] text-app-text-subtle">
                              Real: {(m?.realReturnPct ?? 0) >= 0 ? '+' : ''}
                              {formatPercent(m?.realReturnPct ?? 0, 2)}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setValuingInv(inv)}
                                title="Atualizar valor atual"
                                className="rounded-lg p-1.5 text-sky-500 hover:bg-sky-500/12"
                              >
                                <RefreshCw className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setMovingInv(inv)}
                                title="Aporte, resgate ou provento"
                                className="rounded-lg p-1.5 text-emerald-500 hover:bg-emerald-500/12"
                              >
                                <ArrowLeftRight className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingInv(inv);
                                  setFormOpen(true);
                                }}
                                title="Editar"
                                className="rounded-lg p-1.5 text-app-text-muted hover:bg-app-surface-hover hover:text-app-text"
                              >
                                <PencilLine className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmDelete({ kind: 'inv', id: inv.id, label: inv.name })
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

      {/* TAB 2: ALOCAÇÃO & GRÁFICOS */}
      {activeTab === 'allocation' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <Card>
            <CardHeader
              title="Distribuição por classe de ativo"
              subtitle="Equilíbrio entre renda fixa, renda variável e proteção."
            />
            {summary.byAssetClass.length === 0 ? (
              <div className="h-[260px] flex items-center justify-center text-[12.5px] text-app-text-subtle">
                Cadastre investimentos para ver sua alocação.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center px-4 pb-5">
                <div className="h-[230px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={summary.byAssetClass.map((c) => ({
                          name: ASSET_CLASS_LABELS[c.key],
                          value: c.amount,
                          color: ASSET_CLASS_COLORS[c.key],
                        }))}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={56}
                        outerRadius={88}
                        paddingAngle={2}
                        stroke="none"
                      >
                        {summary.byAssetClass.map((c) => (
                          <Cell key={c.key} fill={ASSET_CLASS_COLORS[c.key]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v: number) => formatBRL(v)} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-2">
                  {summary.byAssetClass.map((c) => (
                    <div key={c.key} className="flex items-center justify-between text-[12px]">
                      <span className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: ASSET_CLASS_COLORS[c.key] }}
                        />
                        {ASSET_CLASS_LABELS[c.key]}
                      </span>
                      <span className="tabular-nums font-semibold">
                        {formatPercent(c.percentage, 1)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Card>

          <Card>
            <CardHeader
              title="Proventos recebidos (12 meses)"
              subtitle="Dividendos, JCP e cupons registrados na carteira."
            />
            <div className="h-[250px] px-3 pb-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dividendSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: axisColor, fontSize: 11 }} tickFormatter={(v) => formatCompactBRL(v)} axisLine={false} tickLine={false} width={58} />
                  <Tooltip formatter={(v: number) => formatBRL(v)} />
                  <Bar dataKey="amount" name="Proventos" fill="#10B981" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="xl:col-span-2">
            <CardHeader
              title="Evolução patrimonial investida"
              subtitle="Histórico mensal empilhado por finalidade (Aposentadoria, Reserva e Objetivos)."
            />
            <div className="h-[260px] px-3 pb-4">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={evolutionSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: axisColor, fontSize: 11 }} tickFormatter={(v) => formatCompactBRL(v)} axisLine={false} tickLine={false} width={66} />
                  <Tooltip formatter={(v: number) => formatBRL(v)} />
                  <Area type="monotone" stackId="1" dataKey="retirement" name="Aposentadoria" stroke="#10B981" fill="#10B981" fillOpacity={0.35} />
                  <Area type="monotone" stackId="1" dataKey="reserve" name="Reserva Emergência" stroke="#06B6D4" fill="#06B6D4" fillOpacity={0.35} />
                  <Area type="monotone" stackId="1" dataKey="goal" name="Outros Objetivos" stroke="#8B5CF6" fill="#8B5CF6" fillOpacity={0.35} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      )}

      {/* TAB 3: MOVIMENTAÇÕES */}
      {activeTab === 'movements' && (
        <Card className="overflow-hidden">
          {filteredMovements.length === 0 ? (
            <div className="p-10 text-center text-[12.5px] text-app-text-subtle">
              Nenhuma movimentação registrada ainda. Use o botão de movimentação em qualquer ativo.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[12.5px]">
                <thead className="bg-app-surface-2 text-[11px] uppercase tracking-wider text-app-text-subtle border-b border-app-border">
                  <tr>
                    <th className="px-4 py-3">Data</th>
                    <th className="px-4 py-3">Ativo</th>
                    <th className="px-4 py-3">Operação</th>
                    <th className="px-4 py-3 text-right">Bruto</th>
                    <th className="px-4 py-3 text-right">Taxas / IR</th>
                    <th className="px-4 py-3 text-right">Líquido</th>
                    <th className="px-4 py-3 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-app-border">
                  {filteredMovements.map((mov) => {
                    const inv = invMap.get(mov.investmentId);
                    return (
                      <tr key={mov.id} className="hover:bg-app-surface-hover/50">
                        <td className="px-4 py-2.5 tabular-nums whitespace-nowrap text-app-text-muted">
                          {mov.date.split('-').reverse().join('/')}
                        </td>
                        <td className="px-4 py-2.5 font-semibold">
                          {inv?.name ?? 'Ativo removido'}
                        </td>
                        <td className="px-4 py-2.5">
                          <Badge
                            variant={
                              mov.type === 'contribution'
                                ? 'sky'
                                : mov.type === 'redemption'
                                  ? 'amber'
                                  : mov.type === 'fee' || mov.type === 'tax'
                                    ? 'rose'
                                    : 'emerald'
                            }
                          >
                            {INVESTMENT_MOVEMENT_LABELS[mov.type]}
                          </Badge>
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums">
                          {formatBRL(mov.grossAmount)}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-app-text-subtle">
                          {formatBRL(mov.feeAmount + mov.taxAmount)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                          {formatBRL(mov.netAmount)}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({
                                kind: 'mov',
                                id: mov.id,
                                label: `${INVESTMENT_MOVEMENT_LABELS[mov.type]} de ${formatBRL(mov.netAmount)}`,
                              })
                            }
                            className="rounded-lg p-1.5 text-app-text-muted hover:bg-rose-500/12 hover:text-rose-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* TAB 4: VENCIMENTOS & LIQUIDEZ */}
      {activeTab === 'liquidity' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card>
            <CardHeader
              title="Escada de liquidez"
              subtitle="Em quanto tempo você consegue transformar seus ativos em dinheiro."
            />
            <div className="px-5 pb-5 space-y-3">
              {summary.byLiquidity.length === 0 ? (
                <p className="text-[12.5px] text-app-text-subtle py-4 text-center">
                  Sem ativos cadastrados.
                </p>
              ) : (
                summary.byLiquidity.map((item) => (
                  <div key={item.key} className="space-y-1">
                    <div className="flex justify-between text-[12px] tabular-nums">
                      <span className="font-medium">{LIQUIDITY_LABELS[item.key]}</span>
                      <span>
                        <strong>{formatBRL(item.amount)}</strong> ({formatPercent(item.percentage, 1)})
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-app-surface-hover overflow-hidden">
                      <div
                        className="h-full rounded-full bg-cyan-500"
                        style={{ width: `${Math.min(100, item.percentage)}%` }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Próximos vencimentos"
              subtitle="Ativos de renda fixa com data de vencimento definida."
            />
            <div className="px-5 pb-5 space-y-2.5">
              {summary.upcomingMaturities.length === 0 ? (
                <p className="text-[12.5px] text-app-text-subtle py-4 text-center">
                  Nenhum ativo com vencimento cadastrado.
                </p>
              ) : (
                summary.upcomingMaturities.map((item) => (
                  <div
                    key={item.investmentId}
                    className="flex items-center justify-between gap-3 rounded-xl border border-app-border bg-app-surface-2 px-3.5 py-2.5 text-[12px]"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{item.name}</div>
                      <div className="text-[11px] text-app-text-subtle tabular-nums">
                        Vence em {item.maturityDate.split('-').reverse().join('/')} (
                        {item.daysRemaining >= 0
                          ? `em ${item.daysRemaining} dias`
                          : 'vencido'}
                        )
                      </div>
                    </div>
                    <strong className="tabular-nums shrink-0">
                      {formatBRL(item.currentMarketValue)}
                    </strong>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      )}

      <InvestmentFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        editingInvestment={editingInv}
      />
      <InvestmentMovementModal
        open={Boolean(movingInv)}
        onClose={() => setMovingInv(null)}
        investment={movingInv}
      />
      <UpdateValuationModal
        open={Boolean(valuingInv)}
        onClose={() => setValuingInv(null)}
        investment={valuingInv}
      />
      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Confirmar exclusão"
        description={`Tem certeza de que deseja remover "${confirmDelete?.label ?? ''}"?`}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
