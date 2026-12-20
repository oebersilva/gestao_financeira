import { Decimal, toDecimal } from './money';
import {
  calculateHp12cAmortization,
  calculateIRR,
  calculateNPV,
  solveFV,
  solveI,
  solveNHp12c,
  solvePMT,
  solvePV,
  type CashFlowEntry,
} from './tvm';

export type Hp12cPrefix = 'none' | 'f' | 'g' | 'sto' | 'rcl' | 'f_fix';
export type Hp12cStoOp = 'none' | '+' | '-' | '*' | '/';
export type Hp12cDateMode = 'D.MY' | 'M.DY';

export interface Hp12cHistoryEntry {
  key: string;
  display: string;
}

export interface Hp12cState {
  // Pilha RPN de 4 níveis (X é o visor)
  x: number;
  y: number;
  z: number;
  t: number;
  lastX: number;

  // Digitação / stack lift fiel à HP12C
  entry: string | null;
  eexMode: boolean;
  eexSign: 1 | -1;
  eexExp: string;
  stackLiftEnabled: boolean;

  // Modos e prefixos
  prefix: Hp12cPrefix;
  stoOp: Hp12cStoOp;
  beginMode: boolean;
  dateMode: Hp12cDateMode;
  displayDecimals: number; // f 0..9 (padrão 2)
  error: string | null;

  // Registradores financeiros (TVM)
  n: number;
  i: number;   // em % ao período (ex.: 1.5 = 1,5%)
  pv: number;
  pmt: number;
  fv: number;
  /** Quando true, a última tecla pressionada foi TVM -> próxima tecla TVM calcula */
  lastWasEntry: boolean;

  // Fluxos de caixa (CFo, CFj, Nj)
  cf0: number;
  cashFlows: CashFlowEntry[];

  // 20 memórias (R0..R9 e R.0..R.9)
  memories: Record<string, number>;

  // Estatística (Σ+)
  stats: Array<{ x: number; y: number }>;

  // Fita de operações
  history: Hp12cHistoryEntry[];
}

export type Hp12cKeyId =
  | 'N' | 'I' | 'PV' | 'PMT' | 'FV' | 'CHS' | '7' | '8' | '9' | 'DIV'
  | 'YX' | 'INV' | 'PCTT' | 'DPCT' | 'PCT' | 'EEX' | '4' | '5' | '6' | 'MUL'
  | 'RS' | 'SST' | 'RDOWN' | 'XYY' | 'CLX' | 'ENTER' | '1' | '2' | '3' | 'SUB'
  | 'ON' | 'F' | 'G' | 'STO' | 'RCL' | '0' | 'DOT' | 'SIGMA' | 'ADD';

export interface Hp12cTvmTransfer {
  n?: number;
  iMonthlyPct?: number;
  pv?: number;
  pmt?: number;
  fv?: number;
  begin?: boolean;
}

export function createInitialHp12cState(): Hp12cState {
  return {
    x: 0,
    y: 0,
    z: 0,
    t: 0,
    lastX: 0,
    entry: null,
    eexMode: false,
    eexSign: 1,
    eexExp: '',
    stackLiftEnabled: false,
    prefix: 'none',
    stoOp: 'none',
    beginMode: false,
    dateMode: 'D.MY',
    displayDecimals: 2,
    error: null,
    n: 0,
    i: 0,
    pv: 0,
    pmt: 0,
    fv: 0,
    lastWasEntry: false,
    cf0: 0,
    cashFlows: [],
    memories: {},
    stats: [],
    history: [],
  };
}

function cleanZero(num: number): number {
  if (!Number.isFinite(num)) return 0;
  return Object.is(num, -0) || Math.abs(num) < 1e-12 ? 0 : num;
}

function parseEntryValue(state: Hp12cState): number {
  if (state.entry === null) return state.x;
  const base = Number(state.entry);
  if (!Number.isFinite(base)) return 0;
  if (state.eexMode && state.eexExp.length > 0) {
    const exp = Number(state.eexExp) * state.eexSign;
    return cleanZero(base * Math.pow(10, exp));
  }
  return cleanZero(base);
}

function finalizeEntry(state: Hp12cState): Hp12cState {
  if (state.entry === null) return state;
  return {
    ...state,
    x: parseEntryValue(state),
    entry: null,
    eexMode: false,
    eexSign: 1,
    eexExp: '',
  };
}

