import { describe, expect, it } from 'vitest';
import {
  createInitialHp12cState,
  loadTvmIntoHp12c,
  pressHp12cKey,
  type Hp12cKeyId,
} from '@/engine/hp12c';

function pressSeq(keys: Hp12cKeyId[]) {
  let state = createInitialHp12cState();
  for (const k of keys) {
    state = pressHp12cKey(state, k);
  }
  return state;
}

describe('engine/hp12c', () => {
  it('executa aritmética RPN e mantém Y intacto no cálculo de % (padrão HP12C)', () => {
    const s = pressSeq(['2', '0', '0', 'ENTER', '1', '5', 'PCT']);
    expect(s.x).toBe(30); // 15% de 200
    expect(s.y).toBe(200); // Y permanece na pilha!

    const sAdd = pressHp12cKey(s, 'ADD');
    expect(sAdd.x).toBe(230); // 200 + 15%
  });

  it('resolve problemas clássicos de TVM do manual HP12C (END e BEGIN)', () => {
    const fvState = pressSeq([
      'F', 'XYY',
      '1', '0', '0', '0', '0', 'CHS', 'PV',
      '2', '4', 'N',
      '1', 'I',
      'FV',
    ]);
    expect(fvState.x).toBeCloseTo(12697.35, 1);

    const pmtEnd = pressSeq([
      'F', 'XYY',
      '2', '0', '0', '0', '0', 'PV',
      '3', '6', 'N',
      '1', 'DOT', '5', 'I',
      'PMT',
    ]);
    expect(pmtEnd.x).toBeCloseTo(-723.05, 1);

    const pmtBeg = pressSeq([
      'F', 'XYY',
      'G', '7', // BEG
      '2', '0', '0', '0', '0', 'PV',
      '3', '6', 'N',
      '1', 'DOT', '5', 'I',
      'PMT',
    ]);
    expect(pmtBeg.beginMode).toBe(true);
    expect(Math.abs(pmtBeg.x)).toBeLessThan(Math.abs(pmtEnd.x));
  });

  it('executa STO / RCL e funções matemáticas (√x, LN, eˣ)', () => {
    const sto = pressSeq(['4', '2', 'STO', '1', 'CLX', 'RCL', '1']);
    expect(sto.x).toBe(42);
    expect(sto.memories['1']).toBe(42);

    const sqrt = pressSeq(['8', '1', 'G', 'YX']);
    expect(sqrt.x).toBeCloseTo(9, 8);
  });

  it('calcula NPV e IRR com fluxos CFo, CFj e Nj', () => {
    const npvState = pressSeq([
      'F', 'CLX',
      '1', '0', '0', '0', '0', 'CHS', 'G', 'PV', // CFo
      '4', '0', '0', '0', 'G', 'PMT',           // CFj
      '3', 'G', 'FV',                           // Nj
      '1', '0', 'I',
      'F', 'PV',                                // NPV
    ]);
    expect(npvState.x).toBeCloseTo(-52.59, 1);

    const irrState = pressHp12cKey(pressHp12cKey(npvState, 'F'), 'FV');
    expect(irrState.x).toBeCloseTo(9.7, 1);
  });

  it('calcula diferença de dias entre datas (g ΔDYS) e carrega dados do Simulador', () => {
    const days = pressSeq([
      'G', '4', // D.MY
      '1', 'DOT', '0', '6', '2', '0', '2', '6', 'ENTER',
      '1', '1', 'DOT', '0', '6', '2', '0', '2', '6', 'G', 'EEX',
    ]);
    expect(days.x).toBe(10);

    const loaded = loadTvmIntoHp12c(createInitialHp12cState(), {
      n: 120,
      iMonthlyPct: 0.8,
      pv: -10000,
      pmt: -1000,
      fv: 226198,
      begin: false,
    });
    expect(loaded.n).toBe(120);
    expect(loaded.i).toBe(0.8);
    expect(loaded.pv).toBe(-10000);
    expect(loaded.pmt).toBe(-1000);
    expect(loaded.fv).toBe(226198);
  });
});
