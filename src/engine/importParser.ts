import type { Category, Transaction } from '@/domain/types';
import { parseBRLInput, roundMoney } from './money';

export interface ImportColumnMapping {
  dateColumn: string;
  descriptionColumn: string;
  amountColumn: string;
  typeColumn?: string;
}

export interface NormalizedImportRow {
  rowIndex: number;
  date: string;
  description: string;
  type: 'income' | 'expense';
  amount: number;
  suggestedCategoryId: string;
  importHash: string;
  isDuplicate: boolean;
  duplicateReason?: string;
  rawError?: string;
}

/**
 * Gera hash determinístico para detecção de duplicidades em importações CSV/Excel.
 */
export function computeTransactionImportHash(
  date: string,
  amount: number,
  description: string,
  accountId: string,
): string {
  const normDesc = description
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
  const normAmt = roundMoney(Math.abs(amount)).toFixed(2);
  const raw = `${accountId}|${date}|${normAmt}|${normDesc}`;

  // FNV-1a 64-bit-ish compact deterministic hash (funciona em Node e Browser sem WebCrypto async)
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `imp_${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

/**
 * Converte datas heterogêneas de extratos brasileiros:
 * DD/MM/YYYY, DD/MM/YY, YYYY-MM-DD, serial numérico do Excel ou Date.
 */
export function parseBrazilianDate(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    const d = String(raw.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  // Serial numérico do Excel (época 1899-12-30)
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 20000 && raw < 80000) {
    const utcDays = Math.floor(raw - 25569);
    const date = new Date(utcDays * 86400 * 1000);
    const y = date.getUTCFullYear();
    const m = String(date.getUTCMonth() + 1).padStart(2, '0');
    const d = String(date.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  const str = String(raw).trim();
  if (!str) return null;

  // ISO YYYY-MM-DD
  const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  // Brasileiro DD/MM/YYYY ou DD/MM/YY (ou com hífen/ponto)
  const brMatch = str.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})/);
  if (brMatch) {
    let [, d, m, y] = brMatch;
    if (y.length === 2) y = `20${y}`;
    const mNum = Number(m);
    const dNum = Number(d);
    if (mNum >= 1 && mNum <= 12 && dNum >= 1 && dNum <= 31) {
      return `${y}-${String(mNum).padStart(2, '0')}-${String(dNum).padStart(2, '0')}`;
    }
  }

  return null;
}

function normalizeHeader(h: string): string {
  return h
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function autoDetectColumnMapping(headers: string[]): ImportColumnMapping {
  const find = (keywords: string[]): string => {
    for (const kw of keywords) {
      const hit = headers.find((h) => normalizeHeader(h).includes(kw));
      if (hit) return hit;
    }
    return '';
  };

  return {
    dateColumn: find(['data', 'date', 'dt', 'vencimento', 'lancamento']) || headers[0] || '',
    descriptionColumn:
      find(['descri', 'historico', 'memo', 'estabelecimento', 'titulo', 'nome', 'detalhe']) ||
      headers[1] ||
      '',
    amountColumn:
      find(['valor', 'amount', 'quantia', 'preco', 'total', 'vlr']) || headers[2] || '',
    typeColumn: find(['tipo', 'type', 'natureza', 'd/c', 'credito/debito']) || undefined,
  };
}

function suggestCategory(
  description: string,
  type: 'income' | 'expense',
  categories: ReadonlyArray<Category>,
): string {
  const text = normalizeHeader(description);
  const matching = categories.filter((c) => c.type === type && !c.archived);

  const keywordMap: Array<{ words: string[]; catId: string }> =
    type === 'income'
      ? [
          { words: ['salario', 'pagamento', 'holerite'], catId: 'cat-inc-salary' },
          { words: ['pro-labore', 'prolabore'], catId: 'cat-inc-prolabore' },
          { words: ['dividendo', 'rendimento', 'jcp', 'fii', 'selic'], catId: 'cat-inc-yield' },
          { words: ['consultoria', 'servico', 'nf', 'cliente'], catId: 'cat-inc-service' },
        ]
      : [
          { words: ['aluguel', 'condominio', 'iptu', 'energia', 'agua', 'internet'], catId: 'cat-exp-housing' },
          { words: ['mercado', 'supermercado', 'ifood', 'restaurante', 'padaria', 'cafe'], catId: 'cat-exp-food' },
          { words: ['uber', '99', 'combustivel', 'posto', 'estacionamento', 'pedagio'], catId: 'cat-exp-transport' },
          { words: ['farmacia', 'drogaria', 'medico', 'clinica', 'saude', 'plano'], catId: 'cat-exp-health' },
          { words: ['curso', 'escola', 'faculdade', 'livro', 'udemy'], catId: 'cat-exp-education' },
          { words: ['netflix', 'spotify', 'amazon', 'assinatura', 'icloud'], catId: 'cat-exp-subscriptions' },
          { words: ['imposto', 'darf', 'das', 'inss', 'irpf'], catId: 'cat-exp-taxes' },
          { words: ['emprestimo', 'financiamento', 'parcela', 'juros'], catId: 'cat-exp-loans' },
          { words: ['cinema', 'viagem', 'hotel', 'lazer', 'show'], catId: 'cat-exp-leisure' },
        ];

  for (const rule of keywordMap) {
    if (rule.words.some((w) => text.includes(w))) {
      if (matching.some((c) => c.id === rule.catId)) return rule.catId;
    }
  }

  return matching[matching.length - 1]?.id ?? (type === 'income' ? 'cat-inc-other' : 'cat-exp-other');
}

export function normalizeImportedRows(input: {
  rows: ReadonlyArray<Record<string, unknown>>;
  mapping: ImportColumnMapping;
  accountId: string;
  existingTransactions: ReadonlyArray<Transaction>;
  categories: ReadonlyArray<Category>;
}): NormalizedImportRow[] {
  const existingHashes = new Set<string>();
  const existingKeySet = new Set<string>();

  for (const tx of input.existingTransactions) {
    if (tx.importHash) existingHashes.add(tx.importHash);
    existingKeySet.add(
      computeTransactionImportHash(tx.date, tx.amount, tx.description, tx.accountId),
    );
  }

  const seenInBatch = new Set<string>();
  const normalized: NormalizedImportRow[] = [];

  input.rows.forEach((row, idx) => {
    const rawDate = row[input.mapping.dateColumn];
    const rawDesc = row[input.mapping.descriptionColumn];
    const rawAmt = row[input.mapping.amountColumn];
    const rawType = input.mapping.typeColumn ? row[input.mapping.typeColumn] : undefined;

    const date = parseBrazilianDate(rawDate);
    const description = String(rawDesc ?? '').trim();
    const numericAmt =
      typeof rawAmt === 'number'
        ? roundMoney(rawAmt)
        : parseBRLInput(String(rawAmt ?? ''));

    if (!date || !description || numericAmt === null || numericAmt === 0) {
      normalized.push({
        rowIndex: idx + 1,
        date: date ?? '',
        description: description || '(linha vazia)',
        type: 'expense',
        amount: 0,
        suggestedCategoryId: 'cat-exp-other',
        importHash: '',
        isDuplicate: false,
        rawError: 'Data, descrição ou valor inválido.',
      });
      return;
    }

    let type: 'income' | 'expense' = numericAmt >= 0 ? 'income' : 'expense';
    if (rawType !== undefined && String(rawType).trim() !== '') {
      const t = normalizeHeader(String(rawType));
      if (t.startsWith('d') || t.includes('saida') || t.includes('desp')) {
        type = 'expense';
      } else if (t.startsWith('c') || t.includes('entrad') || t.includes('receit')) {
        type = 'income';
      }
    }

    const amount = roundMoney(Math.abs(numericAmt));
    const importHash = computeTransactionImportHash(date, amount, description, input.accountId);

    let isDuplicate = false;
    let duplicateReason: string | undefined;

    if (existingHashes.has(importHash) || existingKeySet.has(importHash)) {
      isDuplicate = true;
      duplicateReason = 'Já existe no seu extrato';
    } else if (seenInBatch.has(importHash)) {
      isDuplicate = true;
      duplicateReason = 'Repetido neste arquivo';
    }
    seenInBatch.add(importHash);

    normalized.push({
      rowIndex: idx + 1,
      date,
      description,
      type,
      amount,
      suggestedCategoryId: suggestCategory(description, type, input.categories),
      importHash,
      isDuplicate,
      duplicateReason,
    });
  });

  return normalized;
}
