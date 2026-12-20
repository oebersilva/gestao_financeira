import { Decimal, toDecimal, type NumericInput } from './money';

export interface TvmParams {
  n?: NumericInput;
  i?: NumericInput; // taxa por período em DECIMAL (ex.: 0.01 = 1% a.m.)
  pv?: NumericInput;
  pmt?: NumericInput;
  fv?: NumericInput;
  begin?: boolean;
}

export interface CashFlowEntry {
  amount: number;
  count: number; // Nj (>= 1)
}

/**
 * Avalia a equação fundamental TVM da HP12C:
 * PV*(1+i)^n + PMT*(1 + i*b)*((1+i)^n - 1)/i + FV = 0
 * Quando i === 0: PV + PMT*n + FV = 0
 */
export function evaluateTvmEquation(
  n: Decimal,
  i: Decimal,
  pv: Decimal,
  pmt: Decimal,
  fv: Decimal,
  begin: boolean,
): Decimal {
  if (i.isZero()) {
    return pv.plus(pmt.times(n)).plus(fv);
  }
  const factor = new Decimal(1).plus(i).pow(n);
  const b = begin ? new Decimal(1).plus(i) : new Decimal(1);
  return pv.times(factor).plus(pmt.times(b).times(factor.minus(1)).dividedBy(i)).plus(fv);
}

/**
 * Resolve o Valor Futuro (FV) pela convenção de sinais HP12C.
 */
export function solveFV(params: Required<Omit<TvmParams, 'fv'>>): Decimal {
  const n = toDecimal(params.n);
  const i = toDecimal(params.i);
  const pv = toDecimal(params.pv);
  const pmt = toDecimal(params.pmt);

  if (n.isZero()) {
    return pv.neg();
  }
  if (i.isZero()) {
    return pv.plus(pmt.times(n)).neg();
  }
  if (i.lte(-1)) {
    throw new Error('A taxa por período deve ser maior que -100%.');
  }
  const factor = new Decimal(1).plus(i).pow(n);
  const b = params.begin ? new Decimal(1).plus(i) : new Decimal(1);
  return pv.times(factor).plus(pmt.times(b).times(factor.minus(1)).dividedBy(i)).neg();
}

/**
 * Resolve o Valor Presente (PV) pela convenção de sinais HP12C.
 */
export function solvePV(params: Required<Omit<TvmParams, 'pv'>>): Decimal {
  const n = toDecimal(params.n);
  const i = toDecimal(params.i);
  const pmt = toDecimal(params.pmt);
  const fv = toDecimal(params.fv);

  if (n.isZero()) {
    return fv.neg();
  }
  if (i.isZero()) {
    return pmt.times(n).plus(fv).neg();
  }
  if (i.lte(-1)) {
    throw new Error('A taxa por período deve ser maior que -100%.');
  }
  const factor = new Decimal(1).plus(i).pow(n);
  const b = params.begin ? new Decimal(1).plus(i) : new Decimal(1);
  return pmt.times(b).times(factor.minus(1)).dividedBy(i).plus(fv).dividedBy(factor).neg();
}

/**
 * Resolve o Pagamento Periódico (PMT) pela convenção de sinais HP12C.
 */
export function solvePMT(params: Required<Omit<TvmParams, 'pmt'>>): Decimal {
  const n = toDecimal(params.n);
  const i = toDecimal(params.i);
  const pv = toDecimal(params.pv);
  const fv = toDecimal(params.fv);

  if (n.isZero()) {
    throw new Error('O número de períodos (n) não pode ser zero para calcular PMT.');
  }
  if (i.isZero()) {
    return pv.plus(fv).neg().dividedBy(n);
  }
  if (i.lte(-1)) {
    throw new Error('A taxa por período deve ser maior que -100%.');
  }
  const factor = new Decimal(1).plus(i).pow(n);
  const b = params.begin ? new Decimal(1).plus(i) : new Decimal(1);
  const numerator = pv.times(factor).plus(fv).neg();
  const denominator = b.times(factor.minus(1)).dividedBy(i);
  return numerator.dividedBy(denominator);
}

/**
 * Resolve o número exato de períodos (n), podendo ser fracionário.
 */
export function solveNExact(params: Required<Omit<TvmParams, 'n'>>): Decimal {
  const i = toDecimal(params.i);
  const pv = toDecimal(params.pv);
  const pmt = toDecimal(params.pmt);
  const fv = toDecimal(params.fv);

  if (i.lte(-1)) {
    throw new Error('A taxa por período deve ser maior que -100%.');
  }
  if (i.isZero()) {
    if (pmt.isZero()) {
      if (pv.plus(fv).isZero()) return new Decimal(0);
      throw new Error('Com taxa zero e PMT zero, não é possível calcular o prazo.');
    }
    const n = pv.plus(fv).neg().dividedBy(pmt);
    if (n.lt(0)) throw new Error('Fluxo sem solução positiva para n.');
    return n;
  }

  const b = params.begin ? new Decimal(1).plus(i) : new Decimal(1);
  const pmtEff = pmt.times(b).dividedBy(i);
  const numerator = pmtEff.minus(fv);
  const denominator = pmtEff.plus(pv);

  if (denominator.isZero()) {
    throw new Error('Sem solução real para n com esses parâmetros.');
  }
  const ratio = numerator.dividedBy(denominator);
  if (ratio.lte(0)) {
    throw new Error('Sinais incompatíveis para calcular n (verifique PV, PMT e FV).');
  }
  const n = ratio.ln().dividedBy(new Decimal(1).plus(i).ln());
  if (!n.isFinite() || n.lt(0)) {
    throw new Error('Prazo resultante inválido ou negativo.');
  }
  return n;
}

