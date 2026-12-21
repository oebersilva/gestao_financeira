import Decimal from 'decimal.js';

// Configure high precision for financial math across all modules
Decimal.set({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP,
});

export type NumericInput = Decimal | number | string;

export function toDecimal(value: NumericInput | undefined | null): Decimal {
  if (value === undefined || value === null || value === '') {
    return new Decimal(0);
  }
  if (value instanceof Decimal) {
    return value;
  }
  const d = new Decimal(value);
  if (!d.isFinite()) {
    throw new Error(`Valor numérico inválido: ${String(value)}`);
  }
  return d;
}

export function roundMoney(value: NumericInput): number {
  return toDecimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
}

export function addMoney(a: NumericInput, b: NumericInput): Decimal {
  return toDecimal(a).plus(toDecimal(b));
}

export function subMoney(a: NumericInput, b: NumericInput): Decimal {
  return toDecimal(a).minus(toDecimal(b));
}

export function mulMoney(a: NumericInput, b: NumericInput): Decimal {
  return toDecimal(a).times(toDecimal(b));
}

export function divMoney(
  numerator: NumericInput,
  denominator: NumericInput,
  fallbackOnZero: NumericInput = 0,
): Decimal {
  const den = toDecimal(denominator);
  if (den.isZero()) {
    return toDecimal(fallbackOnZero);
  }
  return toDecimal(numerator).dividedBy(den);
}

export function sumMoney(values: ReadonlyArray<NumericInput>): Decimal {
  let acc = new Decimal(0);
  for (const v of values) {
    acc = acc.plus(toDecimal(v));
  }
  return acc;
}

const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const brlNoCentsFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function formatBRL(value: NumericInput, showCents = true): string {
  const num = roundMoney(value);
  return showCents ? brlFormatter.format(num) : brlNoCentsFormatter.format(num);
}

export function formatCompactBRL(value: NumericInput): string {
  const num = roundMoney(value);
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    return `${sign}R$ ${(abs / 1_000_000).toLocaleString('pt-BR', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 2,
    })}M`;
  }
  if (abs >= 1_000) {
    return `${sign}R$ ${(abs / 1_000).toLocaleString('pt-BR', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 1,
    })}k`;
  }
  return brlFormatter.format(num);
}

export function formatPercent(valuePct: NumericInput, decimals = 1): string {
  const num = toDecimal(valuePct).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP).toNumber();
  return `${num.toLocaleString('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}%`;
}

/**
 * Converte entradas monetárias brasileiras ("R$ 1.234,56", "1234,56", "1234.56", "-500,00")
 * para número com arredondamento monetário de 2 casas. Retorna null se inválido.
 */
export function parseBRLInput(raw: string): number | null {
  if (typeof raw !== 'string') return null;
  let cleaned = raw.replace(/\s+/g, '').replace(/R\$/gi, '').trim();
  if (!cleaned) return null;

  const isNegative = cleaned.startsWith('-') || cleaned.endsWith('-');
  cleaned = cleaned.replace(/[-+]/g, '');
  if (!cleaned) return null;

  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');

  let normalized = cleaned;
  if (hasComma && hasDot) {
    // O separador que aparece por último é o decimal
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (hasComma) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (hasDot) {
    // Se houver múltiplos pontos (ex: 1.000.000), são separadores de milhar
    const dotParts = cleaned.split('.');
    if (dotParts.length > 2) {
      normalized = cleaned.replace(/\./g, '');
    } else if (dotParts[1] && dotParts[1].length === 3 && dotParts[0].length >= 1) {
      // Caso ambíguo comum em pt-BR: "1.500" significa 1500
      normalized = cleaned.replace(/\./g, '');
    }
  }

  if (!/^\d+(\.\d+)?$/.test(normalized)) {
    return null;
  }

  try {
    const d = new Decimal(normalized);
    if (!d.isFinite()) return null;
    const signed = isNegative ? d.neg() : d;
    return signed.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
  } catch {
    return null;
  }
}

/**
 * Formata uma sequência de dígitos como moeda brasileira em centavos (estilo banco/fintech).
 * Ex.: "5" -> { value: 0.05, formatted: "0,05" }
 *      "500000" -> { value: 5000, formatted: "5.000,00" }
 *      "" -> { value: 0, formatted: "" }
 */
export function formatDigitsAsBRL(rawDigits: string): { value: number; formatted: string } {
  const digits = rawDigits.replace(/\D/g, '').slice(0, 14);
  if (!digits) return { value: 0, formatted: '' };
  const value = new Decimal(digits).dividedBy(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
  if (value === 0) return { value: 0, formatted: '' };
  return {
    value,
    formatted: value.toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }),
  };
}

/**
 * Formata um número monetário (valor absoluto) para exibição dentro de inputs pt-BR.
 */
export function formatNumberAsBRLInput(val: number): string {
  const abs = Math.abs(val);
  if (!Number.isFinite(abs) || abs === 0) return '';
  return abs.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export { Decimal };
