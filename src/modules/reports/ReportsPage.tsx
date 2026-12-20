import { useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, Download, Package } from 'lucide-react';
import { resolvePeriodRange } from '@/engine';
import { useAppStore } from '@/stores/useAppStore';
import { cn } from '@/utils/id';
import { Card, CardHeader } from '@/components/ui/Card';
import { PeriodFilterBar } from '@/components/ui/PeriodFilterBar';
import {
  REPORT_CATALOG,
  buildReportDataset,
  exportAllReportsWorkbook,
  exportReportToExcel,
  exportReportToPdf,
  type ReportId,
} from './reportBuilders';

export function ReportsPage() {
  const data = useAppStore((s) => s.data);
  const workspaceMode = useAppStore((s) => s.workspaceMode);
  const periodPreset = useAppStore((s) => s.periodPreset);
  const referenceMonth = useAppStore((s) => s.referenceMonth);
  const customRange = useAppStore((s) => s.customRange);
  const setPeriodPreset = useAppStore((s) => s.setPeriodPreset);
  const setCustomRange = useAppStore((s) => s.setCustomRange);
  const pushToast = useAppStore((s) => s.pushToast);

  const [selectedId, setSelectedId] = useState<ReportId>('net_worth');

  const range = useMemo(
    () => resolvePeriodRange(periodPreset, referenceMonth, customRange),
    [periodPreset, referenceMonth, customRange],
  );

  const dataset = useMemo(
    () => buildReportDataset(selectedId, data, range),
    [selectedId, data, range],
  );

  const handleExcel = () => {
    exportReportToExcel(dataset, workspaceMode);
    pushToast('success', `Excel "${dataset.sheetName}" exportado.`);
  };

  const handlePdf = () => {
    exportReportToPdf(dataset, workspaceMode);
    pushToast('success', `PDF "${dataset.title}" gerado.`);
  };

  const handleAllExcel = () => {
    exportAllReportsWorkbook(data, range, workspaceMode);
    pushToast('success', 'Pacote completo com 9 abas exportado em Excel.');
  };

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <PeriodFilterBar
          preset={periodPreset}
          customRange={customRange}
          onPresetChange={setPeriodPreset}
          onCustomRangeChange={setCustomRange}
        />
        <button
          type="button"
          onClick={handleAllExcel}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-emerald-500"
        >
          <Package className="h-4 w-4" />
          Exportar Pacote Completo (Excel 9 abas)
        </button>
      </div>

      {/* Selector Grid of 9 Reports */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {REPORT_CATALOG.map((meta) => {
          const active = meta.id === selectedId;
          return (
            <button
              key={meta.id}
              type="button"
              onClick={() => setSelectedId(meta.id)}
              className={cn(
                'rounded-2xl border p-3.5 text-left transition-colors',
                active
                  ? 'border-emerald-500 bg-emerald-500/10'
                  : 'border-app-border bg-app-surface hover:bg-app-surface-hover',
              )}
            >
              <div className="text-[13.5px] font-semibold text-app-text">{meta.title}</div>
              <p className="mt-0.5 text-[11.5px] text-app-text-muted leading-snug">
                {meta.description}
              </p>
            </button>
          );
        })}
      </div>

      {/* Live Preview + Export Actions */}
      <Card className="overflow-hidden">
        <CardHeader
          title={dataset.title}
          subtitle={dataset.subtitle}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExcel}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 text-[12px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Excel
              </button>
              <button
                type="button"
                onClick={handlePdf}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-[12px] font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/20"
              >
                <FileText className="h-3.5 w-3.5" />
                PDF
              </button>
            </div>
          }
        />

        {/* Summary Strip */}
        <div className="px-5 pb-4 grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {dataset.summaryPairs.map((pair) => (
            <div
              key={pair.label}
              className="rounded-xl border border-app-border bg-app-surface-2 px-3 py-2.5"
            >
              <div className="text-[11px] text-app-text-subtle">{pair.label}</div>
              <div className="mt-0.5 text-[15px] font-bold tabular-nums text-app-text">
                {pair.value}
              </div>
            </div>
          ))}
        </div>

        {/* Preview Table */}
        <div className="border-t border-app-border overflow-x-auto max-h-[420px] overflow-y-auto">
          {dataset.rows.length === 0 ? (
            <div className="p-8 text-center text-[12.5px] text-app-text-subtle flex flex-col items-center gap-2">
              <Download className="h-6 w-6 opacity-40" />
              <span>Sem registros para este relatório no período selecionado.</span>
            </div>
          ) : (
            <table className="w-full text-left text-[12px]">
              <thead className="sticky top-0 bg-app-surface-2 text-[10.5px] uppercase tracking-wider text-app-text-subtle border-b border-app-border">
                <tr>
                  {dataset.columns.map((col) => (
                    <th key={col} className="px-4 py-2.5 whitespace-nowrap">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-app-border tabular-nums">
                {dataset.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-app-surface-hover/40">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="px-4 py-2 whitespace-nowrap">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {dataset.disclaimer && (
          <div className="px-5 py-2.5 border-t border-app-border bg-app-surface-2/50 text-[11px] text-app-text-subtle">
            {dataset.disclaimer}
          </div>
        )}
      </Card>
    </div>
  );
}
