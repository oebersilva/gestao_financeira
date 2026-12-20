import { describe, expect, it } from 'vitest';
import {
  addMoney,
  divMoney,
  formatBRL,
  formatCompactBRL,
  formatPercent,
  mulMoney,
  parseBRLInput,
  roundMoney,
  subMoney,
  sumMoney,
} from '@/engine/money';

describe('engine/money', () => {
  it('evita erro de ponto flutuante clássico (0.1 + 0.2 === 0.3)', () => {
    expect(roundMoney(addMoney(0.1, 0.2))).toBe(0.3);
    expect(roundMoney(subMoney(10.0, 9.9))).toBe(0.1);
    expect(roundMoney(mulMoney(19.99, 3))).toBe(59.97);
    expect(roundMoney(sumMoney([0.1, 0.2, 0.3, 0.4]))).toBe(1.0);
  });

  it('trata divisão por zero com fallback explícito sem gerar NaN/Infinity', () => {
    expect(roundMoney(divMoney(1000, 0))).toBe(0);
    expect(roundMoney(divMoney(1000, 0, -1))).toBe(-1);
    expect(roundMoney(divMoney(1000, 4))).toBe(250);
  });

  it('interpreta corretamente entradas monetárias brasileiras', () => {
    expect(parseBRLInput('R$ 1.234,56')).toBe(1234.56);
    expect(parseBRLInput('1.500')).toBe(1500);
    expect(parseBRLInput('1234,5')).toBe(1234.5);
    expect(parseBRLInput('1234.56')).toBe(1234.56);
    expect(parseBRLInput('-500,25')).toBe(-500.25);
    expect(parseBRLInput('-850,50')).toBe(-850.5);
    expect(parseBRLInput('-1.200,00')).toBe(-1200);
    expect(parseBRLInput('-R$ 500')).toBe(-500);
    expect(parseBRLInput('1.000.000,99')).toBe(1000000.99);
    expect(parseBRLInput('')).toBeNull();
    expect(parseBRLInput('abc')).toBeNull();
  });

  it('formata BRL e percentuais de maneira consistente', () => {
    expect(formatBRL(1234.56)).toContain('1.234,56');
    expect(formatCompactBRL(1_500_000)).toContain('1,5M');
    expect(formatCompactBRL(42_300)).toContain('42,3k');
    expect(formatPercent(25.45, 1)).toBe('25,5%');
  });
});