/**
 * Na HP12C física, o cálculo de n arredonda sempre para o próximo inteiro acima
 * (se a parte fracionária for > 0,00001).
 */
export function solveNHp12c(params: Required<Omit<TvmParams, 'n'>>): Decimal {
  const exact = solveNExact(params);
  const floored = exact.floor();
  if (exact.minus(floored).gt(new Decimal('0.00001'))) {
    return floored.plus(1);
  }
  return floored;
}

/**
 * Resolve a taxa por período (i em decimal) usando solver híbrido:
 * Newton-Raphson com fallback seguro por bissecção.
 */
export function solveI(params: Required<Omit<TvmParams, 'i'>>): Decimal {
  const n = toDecimal(params.n);
  const pv = toDecimal(params.pv);
  const pmt = toDecimal(params.pmt);
  const fv = toDecimal(params.fv);
  const begin = params.begin;

  if (n.lte(0)) {
    throw new Error('O número de períodos (n) deve ser maior que zero para calcular a taxa.');
  }

  // Caso analítico simples: PMT === 0
  if (pmt.isZero()) {
    if (pv.isZero() || fv.isZero()) {
      throw new Error('Informe PV e FV com sinais opostos para calcular a taxa.');
    }
    const ratio = fv.neg().dividedBy(pv);
    if (ratio.lte(0)) {
      throw new Error('PV e FV precisam ter sinais opostos (entrada vs. saída).');
    }
    return ratio.pow(new Decimal(1).dividedBy(n)).minus(1);
  }

  const f = (r: number): number => {
    if (Math.abs(r) < 1e-12) {
      return pv.toNumber() + pmt.toNumber() * n.toNumber() + fv.toNumber();
    }
    const factor = Math.pow(1 + r, n.toNumber());
    const b = begin ? 1 + r : 1;
    return pv.toNumber() * factor + pmt.toNumber() * b * ((factor - 1) / r) + fv.toNumber();
  };

  // Se i === 0 já satisfaz a equação
  if (Math.abs(f(0)) < 1e-9) {
    return new Decimal(0);
  }

  // 1. Tentativa rápida por Newton-Raphson (diferença central)
  let guess = 0.01;
  for (let iter = 0; iter < 50; iter += 1) {
    const val = f(guess);
    if (Number.isFinite(val) && Math.abs(val) < 1e-10) {
      return new Decimal(guess);
    }
    const h = Math.max(1e-7, Math.abs(guess) * 1e-6);
    const deriv = (f(guess + h) - f(guess - h)) / (2 * h);
    if (!Number.isFinite(deriv) || Math.abs(deriv) < 1e-14) break;
    const next = guess - val / deriv;
    if (!Number.isFinite(next) || next <= -0.9999 || next > 20) break;
    if (Math.abs(next - guess) < 1e-12) {
      return new Decimal(next);
    }
    guess = next;
  }

  // 2. Fallback garantido: varredura para encontrar troca de sinal + bissecção
  const grid = [
    -0.95, -0.75, -0.5, -0.25, -0.1, -0.05, -0.01, -0.001, 0,
    0.0001, 0.001, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1.0, 2.0, 5.0, 10.0,
  ];
  let lo: number | null = null;
  let hi: number | null = null;
  for (let idx = 0; idx < grid.length - 1; idx += 1) {
    const fa = f(grid[idx]);
    const fb = f(grid[idx + 1]);
    if (!Number.isFinite(fa) || !Number.isFinite(fb)) continue;
    if (Math.abs(fa) < 1e-10) return new Decimal(grid[idx]);
    if (Math.abs(fb) < 1e-10) return new Decimal(grid[idx + 1]);
    if (fa * fb < 0) {
      lo = grid[idx];
      hi = grid[idx + 1];
      break;
    }
  }

  if (lo === null || hi === null) {
    throw new Error('Não existe taxa real convergente para este fluxo (verifique sinais).');
  }

  let flo = f(lo);
  let mid = lo;
  for (let iter = 0; iter < 120; iter += 1) {
    mid = (lo + hi) / 2;
    const fmid = f(mid);
    if (!Number.isFinite(fmid)) break;
    if (Math.abs(fmid) < 1e-10 || Math.abs(hi - lo) < 1e-13) {
      return new Decimal(mid);
    }
    if (flo * fmid <= 0) {
      hi = mid;
    } else {
      lo = mid;
      flo = fmid;
    }
  }
  return new Decimal(mid);
}

