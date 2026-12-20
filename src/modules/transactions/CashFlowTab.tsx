import { useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from 'recharts';
import {
  computeProjectedCashFlow,
  formatBRL,
  formatCompactBRL,
  formatMonthLabel,
} from '@/engine';
import { useAppStore } from '@/stores/useAppStore';
import { Card, CardHeader } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';

export function CashFlowTab() {
  const data = useAppStore((s) => s.data);
  const theme = useAppStore((s) => s.theme);
  const [monthsAhead, setMonthsAhead] = useState<3 | 6 | 12>(6);

  const projection = useMemo(
    () =>
      computeProjectedCashFlow(data, monthsAhead).map((row) => ({
        ...row,
        label: formatMonthLabel(row.month),
      })),
    [data, monthsAhead],
  );

  const hasAnyDeficit = projection.some((p) => p.hasDeficit);
  const axisColor = theme === 'dark' ? '#94a3b8' : '#475569';
  const gridColor = theme === 'dark' ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.08)';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12.5px] text-app-text-muted">
          Previsão combinando saldo atual + recorrências + contas a pagar/receber + faturas de cartão + parcelas de dívidas.
        </p>
        <div className="inline-flex rounded-xl border border-app-border bg-app-surface p-1 gap-0.5">
          {([3, 6, 12] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMonthsAhead(m)}
              className={`rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors ${
                monthsAhead === m
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'text-app-text-muted hover:bg-app-surface-hover'
              }`}
            >
              {m} meses
            </button>
          ))}
        </div>
      </div>

      {hasAnyDeficit && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-[12.5px] text-rose-700 dark:text-rose-200">
          <AlertTriangle className="h-5 w-5 shrink-0 text-rose-500 mt-0.5" />
          <span>
            <strong>Atenção ao fluxo:</strong> existe pelo menos um mês com previsão de saldo negativo. Revise despesas futuras ou antecipe receitas para evitar juros do cheque especial.
          </span>
        </div>
      )}

      <Card>
        <CardHeader
          title="Saldo projetado nas contas do dia a dia"
          subtitle="Entradas e saídas previstas mês a mês e saldo acumulado ao final."
        />
        <div className="h-[290px] px-3 pb-4">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={projection}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
              <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: axisColor, fontSize: 11 }} tickFormatter={(v) => formatCompactBRL(v)} axisLine={false} tickLine={false} width={66} />
              <Tooltip
                formatter={(val: number) => formatBRL(val)}
                contentStyle={{
                  backgroundColor: theme === 'dark' ? '#11192a' : '#ffffff',
                  borderColor: theme === 'dark' ? '#1e293b' : '#e2e8f0',
                  borderRadius: '12px',
                  fontSize: '12px',
                }}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <ReferenceLine y={0} stroke="#64748b" strokeDasharray="3 3" />
              <Bar dataKey="inflows" name="Entradas" fill="#10B981" radius={[4, 4, 0, 0]} />
              <Bar dataKey="outflows" name="Saídas totais" fill="#F43F5E" radius={[4, 4, 0, 0]} />
              <Line
                type="monotone"
                dataKey="closingBalance"
                name="Saldo final"
                stroke="#38BDF8"
                strokeWidth={2.5}
                dot={{ r: 3 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[12px]">
            <thead className="bg-app-surface-2 text-[11px] uppercase tracking-wider text-app-text-subtle border-b border-app-border">
              <tr>
                <th className="px-4 py-3">Mês</th>
                <th className="px-4 py-3 text-right">Saldo inicial</th>
                <th className="px-4 py-3 text-right">Entradas</th>
                <th className="px-4 py-3 text-right">Saídas (Cartão / Dívidas)</th>
                <th className="px-4 py-3 text-right">Resultado do mês</th>
                <th className="px-4 py-3 text-right">Saldo final</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-app-border">
              {projection.map((row) => (
                <tr key={row.month} className="hover:bg-app-surface-hover/50">
                  <td className="px-4 py-2.5 font-semibold whitespace-nowrap">
                    {row.label}
                    {row.hasDeficit && (
                      <Badge variant="rose" className="ml-2">
                        Atenção
                      </Badge>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-app-text-muted">
                    {formatBRL(row.openingBalance)}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-emerald-500">
                    {formatBRL(row.inflows)}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    <div className="text-rose-500">{formatBRL(row.outflows)}</div>
                    {(row.cardInvoicesOutflow > 0 || row.debtInstallmentsOutflow > 0) && (
                      <div className="text-[10.5px] text-app-text-subtle">
                        Cartão {formatBRL(row.cardInvoicesOutflow, false)} · Dív. {formatBRL(row.debtInstallmentsOutflow, false)}
                      </div>
                    )}
                  </td>
                  <td
                    className={`px-4 py-2.5 text-right tabular-nums font-semibold ${
                      row.netFlow >= 0 ? 'text-emerald-500' : 'text-rose-500'
                    }`}
                  >
                    {row.netFlow >= 0 ? '+' : ''}
                    {formatBRL(row.netFlow)}
                  </td>
                  <td
                    className={`px-4 py-2.5 text-right tabular-nums font-bold ${
                      row.closingBalance >= 0 ? 'text-app-text' : 'text-rose-500'
                    }`}
                  >
                    {formatBRL(row.closingBalance)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
