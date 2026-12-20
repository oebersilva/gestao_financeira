import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from '@/domain/defaults';
import {
  autoDetectColumnMapping,
  computeTransactionImportHash,
  normalizeImportedRows,
  parseBrazilianDate,
} from '@/engine/importParser';

describe('engine/importParser', () => {
  it('interpreta datas brasileiras, ISO e serial do Excel', () => {
    expect(parseBrazilianDate('15/06/2026')).toBe('2026-06-15');
    expect(parseBrazilianDate('5/6/26')).toBe('2026-06-05');
    expect(parseBrazilianDate('2026-06-15')).toBe('2026-06-15');
    expect(parseBrazilianDate(46188)).toMatch(/^2026-06-/); // serial próximo a jun/2026
    expect(parseBrazilianDate('invalida')).toBeNull();
  });

  it('detecta colunas automaticamente em cabeçalhos brasileiros', () => {
    const map = autoDetectColumnMapping(['Data Lançamento', 'Descrição', 'Valor (R$)']);
    expect(map.dateColumn).toBe('Data Lançamento');
    expect(map.descriptionColumn).toBe('Descrição');
    expect(map.amountColumn).toBe('Valor (R$)');
  });

  it('identifica duplicidades contra o extrato existente e dentro do próprio arquivo', () => {
    const dupHash = computeTransactionImportHash('2026-06-10', 150, 'Supermercado', 'acc-1');
    const result = normalizeImportedRows({
      rows: [
        { Data: '10/06/2026', Descricao: 'Supermercado', Valor: '-150,00' },
        { Data: '12/06/2026', Descricao: 'Uber Centro', Valor: '-35,50' },
        { Data: '12/06/2026', Descricao: 'Uber Centro', Valor: '-35,50' },
      ],
      mapping: {
        dateColumn: 'Data',
        descriptionColumn: 'Descricao',
        amountColumn: 'Valor',
      },
      accountId: 'acc-1',
      existingTransactions: [
        {
          id: 'tx-exist',
          description: 'Supermercado',
          type: 'expense',
          status: 'paid',
          amount: 150,
          date: '2026-06-10',
          accountId: 'acc-1',
          categoryId: 'cat-exp-food',
          importHash: dupHash,
          createdAt: '2026-06-10T00:00:00.000Z',
          updatedAt: '2026-06-10T00:00:00.000Z',
        },
      ],
      categories: DEFAULT_CATEGORIES,
    });

    expect(result[0].isDuplicate).toBe(true);
    expect(result[0].duplicateReason).toContain('extrato');
    expect(result[1].isDuplicate).toBe(false);
    expect(result[1].suggestedCategoryId).toBe('cat-exp-transport');
    expect(result[2].isDuplicate).toBe(true);
    expect(result[2].duplicateReason).toContain('arquivo');
  });
});
