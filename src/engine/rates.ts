import { Decimal, toDecimal, type NumericInput } from './money';

export type RateUnit = 'daily_252' | 'daily_365' | 'monthly' | 'annual';

function periodsPerYear(unit: RateUnit, businessDaysPerYear = 252): Decimal {
  switch (unit) {
    case 'daily_252':
      return new Decimal(businessDaysPerYear);
    case 'daily_365':
      return new Decimal(365);
    case 'monthly':
      return new Decimal(12);
    case 'annual':
      return new Decimal(1);
  }
}

/**
 * Converte taxas de juros compostos entre periodicidades (ex.: mensal <-> anual <-> diária).
 * Aceita taxa zero (retorna 0) e taxas negativas válidas (> -1, ex.: -0.05 = -5%).
 */
export function convertRate(
  rate: NumericInput,
  fromUnit: RateUnit,
  toUnit: RateUnit,
  businessDaysPerYear = 252,
): Decimal {
  const r = toDecimal(rate);
  if (r.lte(-1)) {
    throw new Error('A taxa de juros deve ser maior que -100% (-1).');
  }
  if (r.isZero() || fromUnit === toUnit) {
    return r;
  }
  const fromPeriods = periodsPerYear(fromUnit, businessDaysPerYear);
  const toPeriods = periodsPerYear(toUnit, businessDaysPerYear);
  const exponent = fromPeriods.dividedBy(toPeriods);
  return new Decimal(1).plus(r).pow(exponent).minus(1);
}

/**
 * Equação de Fisher para rentabilidade real:
 * r_real = (1 + r_nominal) / (1 + inflação) - 1
 */
export function calculateRealRate(
  nominalRate: NumericInput,
  inflationRate: NumericInput,
): Decimal {
  const nom = toDecimal(nominalRate);
  const inf = toDecimal(inflationRate);
  if (nom.lte(-1)) {
    throw new Error('A taxa nominal deve ser maior que -100% (-1).');
  }
  if (inf.lte(-1)) {
    throw new Error('A taxa de inflação deve ser maior que -100% (-1).');
  }
  return new Decimal(1).plus(nom).dividedBy(new Decimal(1).plus(inf)).minus(1);
}

/**
 * Equação de Fisher inversa para taxa nominal:
 * r_nominal = (1 + r_real) * (1 + inflação) - 1
 */
export function calculateNominalRate(
  realRate: NumericInput,
  inflationRate: NumericInput,
): Decimal {
  const real = toDecimal(realRate);
  const inf = toDecimal(inflationRate);
  if (real.lte(-1)) {
    throw new Error('A taxa real deve ser maior que -100% (-1).');
  }
  if (inf.lte(-1)) {
    throw new Error('A taxa de inflação deve ser maior que -100% (-1).');
  }
  return new Decimal(1).plus(real).times(new Decimal(1).plus(inf)).minus(1);
}

/**
 * Converte taxa decimal (0.105) para percentual (10.5).
 */
export function rateToPercent(rate: NumericInput): number {
  return toDecimal(rate).times(100).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toNumber();
}

/**
 * Converte taxa percentual (10.5) para decimal (0.105).
 */
export function percentToRate(percent: NumericInput): number {
  return toDecimal(percent).dividedBy(100).toNumber();
}
