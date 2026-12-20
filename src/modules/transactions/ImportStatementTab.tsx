import { useMemo, useRef, useState } from 'react';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { Upload, CheckCircle2, AlertCircle, FileSpreadsheet } from 'lucide-react';
import type { Transaction } from '@/domain/types';
import {
  autoDetectColumnMapping,
  formatBRL,
  normalizeImportedRows,
  type ImportColumnMapping,
} from '@/engine';
import { useAppStore } from '@/stores/useAppStore';
import { createId } from '@/utils/id';
import { Card, CardHeader } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';

export function ImportStatementTab() {
  const data = useAppStore((s) => s.data);
  const bulkImportTransactions = useAppStore((s) => s.bulkImportTransactions);
  const pushToast = useAppStore((s) => s.pushToast);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, unknown>[]>([]);
  const [mapping, setMapping] = useState<ImportColumnMapping>({
    dateColumn: '',
    descriptionColumn: '',
    amountColumn: '',
  });
  const [targetAccountId, setTargetAccountId] = useState(
    data.accounts.find((a) => !a.archived)?.id ?? '',
  );
  const [categoryOverrides, setCategoryOverrides] = useState<Record<number, string>>({});
  const [importing, setImporting] = useState(false);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setCategoryOverrides({});

    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
        const text = await file.text();
        const result = Papa.parse<Record<string, unknown>>(text, {
          header: true,
          skipEmptyLines: true,
        });
        const cols = result.meta.fields ?? [];
        setHeaders(cols);
        setRawRows(result.data);
        setMapping(autoDetectColumnMapping(cols));
      } else {
        const buffer = await file.arrayBuffer();
        const workbook = XLSX.read(buffer, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
          defval: '',
        });
        const cols = rows.length > 0 ? Object.keys(rows[0]) : [];
        setHeaders(cols);
        setRawRows(rows);
        setMapping(autoDetectColumnMapping(cols));
      }
      if (!targetAccountId && data.accounts.length > 0) {
        setTargetAccountId(data.accounts.find((a) => !a.archived)?.id ?? '');
      }
    } catch {
      pushToast('error', 'Não foi possível ler este arquivo. Use CSV, XLS ou XLSX.');
    } finally {
      e.target.value = '';
    }
  };

  const previewRows = useMemo(() => {
    if (rawRows.length === 0 || !mapping.dateColumn || !mapping.descriptionColumn || !mapping.amountColumn || !targetAccountId) {
      return [];
    }
    return normalizeImportedRows({
      rows: rawRows,
      mapping,
      accountId: targetAccountId,
      existingTransactions: data.transactions,
      categories: data.categories,
    });
  }, [rawRows, mapping, targetAccountId, data.transactions, data.categories]);

  const validNewRows = previewRows.filter((r) => !r.rawError && !r.isDuplicate);
  const duplicateRows = previewRows.filter((r) => r.isDuplicate);
  const invalidRows = previewRows.filter((r) => Boolean(r.rawError));

  const handleConfirmImport = async () => {
    if (validNewRows.length === 0 || !targetAccountId) return;
    setImporting(true);
    try {
      const now = new Date().toISOString();
      const txs: Transaction[] = validNewRows.map((row) => ({
        id: createId('tx'),
        description: row.description,
        type: row.type,
        status: 'paid',
        amount: row.amount,
        date: row.date,
        paidAt: row.date,
        accountId: targetAccountId,
        categoryId: categoryOverrides[row.rowIndex] ?? row.suggestedCategoryId,
        competenceMonth: row.date.slice(0, 7),
        importHash: row.importHash,
        createdAt: now,
        updatedAt: now,
      }));
      await bulkImportTransactions(txs);
      setRawRows([]);
      setHeaders([]);
      setFileName('');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="Importar extrato bancário (CSV ou Excel)"
          subtitle="Identificamos colunas e ignoramos lançamentos repetidos automaticamente."
        />
        <div className="px-5 pb-5 space-y-4">
          <div
            onClick={() => fileInputRef.current?.click()}
            className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-app-border-strong bg-app-surface-2/60 p-8 text-center cursor-pointer hover:border-emerald-500/60 transition-colors"
          >
            <FileSpreadsheet className="h-9 w-9 text-emerald-500 mb-2" />
            <div className="text-[13.5px] font-semibold text-app-text">
              {fileName ? `Arquivo carregado: ${fileName}` : 'Clique para escolher seu extrato (.csv, .xlsx ou .xls)'}
            </div>
            <div className="mt-1 text-[12px] text-app-text-muted">
              Funciona com extratos separados por vírgula ou ponto e vírgula, e datas DD/MM/AAAA.
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.txt,.xls,.xlsx"
              onChange={(e) => void handleFile(e)}
              className="hidden"
            />
          </div>

          {headers.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 rounded-xl border border-app-border bg-app-surface-2 p-3.5">
              <div>
                <label className="block text-[11px] font-medium text-app-text-muted mb-1">
                  Importar para qual conta?
                </label>
                <select
                  value={targetAccountId}
                  onChange={(e) => setTargetAccountId(e.target.value)}
                  className="w-full rounded-lg border border-app-border bg-app-surface px-2.5 py-1.5 text-[12px]"
                >
                  {data.accounts
                    .filter((a) => !a.archived)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-app-text-muted mb-1">Coluna Data</label>
                <select
                  value={mapping.dateColumn}
                  onChange={(e) => setMapping({ ...mapping, dateColumn: e.target.value })}
                  className="w-full rounded-lg border border-app-border bg-app-surface px-2.5 py-1.5 text-[12px]"
                >
                  {headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-app-text-muted mb-1">Coluna Descrição</label>
                <select
                  value={mapping.descriptionColumn}
                  onChange={(e) => setMapping({ ...mapping, descriptionColumn: e.target.value })}
                  className="w-full rounded-lg border border-app-border bg-app-surface px-2.5 py-1.5 text-[12px]"
                >
                  {headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-app-text-muted mb-1">Coluna Valor</label>
                <select
                  value={mapping.amountColumn}
                  onChange={(e) => setMapping({ ...mapping, amountColumn: e.target.value })}
                  className="w-full rounded-lg border border-app-border bg-app-surface px-2.5 py-1.5 text-[12px]"
                >
                  {headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-app-text-muted mb-1">Coluna Tipo (opc.)</label>
                <select
                  value={mapping.typeColumn ?? ''}
                  onChange={(e) =>
                    setMapping({ ...mapping, typeColumn: e.target.value || undefined })
                  }
                  className="w-full rounded-lg border border-app-border bg-app-surface px-2.5 py-1.5 text-[12px]"
                >
                  <option value="">Pelo sinal (+/-)</option>
                  {headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>
      </Card>

      {previewRows.length > 0 && (
        <Card className="overflow-hidden">
          <div className="p-4 border-b border-app-border flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <Badge variant="emerald" dot>
                {validNewRows.length} novo(s)
              </Badge>
              {duplicateRows.length > 0 && (
                <Badge variant="amber" dot>
                  {duplicateRows.length} repetido(s) ignorado(s)
                </Badge>
              )}
              {invalidRows.length > 0 && (
                <Badge variant="rose" dot>
                  {invalidRows.length} inválido(s)
                </Badge>
              )}
            </div>
            <button
              type="button"
              disabled={validNewRows.length === 0 || importing}
              onClick={() => void handleConfirmImport()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              <Upload className="h-4 w-4" />
              {importing
                ? 'Importando...'
                : `Importar ${validNewRows.length} lançamento(s)`}
            </button>
          </div>

          <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="sticky top-0 bg-app-surface-2 text-[11px] uppercase tracking-wider text-app-text-subtle border-b border-app-border">
                <tr>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Data</th>
                  <th className="px-4 py-2.5">Descrição</th>
                  <th className="px-4 py-2.5">Categoria</th>
                  <th className="px-4 py-2.5 text-right">Valor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-app-border">
                {previewRows.map((row) => (
                  <tr
                    key={row.rowIndex}
                    className={row.isDuplicate || row.rawError ? 'opacity-55 bg-app-surface-2/40' : ''}
                  >
                    <td className="px-4 py-2 whitespace-nowrap">
                      {row.rawError ? (
                        <span className="inline-flex items-center gap-1 text-rose-500 text-[11px]">
                          <AlertCircle className="h-3.5 w-3.5" /> Inválido
                        </span>
                      ) : row.isDuplicate ? (
                        <Badge variant="amber">{row.duplicateReason ?? 'Repetido'}</Badge>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-emerald-500 text-[11px]">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Novo
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2 tabular-nums whitespace-nowrap">
                      {row.date ? row.date.split('-').reverse().join('/') : '—'}
                    </td>
                    <td className="px-4 py-2 font-medium">{row.description}</td>
                    <td className="px-4 py-2">
                      {!row.rawError && !row.isDuplicate && (
                        <select
                          value={categoryOverrides[row.rowIndex] ?? row.suggestedCategoryId}
                          onChange={(e) =>
                            setCategoryOverrides((prev) => ({
                              ...prev,
                              [row.rowIndex]: e.target.value,
                            }))
                          }
                          className="rounded-lg border border-app-border bg-app-surface px-2 py-1 text-[11.5px]"
                        >
                          {data.categories
                            .filter((c) => c.type === row.type && !c.archived)
                            .map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                        </select>
                      )}
                    </td>
                    <td
                      className={`px-4 py-2 text-right font-semibold tabular-nums whitespace-nowrap ${
                        row.type === 'income' ? 'text-emerald-500' : 'text-rose-500'
                      }`}
                    >
                      {row.amount > 0 ? `${row.type === 'income' ? '+' : '−'} ${formatBRL(row.amount)}` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
