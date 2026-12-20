import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TransactionFormModal } from '@/modules/transactions/TransactionFormModal';
import { RecurrenceFormModal } from '@/modules/transactions/RecurrenceFormModal';

describe('Zustand v5 + React 19 selector stability', () => {
  it('renderiza TransactionFormModal sem erro de getSnapshot instável', () => {
    expect(() =>
      renderToString(
        createElement(TransactionFormModal, {
          open: true,
          onClose: () => {},
          defaultType: 'expense',
        }),
      ),
    ).not.toThrow();
  });

  it('renderiza RecurrenceFormModal sem erro de getSnapshot instável', () => {
    expect(() =>
      renderToString(
        createElement(RecurrenceFormModal, {
          open: true,
          onClose: () => {},
        }),
      ),
    ).not.toThrow();
  });
});