function pushStack(state: Hp12cState, value: number): Hp12cState {
  return {
    ...state,
    t: state.z,
    z: state.y,
    y: state.x,
    x: cleanZero(value),
  };
}

function popStackWithResult(state: Hp12cState, result: number, saveLastX = true): Hp12cState {
  return {
    ...state,
    lastX: saveLastX ? state.x : state.lastX,
    x: cleanZero(result),
    y: state.z,
    z: state.t,
    // T permanece duplicado na pilha HP12C
    stackLiftEnabled: true,
    lastWasEntry: true,
  };
}

function appendHistory(state: Hp12cState, key: string): Hp12cState {
  const disp = formatHp12cDisplay(state);
  const next = [{ key, display: disp }, ...state.history].slice(0, 30);
  return { ...state, history: next };
}

function parseHp12cDate(encoded: number, mode: Hp12cDateMode): Date | null {
  if (!Number.isFinite(encoded) || encoded <= 0) return null;
  const intPart = Math.floor(encoded);
  const fracStr = (encoded - intPart).toFixed(6).slice(2); // MMYYYY ou DDYYYY
  const first = Number(fracStr.slice(0, 2));
  const year = Number(fracStr.slice(2, 6));
  const day = mode === 'D.MY' ? intPart : first;
  const month = mode === 'D.MY' ? first : intPart;
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1900 || year > 2200) {
    return null;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return d;
}

function encodeHp12cDate(date: Date, mode: Hp12cDateMode): number {
  const d = date.getUTCDate();
  const m = date.getUTCMonth() + 1;
  const y = date.getUTCFullYear();
  const mm = String(m).padStart(2, '0');
  const dd = String(d).padStart(2, '0');
  return mode === 'D.MY' ? Number(`${d}.${mm}${y}`) : Number(`${m}.${dd}${y}`);
}

function factorial(n: number): number {
  if (n < 0 || !Number.isInteger(n) || n > 69) {
    throw new Error('Error 0');
  }
  let res = 1;
  for (let k = 2; k <= n; k += 1) res *= k;
  return res;
}

function mapDigitKey(key: Hp12cKeyId): string | null {
  if (['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'].includes(key)) {
    return key;
  }
  return null;
}

/**
 * Formata o valor exibido no LCD da HP12C (ex.: "1.234,56" ou "0.00").
 */
export function formatHp12cDisplay(state: Hp12cState): string {
  if (state.error) return state.error;
  if (state.entry !== null) {
    if (state.eexMode) {
      const sign = state.eexSign < 0 ? '-' : ' ';
      return `${state.entry} E${sign}${state.eexExp.padStart(2, '0')}`;
    }
    return state.entry;
  }
  const val = cleanZero(state.x);
  if (Math.abs(val) >= 1e10 || (val !== 0 && Math.abs(val) < 1e-7)) {
    return val.toExponential(Math.min(5, state.displayDecimals));
  }
  return val.toLocaleString('pt-BR', {
    minimumFractionDigits: state.displayDecimals,
    maximumFractionDigits: state.displayDecimals,
  });
}

/**
 * Carrega parâmetros vindos do Simulador Genérico diretamente nos registradores TVM da HP12C.
 */
export function loadTvmIntoHp12c(
  state: Hp12cState,
  payload: Hp12cTvmTransfer,
): Hp12cState {
  const next: Hp12cState = {
    ...state,
    entry: null,
    eexMode: false,
    prefix: 'none',
    stoOp: 'none',
    error: null,
    n: payload.n !== undefined ? cleanZero(payload.n) : state.n,
    i: payload.iMonthlyPct !== undefined ? cleanZero(payload.iMonthlyPct) : state.i,
    pv: payload.pv !== undefined ? cleanZero(payload.pv) : state.pv,
    pmt: payload.pmt !== undefined ? cleanZero(payload.pmt) : state.pmt,
    fv: payload.fv !== undefined ? cleanZero(payload.fv) : state.fv,
    beginMode: payload.begin !== undefined ? payload.begin : state.beginMode,
    x: payload.fv !== undefined ? cleanZero(payload.fv) : state.x,
    stackLiftEnabled: true,
    lastWasEntry: false,
  };
  return appendHistory(next, 'SIM→HP12C');
}