/**
 * Calcula o Valor Presente Líquido (NPV / VPL) para CF0 e grupos (CFj, Nj).
 */
export function calculateNPV(
  rateDecimal: NumericInput,
  cf0: NumericInput,
  cashFlows: ReadonlyArray<CashFlowEntry>,
): Decimal {
  const r = toDecimal(rateDecimal);
  if (r.lte(-1)) {
    throw new Error('A taxa de desconto deve ser maior que -100%.');
  }
  let npv = toDecimal(cf0);
  let t = 0;
  const onePlusR = new Decimal(1).plus(r);

  for (const entry of cashFlows) {
    const cf = toDecimal(entry.amount);
    const count = Math.max(0, Math.floor(entry.count));
    for (let k = 0; k < count; k += 1) {
      t += 1;
      if (r.isZero()) {
        npv = npv.plus(cf);
      } else {
        npv = npv.plus(cf.dividedBy(onePlusR.pow(t)));
      }
    }
  }

  return npv;
}

/**
 * Calcula a Taxa Interna de Retorno (IRR / TIR) em decimal por período.
 */
export function calculateIRR(
  cf0: NumericInput,
  cashFlows: ReadonlyArray<CashFlowEntry>,
): Decimal {
  const expanded: number[] = [toDecimal(cf0).toNumber()];
  for (const entry of cashFlows) {
    const count = Math.max(0, Math.floor(entry.count));
    for (let k = 0; k < count; k += 1) {
      expanded.push(toDecimal(entry.amount).toNumber());
    }
  }

  if (expanded.length < 2) {
    throw new Error('Adicione ao menos um fluxo de caixa além de CF0.');
  }

  const hasPos = expanded.some((v) => v > 0);
  const hasNeg = expanded.some((v) => v < 0);
  if (!hasPos || !hasNeg) {
    throw new Error('Para calcular TIR é necessário ao menos um valor positivo e um negativo.');
  }

  const f = (r: number): number => {
    let total = 0;
    for (let t = 0; t < expanded.length; t += 1) {
      total += expanded[t] / Math.pow(1 + r, t);
    }
    return total;
  };

  const grid = [
    -0.95, -0.8, -0.5, -0.3, -0.15, -0.05, -0.01, 0,
    0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.35, 0.5, 0.8, 1.2, 2.0, 4.0, 8.0,
  ];
  let lo: number | null = null;
  let hi: number | null = null;
  for (let idx = 0; idx < grid.length - 1; idx += 1) {
    const fa = f(grid[idx]);
    const fb = f(grid[idx + 1]);
    if (!Number.isFinite(fa) || !Number.isFinite(fb)) continue;
    if (Math.abs(fa) < 1e-10) return new Decimal(grid[idx]);
    if (Math.abs(fb) < 1e-10) return new Decimal(grid[idx + 1]);
    if (fa * fb < 0) {
      lo = grid[idx];
      hi = grid[idx + 1];
      break;
    }
  }

  if (lo === null || hi === null) {
    throw new Error('Não foi possível convergir a TIR para estes fluxos.');
  }

  let flo = f(lo);
  let mid = lo;
  for (let iter = 0; iter < 120; iter += 1) {
    mid = (lo + hi) / 2;
    const fmid = f(mid);
    if (!Number.isFinite(fmid)) break;
    if (Math.abs(fmid) < 1e-10 || Math.abs(hi - lo) < 1e-13) {
      return new Decimal(mid);
    }
    if (flo * fmid <= 0) {
      hi = mid;
    } else {
      lo = mid;
      flo = fmid;
    }
  }
  return new Decimal(mid);
}

/**
 * Executa a função AMORT da HP12C para `periods` parcelas a partir de PV.
 * Retorna { interest, principal, balance } seguindo exatamente a convenção de sinais HP12C.
 */
export function calculateHp12cAmortization(params: {
  pv: NumericInput;
  i: NumericInput; // decimal por período
  pmt: NumericInput;
  periods: number;
  begin?: boolean;
}): { interest: Decimal; principal: Decimal; balance: Decimal } {
  const periods = Math.max(0, Math.floor(params.periods));
  const rate = toDecimal(params.i);
  const pmt = toDecimal(params.pmt);
  let bal = toDecimal(params.pv);
  let totalInterest = new Decimal(0);
  let totalPrincipal = new Decimal(0);

  for (let k = 1; k <= periods; k += 1) {
    const interest = params.begin && k === 1 ? new Decimal(0) : bal.times(rate).neg();
    const principal = pmt.minus(interest);
    totalInterest = totalInterest.plus(interest);
    totalPrincipal = totalPrincipal.plus(principal);
    bal = bal.plus(principal);
  }

  return {
    interest: totalInterest,
    principal: totalPrincipal,
    balance: bal,
  };
}