/**
 * Máquina de estados imutável da HP12C virtual.
 */
export function pressHp12cKey(prev: Hp12cState, key: Hp12cKeyId): Hp12cState {
  // Se houver erro no LCD, qualquer tecla limpa o erro (comportamento HP12C real)
  if (prev.error) {
    return { ...prev, error: null, prefix: 'none', stoOp: 'none' };
  }

  // ON limpa estado de erro/prefixos e reseta se pressionado com f/g
  if (key === 'ON') {
    if (prev.prefix === 'f' || prev.prefix === 'g') {
      return createInitialHp12cState();
    }
    return { ...prev, entry: null, eexMode: false, prefix: 'none', stoOp: 'none', error: null };
  }

  // Prefixos f e g
  if (key === 'F') {
    return { ...prev, prefix: prev.prefix === 'f' ? 'none' : 'f', stoOp: 'none' };
  }
  if (key === 'G') {
    return { ...prev, prefix: prev.prefix === 'g' ? 'none' : 'g', stoOp: 'none' };
  }

  const digit = mapDigitKey(key);

  // Tratamento STO / RCL
  if (prev.prefix === 'sto') {
    if (key === 'ADD') return { ...prev, stoOp: '+' };
    if (key === 'SUB') return { ...prev, stoOp: '-' };
    if (key === 'MUL') return { ...prev, stoOp: '*' };
    if (key === 'DIV') return { ...prev, stoOp: '/' };
    if (key === 'N' || key === 'I' || key === 'PV' || key === 'PMT' || key === 'FV') {
      const s = finalizeEntry(prev);
      const val = s.x;
      const map = { N: 'n', I: 'i', PV: 'pv', PMT: 'pmt', FV: 'fv' } as const;
      return appendHistory(
        { ...s, [map[key]]: val, prefix: 'none', stoOp: 'none', stackLiftEnabled: true, lastWasEntry: false },
        `STO ${key}`,
      );
    }
    if (digit !== null) {
      const s = finalizeEntry(prev);
      const cur = s.memories[digit] ?? 0;
      let nextVal = s.x;
      if (prev.stoOp === '+') nextVal = cur + s.x;
      else if (prev.stoOp === '-') nextVal = cur - s.x;
      else if (prev.stoOp === '*') nextVal = cur * s.x;
      else if (prev.stoOp === '/') {
        if (s.x === 0) return { ...s, error: 'Error 0', prefix: 'none', stoOp: 'none' };
        nextVal = cur / s.x;
      }
      return appendHistory(
        {
          ...s,
          memories: { ...s.memories, [digit]: cleanZero(nextVal) },
          prefix: 'none',
          stoOp: 'none',
          stackLiftEnabled: true,
          lastWasEntry: false,
        },
        `STO${prev.stoOp !== 'none' ? prev.stoOp : ''} ${digit}`,
      );
    }
    return { ...prev, prefix: 'none', stoOp: 'none' };
  }

  if (prev.prefix === 'rcl') {
    const s = finalizeEntry(prev);
    if (key === 'N' || key === 'I' || key === 'PV' || key === 'PMT' || key === 'FV') {
      const map = { N: s.n, I: s.i, PV: s.pv, PMT: s.pmt, FV: s.fv };
      const lifted = s.stackLiftEnabled ? pushStack(s, map[key]) : { ...s, x: map[key] };
      return appendHistory(
        { ...lifted, prefix: 'none', stackLiftEnabled: true, lastWasEntry: false },
        `RCL ${key}`,
      );
    }
    if (digit !== null) {
      const val = s.memories[digit] ?? 0;
      const lifted = s.stackLiftEnabled ? pushStack(s, val) : { ...s, x: val };
      return appendHistory(
        { ...lifted, prefix: 'none', stackLiftEnabled: true, lastWasEntry: false },
        `RCL ${digit}`,
      );
    }
    return { ...s, prefix: 'none' };
  }

  // Prefixo F (funções laranja)
  if (prev.prefix === 'f') {
    const s = finalizeEntry({ ...prev, prefix: 'none' });
    if (digit !== null) {
      return { ...s, displayDecimals: Number(digit), stackLiftEnabled: true };
    }
    try {
      switch (key) {
        case 'CLX': {
          // f REG — limpa registradores, pilha e memórias
          return appendHistory(
            {
              ...createInitialHp12cState(),
              displayDecimals: s.displayDecimals,
              beginMode: s.beginMode,
              dateMode: s.dateMode,
              history: s.history,
            },
            'f REG',
          );
        }
        case 'XYY': {
          // f FIN — limpa registradores financeiros TVM
          return appendHistory({ ...s, n: 0, i: 0, pv: 0, pmt: 0, fv: 0, lastWasEntry: false }, 'f FIN');
        }
        case 'SST': {
          // f Σ — limpa estatística
          return appendHistory({ ...s, stats: [] }, 'f Σ');
        }
        case 'PV': {
          // f NPV (VPL)
          const npv = calculateNPV(s.i / 100, s.cf0, s.cashFlows).toNumber();
          return appendHistory(
            { ...pushStack(s, npv), stackLiftEnabled: true, lastWasEntry: false },
            'f NPV',
          );
        }
        case 'FV': {
          // f IRR (TIR em % a.p.)
          const irrPct = calculateIRR(s.cf0, s.cashFlows).times(100).toNumber();
          return appendHistory(
            { ...pushStack(s, irrPct), i: cleanZero(irrPct), stackLiftEnabled: true, lastWasEntry: false },
            'f IRR',
          );
        }
        case 'N': {
          // f AMORT (amortiza X períodos)
          const periods = Math.max(0, Math.floor(s.x));
          const res = calculateHp12cAmortization({
            pv: s.pv,
            i: s.i / 100,
            pmt: s.pmt,
            periods,
            begin: s.beginMode,
          });
          return appendHistory(
            {
              ...s,
              pv: cleanZero(res.balance.toNumber()),
              x: cleanZero(res.interest.toNumber()),
              y: cleanZero(res.principal.toNumber()),
              stackLiftEnabled: true,
              lastWasEntry: false,
            },
            `f AMORT (${periods})`,
          );
        }
        case 'I': {
          // f INT (juros simples base 360)
          const interest = (s.pv * (s.i / 100) * s.n) / 360;
          return appendHistory(
            { ...s, x: cleanZero(-interest), stackLiftEnabled: true, lastWasEntry: false },
            'f INT',
          );
        }
        case 'PMT': {
          // f RND
          const rounded = toDecimal(s.x).toDecimalPlaces(s.displayDecimals).toNumber();
          return appendHistory({ ...s, x: cleanZero(rounded), stackLiftEnabled: true }, 'f RND');
        }
        default:
          return s;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error';
      return { ...s, error: msg.startsWith('Error') ? msg : 'Error 5' };
    }
  }

  // Prefixo G (funções azuis)
  if (prev.prefix === 'g') {
    const s = finalizeEntry({ ...prev, prefix: 'none' });
    try {
      switch (key) {
        case 'N': {
          // g 12×
          const val = s.x * 12;
          return appendHistory({ ...s, n: cleanZero(val), x: cleanZero(val), stackLiftEnabled: true, lastWasEntry: false }, 'g 12×');
        }
        case 'I': {
          // g 12÷
          const val = s.x / 12;
          return appendHistory({ ...s, i: cleanZero(val), x: cleanZero(val), stackLiftEnabled: true, lastWasEntry: false }, 'g 12÷');
        }
        case '7':
          return appendHistory({ ...s, beginMode: true }, 'g BEG');
        case '8':
          return appendHistory({ ...s, beginMode: false }, 'g END');
        case '4':
          return appendHistory({ ...s, dateMode: 'D.MY' }, 'g D.MY');
        case '5':
          return appendHistory({ ...s, dateMode: 'M.DY' }, 'g M.DY');
        case 'PV': {
          // g CFo
          return appendHistory({ ...s, cf0: s.x, cashFlows: [], stackLiftEnabled: true }, 'g CFo');
        }
        case 'PMT': {
          // g CFj
          return appendHistory(
            { ...s, cashFlows: [...s.cashFlows, { amount: s.x, count: 1 }], stackLiftEnabled: true },
            'g CFj',
          );
        }
        case 'FV': {
          // g Nj
          const count = Math.max(1, Math.floor(Math.abs(s.x)));
          if (s.cashFlows.length === 0) return { ...s, error: 'Error 6' };
          const copy = [...s.cashFlows];
          copy[copy.length - 1] = { ...copy[copy.length - 1], count };
          return appendHistory({ ...s, cashFlows: copy, stackLiftEnabled: true }, `g Nj (${count})`);
        }
        case 'YX': {
          // g √x
          if (s.x < 0) return { ...s, error: 'Error 0' };
          return appendHistory(
            { ...s, lastX: s.x, x: cleanZero(toDecimal(s.x).sqrt().toNumber()), stackLiftEnabled: true },
            'g √x',
          );
        }
        case 'INV': {
          // g eˣ
          return appendHistory(
            { ...s, lastX: s.x, x: cleanZero(toDecimal(s.x).exp().toNumber()), stackLiftEnabled: true },
            'g eˣ',
          );
        }
        case 'PCTT': {
          // g LN
          if (s.x <= 0) return { ...s, error: 'Error 0' };
          return appendHistory(
            { ...s, lastX: s.x, x: cleanZero(toDecimal(s.x).ln().toNumber()), stackLiftEnabled: true },
            'g LN',
          );
        }
        case 'DPCT': {
          // g FRAC
          const frac = s.x - Math.trunc(s.x);
          return appendHistory({ ...s, lastX: s.x, x: cleanZero(frac), stackLiftEnabled: true }, 'g FRAC');
        }
        case 'PCT': {
          // g INTG
          return appendHistory({ ...s, lastX: s.x, x: cleanZero(Math.trunc(s.x)), stackLiftEnabled: true }, 'g INTG');
        }
        case '3': {
          // g n!
          return appendHistory({ ...s, lastX: s.x, x: factorial(s.x), stackLiftEnabled: true }, 'g n!');
        }
        case 'ENTER': {
          // g LSTx
          return appendHistory(
            { ...(s.stackLiftEnabled ? pushStack(s, s.lastX) : { ...s, x: s.lastX }), stackLiftEnabled: true },
            'g LSTx',
          );
        }
        case 'EEX': {
          // g ΔDYS (diferença em dias entre Y e X)
          const d1 = parseHp12cDate(s.y, s.dateMode);
          const d2 = parseHp12cDate(s.x, s.dateMode);
          if (!d1 || !d2) return { ...s, error: 'Error 8' };
          const days = Math.round((d2.getTime() - d1.getTime()) / 86400000);
          return appendHistory(popStackWithResult(s, days), 'g ΔDYS');
        }
        case 'CHS': {
          // g DATE (soma X dias à data em Y)
          const baseDate = parseHp12cDate(s.y, s.dateMode);
          if (!baseDate) return { ...s, error: 'Error 8' };
          const nextDate = new Date(baseDate.getTime() + Math.trunc(s.x) * 86400000);
          const encoded = encodeHp12cDate(nextDate, s.dateMode);
          return appendHistory(popStackWithResult(s, encoded), 'g DATE');
        }
        case '0': {
          // g x̄ (média)
          if (s.stats.length === 0) return { ...s, error: 'Error 2' };
          const avgX = s.stats.reduce((a, b) => a + b.x, 0) / s.stats.length;
          return appendHistory({ ...pushStack(s, avgX), stackLiftEnabled: true }, 'g x̄');
        }
        case 'DOT': {
          // g s (desvio padrão amostral)
          if (s.stats.length < 2) return { ...s, error: 'Error 2' };
          const avgX = s.stats.reduce((a, b) => a + b.x, 0) / s.stats.length;
          const variance =
            s.stats.reduce((a, b) => a + Math.pow(b.x - avgX, 2), 0) / (s.stats.length - 1);
          return appendHistory({ ...pushStack(s, Math.sqrt(variance)), stackLiftEnabled: true }, 'g s');
        }
        default:
          return s;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error';
      return { ...s, error: msg.startsWith('Error') ? msg : 'Error 0' };
    }
  }

  // Digitação numérica
  if (digit !== null || key === 'DOT') {
    if (prev.eexMode) {
      if (digit !== null && prev.eexExp.length < 2) {
        return { ...prev, eexExp: prev.eexExp + digit };
      }
      return prev;
    }

    if (prev.entry !== null) {
      if (key === 'DOT') {
        if (prev.entry.includes('.')) return prev;
        return { ...prev, entry: prev.entry + '.' };
      }
      if (prev.entry.replace(/[.-]/g, '').length >= 10) return prev;
      const nextEntry = prev.entry === '0' ? digit! : prev.entry === '-0' ? `-${digit}` : prev.entry + digit!;
      return { ...prev, entry: nextEntry, lastWasEntry: true };
    }

    const lifted = prev.stackLiftEnabled ? pushStack(prev, 0) : prev;
    return {
      ...lifted,
      entry: key === 'DOT' ? '0.' : digit!,
      eexMode: false,
      eexExp: '',
      eexSign: 1,
      stackLiftEnabled: true,
      lastWasEntry: true,
    };
  }

  // EEX (notação científica)
  if (key === 'EEX') {
    const base = prev.entry !== null ? prev.entry : prev.x === 0 ? '1' : String(prev.x);
    return { ...prev, entry: base, eexMode: true, eexSign: 1, eexExp: '', lastWasEntry: true };
  }

  // CHS (inverte sinal)
  if (key === 'CHS') {
    if (prev.eexMode) {
      return { ...prev, eexSign: prev.eexSign === 1 ? -1 : 1 };
    }
    if (prev.entry !== null) {
      const toggled = prev.entry.startsWith('-') ? prev.entry.slice(1) : `-${prev.entry}`;
      return { ...prev, entry: toggled, lastWasEntry: true };
    }
    return { ...prev, x: cleanZero(-prev.x), stackLiftEnabled: true, lastWasEntry: true };
  }

  // ENTER (sobe pilha e desabilita próximo lift!)
  if (key === 'ENTER') {
    const s = finalizeEntry(prev);
    return appendHistory({ ...pushStack(s, s.x), stackLiftEnabled: false, lastWasEntry: true }, 'ENTER');
  }

  // CLx (zera X e desabilita próximo lift!)
  if (key === 'CLX') {
    return {
      ...prev,
      x: 0,
      entry: null,
      eexMode: false,
      eexExp: '',
      stackLiftEnabled: false,
      lastWasEntry: false,
    };
  }

  // STO / RCL início de prefixo
  if (key === 'STO') return { ...prev, prefix: 'sto', stoOp: 'none' };
  if (key === 'RCL') return { ...prev, prefix: 'rcl', stoOp: 'none' };

  // Operações gerais (finalizam digitação primeiro)
  const s = finalizeEntry(prev);

  // R↓ e x⇄y
  if (key === 'RDOWN') {
    return { ...s, x: s.y, y: s.z, z: s.t, t: s.x, stackLiftEnabled: true, lastWasEntry: false };
  }
  if (key === 'XYY') {
    return { ...s, x: s.y, y: s.x, stackLiftEnabled: true, lastWasEntry: false };
  }

  // Operações aritméticas binárias (Decimal.js)
  try {
    switch (key) {
      case 'ADD':
        return appendHistory(popStackWithResult(s, toDecimal(s.y).plus(s.x).toNumber()), '+');
      case 'SUB':
        return appendHistory(popStackWithResult(s, toDecimal(s.y).minus(s.x).toNumber()), '−');
      case 'MUL':
        return appendHistory(popStackWithResult(s, toDecimal(s.y).times(s.x).toNumber()), '×');
      case 'DIV':
        if (s.x === 0) return { ...s, error: 'Error 0' };
        return appendHistory(popStackWithResult(s, toDecimal(s.y).dividedBy(s.x).toNumber()), '÷');
      case 'YX': {
        if (s.y < 0 && !Number.isInteger(s.x)) return { ...s, error: 'Error 0' };
        if (s.y === 0 && s.x <= 0) return { ...s, error: 'Error 0' };
        const res = new Decimal(s.y).pow(s.x).toNumber();
        return appendHistory(popStackWithResult(s, res), 'yˣ');
      }
      case 'INV': {
        if (s.x === 0) return { ...s, error: 'Error 0' };
        return appendHistory(
          { ...s, lastX: s.x, x: cleanZero(new Decimal(1).dividedBy(s.x).toNumber()), stackLiftEnabled: true },
          '1/x',
        );
      }
      case 'PCT': {
        // Na HP12C, % NÃO remove Y da pilha! Calcula Y * X / 100 em X.
        const res = toDecimal(s.y).times(s.x).dividedBy(100).toNumber();
        return appendHistory({ ...s, lastX: s.x, x: cleanZero(res), stackLiftEnabled: true }, '%');
      }
      case 'DPCT': {
        // Δ% = (X - Y) / Y * 100 (NÃO remove Y da pilha)
        if (s.y === 0) return { ...s, error: 'Error 0' };
        const res = toDecimal(s.x).minus(s.y).dividedBy(s.y).times(100).toNumber();
        return appendHistory({ ...s, lastX: s.x, x: cleanZero(res), stackLiftEnabled: true }, 'Δ%');
      }
      case 'PCTT': {
        // %T = X / Y * 100 (NÃO remove Y da pilha)
        if (s.y === 0) return { ...s, error: 'Error 0' };
        const res = toDecimal(s.x).dividedBy(s.y).times(100).toNumber();
        return appendHistory({ ...s, lastX: s.x, x: cleanZero(res), stackLiftEnabled: true }, '%T');
      }
      case 'SIGMA': {
        const nextStats = [...s.stats, { x: s.x, y: s.y }];
        return appendHistory(
          { ...s, lastX: s.x, x: nextStats.length, stackLiftEnabled: false },
          'Σ+',
        );
      }
      case 'RS':
        return { ...s, stackLiftEnabled: true, lastWasEntry: false };
      case 'SST':
        return s;

      // Teclas financeiras TVM (ergonomia real HP12C: se digitou valor, armazena; senão, calcula!)
      case 'N': {
        if (s.lastWasEntry) {
          return appendHistory({ ...s, n: cleanZero(s.x), lastWasEntry: false, stackLiftEnabled: true }, 'n (sto)');
        }
        const nVal = solveNHp12c({ i: s.i / 100, pv: s.pv, pmt: s.pmt, fv: s.fv, begin: s.beginMode }).toNumber();
        return appendHistory({ ...s, n: cleanZero(nVal), x: cleanZero(nVal), stackLiftEnabled: true, lastWasEntry: false }, 'n (calc)');
      }
      case 'I': {
        if (s.lastWasEntry) {
          return appendHistory({ ...s, i: cleanZero(s.x), lastWasEntry: false, stackLiftEnabled: true }, 'i (sto)');
        }
        const iPct = solveI({ n: s.n, pv: s.pv, pmt: s.pmt, fv: s.fv, begin: s.beginMode }).times(100).toNumber();
        return appendHistory({ ...s, i: cleanZero(iPct), x: cleanZero(iPct), stackLiftEnabled: true, lastWasEntry: false }, 'i (calc)');
      }
      case 'PV': {
        if (s.lastWasEntry) {
          return appendHistory({ ...s, pv: cleanZero(s.x), lastWasEntry: false, stackLiftEnabled: true }, 'PV (sto)');
        }
        const pvVal = solvePV({ n: s.n, i: s.i / 100, pmt: s.pmt, fv: s.fv, begin: s.beginMode }).toNumber();
        return appendHistory({ ...s, pv: cleanZero(pvVal), x: cleanZero(pvVal), stackLiftEnabled: true, lastWasEntry: false }, 'PV (calc)');
      }
      case 'PMT': {
        if (s.lastWasEntry) {
          return appendHistory({ ...s, pmt: cleanZero(s.x), lastWasEntry: false, stackLiftEnabled: true }, 'PMT (sto)');
        }
        const pmtVal = solvePMT({ n: s.n, i: s.i / 100, pv: s.pv, fv: s.fv, begin: s.beginMode }).toNumber();
        return appendHistory({ ...s, pmt: cleanZero(pmtVal), x: cleanZero(pmtVal), stackLiftEnabled: true, lastWasEntry: false }, 'PMT (calc)');
      }
      case 'FV': {
        if (s.lastWasEntry) {
          return appendHistory({ ...s, fv: cleanZero(s.x), lastWasEntry: false, stackLiftEnabled: true }, 'FV (sto)');
        }
        const fvVal = solveFV({ n: s.n, i: s.i / 100, pv: s.pv, pmt: s.pmt, begin: s.beginMode }).toNumber();
        return appendHistory({ ...s, fv: cleanZero(fvVal), x: cleanZero(fvVal), stackLiftEnabled: true, lastWasEntry: false }, 'FV (calc)');
      }
    }
  } catch {
    return { ...s, error: 'Error 5' };
  }

  return s;
}
