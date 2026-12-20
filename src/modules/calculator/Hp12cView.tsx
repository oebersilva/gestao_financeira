import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  RotateCcw,
  CheckCircle2,
  Maximize2,
  Minimize2,
  Smartphone,
} from 'lucide-react';
import {
  createInitialHp12cState,
  formatHp12cDisplay,
  loadTvmIntoHp12c,
  pressHp12cKey,
  type Hp12cKeyId,
  type Hp12cState,
} from '@/engine';
import { useAppStore } from '@/stores/useAppStore';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';

interface KeySpec {
  id: Hp12cKeyId;
  main: string;
  fLegend?: string;
  gLegend?: string;
  variant?: 'default' | 'orange' | 'blue' | 'enter';
  rowSpan2?: boolean;
}

const ROW_1: KeySpec[] = [
  { id: 'N', main: 'n', fLegend: 'AMORT', gLegend: '12×' },
  { id: 'I', main: 'i', fLegend: 'INT', gLegend: '12÷' },
  { id: 'PV', main: 'PV', fLegend: 'NPV', gLegend: 'CFo' },
  { id: 'PMT', main: 'PMT', fLegend: 'RND', gLegend: 'CFj' },
  { id: 'FV', main: 'FV', fLegend: 'IRR', gLegend: 'Nj' },
  { id: 'CHS', main: 'CHS', gLegend: 'DATE' },
  { id: '7', main: '7', gLegend: 'BEG' },
  { id: '8', main: '8', gLegend: 'END' },
  { id: '9', main: '9', gLegend: 'MEM' },
  { id: 'DIV', main: '÷' },
];

const ROW_2: KeySpec[] = [
  { id: 'YX', main: 'yˣ', fLegend: 'PRICE', gLegend: '√x' },
  { id: 'INV', main: '1/x', fLegend: 'YTM', gLegend: 'eˣ' },
  { id: 'PCTT', main: '%T', fLegend: 'SL', gLegend: 'LN' },
  { id: 'DPCT', main: 'Δ%', fLegend: 'SOYD', gLegend: 'FRAC' },
  { id: 'PCT', main: '%', fLegend: 'DB', gLegend: 'INTG' },
  { id: 'EEX', main: 'EEX', gLegend: 'ΔDYS' },
  { id: '4', main: '4', gLegend: 'D.MY' },
  { id: '5', main: '5', gLegend: 'M.DY' },
  { id: '6', main: '6', gLegend: 'x̄w' },
  { id: 'MUL', main: '×' },
];

const ROW_3: KeySpec[] = [
  { id: 'RS', main: 'R/S', fLegend: 'P/R', gLegend: 'PSE' },
  { id: 'SST', main: 'SST', fLegend: 'Σ', gLegend: 'BST' },
  { id: 'RDOWN', main: 'R↓', fLegend: 'PRGM', gLegend: 'GTO' },
  { id: 'XYY', main: 'x⇄y', fLegend: 'FIN', gLegend: 'x≤y' },
  { id: 'CLX', main: 'CLx', fLegend: 'REG', gLegend: 'x=0' },
  { id: 'ENTER', main: 'ENTER', fLegend: 'PREFIX', gLegend: 'LSTx', variant: 'enter', rowSpan2: true },
  { id: '1', main: '1', gLegend: 'x̂,r' },
  { id: '2', main: '2', gLegend: 'ŷ,r' },
  { id: '3', main: '3', gLegend: 'n!' },
  { id: 'SUB', main: '−' },
];

const ROW_4: KeySpec[] = [
  { id: 'ON', main: 'ON' },
  { id: 'F', main: 'f', variant: 'orange' },
  { id: 'G', main: 'g', variant: 'blue' },
  { id: 'STO', main: 'STO' },
  { id: 'RCL', main: 'RCL' },
  { id: '0', main: '0', gLegend: 'x̄' },
  { id: 'DOT', main: '.', gLegend: 's' },
  { id: 'SIGMA', main: 'Σ+', gLegend: 'Σ−' },
  { id: 'ADD', main: '+' },
];

function HpKey({
  spec,
  onPress,
  activePrefix,
  compact = false,
  fullscreen = false,
}: {
  spec: KeySpec;
  onPress: (id: Hp12cKeyId) => void;
  activePrefix: Hp12cState['prefix'];
  compact?: boolean;
  fullscreen?: boolean;
}) {
  const isOrange = spec.variant === 'orange';
  const isBlue = spec.variant === 'blue';
  const isEnter = spec.variant === 'enter';
  const isHighlighted =
    (spec.id === 'F' && activePrefix === 'f') ||
    (spec.id === 'G' && activePrefix === 'g') ||
    (spec.id === 'STO' && activePrefix === 'sto') ||
    (spec.id === 'RCL' && activePrefix === 'rcl');

  return (
    <div className={`flex flex-col items-center min-w-0 ${spec.rowSpan2 ? 'row-span-2 h-full' : ''}`}>
      <div
        className={[
          'font-bold tracking-tight sm:tracking-wider text-[#f3a04a] leading-none flex items-end pb-[2px] whitespace-nowrap overflow-hidden',
          compact ? 'h-[10px] text-[6.5px] sm:h-[13px] sm:text-[9px]' : 'h-[13px] text-[9px]',
        ].join(' ')}
      >
        {spec.fLegend ?? ''}
      </div>

      <button
        type="button"
        onClick={() => onPress(spec.id)}
        className={[
          'w-full flex flex-col items-center justify-between rounded-[4px] sm:rounded-[5px] border transition-all active:translate-y-[1px] select-none shadow-[0_2px_0_rgba(0,0,0,0.65)] touch-manipulation',
          fullscreen
            ? isEnter
              ? 'flex-1 min-h-[92px] py-2'
              : 'h-[46px] sm:h-[52px] py-1'
            : compact
              ? isEnter
                ? 'flex-1 min-h-[82px] sm:min-h-[96px] py-1.5 sm:py-2'
                : 'h-[36px] sm:h-[42px] py-0.5 sm:py-1'
              : isEnter
                ? 'flex-1 min-h-[96px] py-2'
                : 'h-[42px] py-1',
          isOrange
            ? 'bg-gradient-to-b from-[#f09a42] to-[#c96e1d] border-[#a85513] text-[#1f160c] font-extrabold'
            : isBlue
              ? 'bg-gradient-to-b from-[#3ab5f0] to-[#1a88c4] border-[#116494] text-[#081b28] font-extrabold'
              : 'bg-gradient-to-b from-[#4d4a46] via-[#3c3935] to-[#2e2c29] border-[#1c1a18] hover:from-[#5a5652]',
          isHighlighted ? 'ring-2 ring-white/80' : '',
        ].join(' ')}
      >
        <span
          className={[
            'leading-none flex-1 flex items-center justify-center',
            isEnter
              ? compact
                ? 'text-[9px] sm:text-[11px] font-bold tracking-[0.14em] sm:tracking-[0.22em] text-white [writing-mode:vertical-rl] rotate-180'
                : 'text-[11px] font-bold tracking-[0.22em] text-white [writing-mode:vertical-rl] rotate-180'
              : isOrange || isBlue
                ? compact
                  ? 'text-[12px] sm:text-[15px] font-bold'
                  : 'text-[15px] font-bold'
                : compact
                  ? 'text-[9.5px] sm:text-[12.5px] font-semibold text-white'
                  : 'text-[12.5px] font-semibold text-white',
          ].join(' ')}
        >
          {isEnter ? 'ENTER' : spec.main}
        </span>

        {spec.gLegend && (
          <span
            className={[
              'font-semibold text-[#5cc5f2] leading-none pt-[1px] whitespace-nowrap overflow-hidden',
              compact ? 'text-[6px] sm:text-[8.5px]' : 'text-[8.5px]',
            ].join(' ')}
          >
            {spec.gLegend}
          </span>
        )}
      </button>
    </div>
  );
}

const KEY_TUTORIALS: Array<{
  title: string;
  description: string;
  steps: Hp12cKeyId[];
  expectedHint: string;
}> = [
  {
    title: 'Juros compostos (FV)',
    description: 'R$ 10.000 aplicados por 24 meses a 1% a.m.',
    steps: [
      'F', 'XYY',
      '1', '0', '0', '0', '0', 'CHS', 'PV',
      '2', '4', 'N',
      '1', 'I',
      'FV',
    ],
    expectedHint: '≈ R$ 12.697,35',
  },
  {
    title: 'Parcela PRICE (PMT)',
    description: 'Financiamento de R$ 20.000 em 36× a 1,5% a.m.',
    steps: [
      'F', 'XYY',
      '2', '0', '0', '0', '0', 'PV',
      '3', '6', 'N',
      '1', 'DOT', '5', 'I',
      'PMT',
    ],
    expectedHint: '≈ -R$ 723,05',
  },
  {
    title: 'VPL / NPV de projeto',
    description: 'Investe 10.000, recebe 4.000 por 3 anos (taxa 10%).',
    steps: [
      'F', 'CLX',
      '1', '0', '0', '0', '0', 'CHS', 'G', 'PV',
      '4', '0', '0', '0', 'G', 'PMT',
      '3', 'G', 'FV',
      '1', '0', 'I',
      'F', 'PV',
    ],
    expectedHint: '≈ -R$ 52,59',
  },
];

export function Hp12cView() {
  const [hp, setHp] = useState<Hp12cState>(() => createInitialHp12cState());
  const [importedBanner, setImportedBanner] = useState(false);
  const [landscapeMode, setLandscapeMode] = useState(false);
  const autoRotatedRef = useRef(false);
  const [isPortraitViewport, setIsPortraitViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : false,
  );

  // Ao abrir a HP12C no mobile em modo retrato, abre automaticamente em paisagem para manter as proporções reais
  useEffect(() => {
    if (autoRotatedRef.current) return;
    autoRotatedRef.current = true;
    if (
      typeof window !== 'undefined' &&
      window.innerWidth < 768 &&
      window.innerHeight > window.innerWidth
    ) {
      setLandscapeMode(true);
      try {
        const orientation = screen.orientation as ScreenOrientation & {
          lock?: (mode: string) => Promise<void>;
        };
        if (orientation && typeof orientation.lock === 'function') {
          void orientation.lock('landscape').catch(() => {});
        }
      } catch {
        // Fallback CSS mantém rotação 90° automática
      }
    }
  }, []);

  const transferPayload = useAppStore((s) => s.hp12cTransferPayload);
  const clearHp12cTransfer = useAppStore((s) => s.clearHp12cTransfer);

  useEffect(() => {
    const onResize = () => {
      setIsPortraitViewport(window.innerHeight > window.innerWidth);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  useEffect(() => {
    if (!transferPayload) return;
    setHp((prev) => loadTvmIntoHp12c(prev, transferPayload));
    setImportedBanner(true);
    clearHp12cTransfer();
  }, [transferPayload, clearHp12cTransfer]);

  const enterLandscape = async () => {
    setLandscapeMode(true);
    try {
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (mode: string) => Promise<void>;
      };
      if (orientation && typeof orientation.lock === 'function') {
        await orientation.lock('landscape');
      }
    } catch {
      // Fallback CSS rotaciona automaticamente 90° em iOS/desktop/navegadores sem lock
    }
  };

  const exitLandscape = () => {
    setLandscapeMode(false);
    try {
      if (screen.orientation && typeof screen.orientation.unlock === 'function') {
        screen.orientation.unlock();
      }
    } catch {
      // noop
    }
  };

  useEffect(() => {
    return () => {
      try {
        if (screen.orientation && typeof screen.orientation.unlock === 'function') {
          screen.orientation.unlock();
        }
      } catch {
        // noop
      }
    };
  }, []);

  const handleKey = (id: Hp12cKeyId) => {
    setImportedBanner(false);
    setHp((prev) => pressHp12cKey(prev, id));
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      if (e.key === 'Escape' && landscapeMode) {
        exitLandscape();
        return;
      }

      const keyMap: Record<string, Hp12cKeyId> = {
        '0': '0', '1': '1', '2': '2', '3': '3', '4': '4',
        '5': '5', '6': '6', '7': '7', '8': '8', '9': '9',
        '.': 'DOT', ',': 'DOT',
        Enter: 'ENTER',
        '+': 'ADD', '-': 'SUB', '*': 'MUL', '/': 'DIV',
        Backspace: 'CLX',
        Escape: 'ON',
      };
      const mapped = keyMap[e.key];
      if (mapped) {
        e.preventDefault();
        handleKey(mapped);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [landscapeMode]);

  const runTutorial = (steps: Hp12cKeyId[]) => {
    let next = createInitialHp12cState();
    for (const k of steps) {
      next = pressHp12cKey(next, k);
    }
    setHp(next);
  };

  const memoryEntries = Object.entries(hp.memories).sort(([a], [b]) => a.localeCompare(b));

  const renderCalculatorBody = (fullscreen: boolean) => (
    <div
      className={[
        'w-full rounded-xl sm:rounded-2xl border-2 border-[#3c3830] shadow-2xl overflow-hidden bg-[#1e1d1a]',
        fullscreen ? 'flex flex-col h-full justify-between' : '',
      ].join(' ')}
    >
      {/* Placa superior champagne + visor LCD oliva */}
      <div
        className={[
          'bg-gradient-to-b from-[#e4dfd0] via-[#d2cab4] to-[#bdb49d] border-b-[3px] border-[#1a1917] flex items-center justify-between',
          fullscreen
            ? 'px-4 py-2.5 sm:px-6 sm:py-3 gap-4'
            : 'px-3 py-3 sm:px-6 sm:py-5 gap-3 sm:gap-5',
        ].join(' ')}
      >
        <div
          className={[
            'flex-1 rounded-[6px] border-[3px] border-[#967f50] bg-gradient-to-b from-[#8f9982] to-[#9aa48c] shadow-inner flex flex-col justify-between min-w-0',
            fullscreen
              ? 'max-w-[460px] px-3 py-1.5 h-[56px] sm:h-[64px]'
              : 'max-w-[390px] px-2.5 sm:px-4 py-1.5 sm:py-2.5 h-[54px] sm:h-[72px]',
          ].join(' ')}
        >
          <div
            className={[
              'font-mono font-bold tracking-[0.04em] sm:tracking-[0.06em] text-[#171c13] text-right leading-none tabular-nums overflow-hidden whitespace-nowrap',
              fullscreen ? 'text-[26px] sm:text-[32px]' : 'text-[22px] sm:text-[32px]',
            ].join(' ')}
          >
            {formatHp12cDisplay(hp)}
          </div>
          <div className="flex items-center justify-end gap-2 sm:gap-3 text-[8px] sm:text-[9.5px] font-mono font-bold text-[#1f261b] h-[12px] sm:h-[14px]">
            <span className={hp.prefix === 'f' ? 'opacity-100' : 'opacity-15'}>f</span>
            <span className={hp.prefix === 'g' ? 'opacity-100' : 'opacity-15'}>g</span>
            <span className={hp.beginMode ? 'opacity-100' : 'opacity-15'}>BEGIN</span>
            <span className={hp.dateMode === 'D.MY' ? 'opacity-100' : 'opacity-15'}>D.MY</span>
            <span className={hp.prefix === 'sto' ? 'opacity-100' : 'opacity-15'}>STO</span>
            <span className={hp.prefix === 'rcl' ? 'opacity-100' : 'opacity-15'}>RCL</span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex flex-col items-end select-none">
            <div className="rounded bg-[#1e1d1a] px-2 py-0.5 sm:px-2.5 sm:py-1 text-[#e8e3d5] font-bold tracking-widest text-[10px] sm:text-[12px]">
              12C
            </div>
            <span className="mt-0.5 text-[7.5px] sm:text-[9.5px] font-semibold tracking-[0.12em] text-[#3d382d] uppercase hidden sm:block">
              Financial · RPN
            </span>
          </div>
          {fullscreen && (
            <button
              type="button"
              onClick={exitLandscape}
              className="inline-flex items-center gap-1 rounded-lg bg-[#1e1d1a] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-600 transition-colors"
            >
              <Minimize2 className="h-3.5 w-3.5" />
              Sair
            </button>
          )}
        </div>
      </div>

      {/* Teclado grafite 4×10 100% responsivo */}
      <div
        className={[
          'bg-[#23221f] border border-[#c9c0a8]/40 rounded-lg',
          fullscreen ? 'p-2 sm:p-3 m-1.5 sm:m-2 flex-1 flex flex-col justify-center' : 'p-1.5 sm:p-4 m-1.5 sm:m-2',
        ].join(' ')}
      >
        <div
          className={[
            'grid grid-cols-10 items-end',
            fullscreen ? 'gap-x-1.5 sm:gap-x-2 gap-y-1.5' : 'gap-x-[3px] sm:gap-x-2 gap-y-1.5 sm:gap-y-2',
          ].join(' ')}
        >
          {ROW_1.map((spec) => (
            <HpKey key={spec.id} spec={spec} onPress={handleKey} activePrefix={hp.prefix} compact={!fullscreen} fullscreen={fullscreen} />
          ))}
          {ROW_2.map((spec) => (
            <HpKey key={spec.id} spec={spec} onPress={handleKey} activePrefix={hp.prefix} compact={!fullscreen} fullscreen={fullscreen} />
          ))}
          {ROW_3.map((spec) => (
            <HpKey key={spec.id} spec={spec} onPress={handleKey} activePrefix={hp.prefix} compact={!fullscreen} fullscreen={fullscreen} />
          ))}
          {ROW_4.map((spec) => (
            <HpKey key={spec.id} spec={spec} onPress={handleKey} activePrefix={hp.prefix} compact={!fullscreen} fullscreen={fullscreen} />
          ))}
        </div>
      </div>

      {!fullscreen && (
        <div className="px-3 sm:px-4 pb-2.5 flex flex-wrap items-center justify-between gap-2 text-[10.5px] sm:text-[11px] text-[#9b9587]">
          <span className="hidden sm:inline">
            Atalhos: teclado numérico, Enter, + − × ÷, Backspace (CLx), Esc (ON)
          </span>
          <span className="sm:hidden inline-flex items-center gap-1">
            <Smartphone className="h-3 w-3" />
            Use Modo Paisagem para teclas maiores
          </span>
          <div className="flex items-center gap-3 ml-auto">
            <button
              type="button"
              onClick={() => void enterLandscape()}
              className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 font-semibold transition-colors"
            >
              <Maximize2 className="h-3 w-3" />
              Modo Paisagem
            </button>
            <button
              type="button"
              onClick={() => setHp(createInitialHp12cState())}
              className="inline-flex items-center gap-1 hover:text-white transition-colors"
            >
              <RotateCcw className="h-3 w-3" />
              Zerar
            </button>
          </div>
        </div>
      )}
    </div>
  );

      {/* Overlay fullscreen paisagem (faz rotação CSS 90° automática se o celular estiver em retrato!) */}
  if (landscapeMode) {
    return (
      <div className="fixed inset-0 z-[70] bg-[#12110f] flex items-center justify-center overflow-hidden">
        <div
          className="flex items-center justify-center p-2.5"
          style={
            isPortraitViewport
              ? {
                  width: '100dvh',
                  height: '100dvw',
                  maxWidth: '920px',
                  maxHeight: '460px',
                  transform: 'rotate(90deg)',
                  transformOrigin: 'center center',
                }
              : {
                  width: '100%',
                  height: '100%',
                  maxWidth: '920px',
                  maxHeight: '460px',
                }
          }
        >
          {renderCalculatorBody(true)}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {importedBanner && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-[12.5px] text-emerald-700 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
          <span>
            Parâmetros do Simulador carregados em <strong>n, i, PV, PMT, FV</strong> da HP12C! Use <strong>RCL</strong> para conferir ou recalcular qualquer variável.
          </span>
        </div>
      )}

      {/* Botão em destaque no mobile para abrir em paisagem tela cheia */}
      <div className="flex sm:hidden items-center justify-between gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5">
        <span className="text-[11.5px] text-amber-800 dark:text-amber-200">
          Prefere digitar com as teclas bem maiores?
        </span>
        <button
          type="button"
          onClick={() => void enterLandscape()}
          className="shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-[11.5px] font-bold text-slate-950"
        >
          <Maximize2 className="h-3.5 w-3.5" />
          Girar tela
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,720px)_1fr] gap-5 items-start">
        {renderCalculatorBody(false)}

        {/* Inspetor RPN & Guias Rápidos */}
        <div className="space-y-4">
          <Card className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[13px] font-semibold">Pilha RPN ao vivo</h3>
              <Badge variant={hp.beginMode ? 'amber' : 'neutral'}>
                {hp.beginMode ? 'BEGIN (antecipado)' : 'END (postecipado)'}
              </Badge>
            </div>
            <div className="grid grid-cols-2 gap-2 font-mono text-[12px] tabular-nums">
              {[
                { label: 'T', value: hp.t },
                { label: 'Z', value: hp.z },
                { label: 'Y', value: hp.y },
                { label: 'X (visor)', value: hp.x, highlight: true },
              ].map((reg) => (
                <div
                  key={reg.label}
                  className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 ${
                    reg.highlight
                      ? 'border-emerald-500/40 bg-emerald-500/10'
                      : 'border-app-border bg-app-surface-2'
                  }`}
                >
                  <span className="text-app-text-subtle">{reg.label}</span>
                  <strong className="text-app-text">
                    {reg.value.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}
                  </strong>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-4 space-y-2.5">
            <h3 className="text-[13px] font-semibold">Registradores financeiros (TVM)</h3>
            <div className="grid grid-cols-5 gap-1.5 text-center font-mono text-[11px] tabular-nums">
              {[
                { label: 'n', val: hp.n },
                { label: 'i%', val: hp.i },
                { label: 'PV', val: hp.pv },
                { label: 'PMT', val: hp.pmt },
                { label: 'FV', val: hp.fv },
              ].map((r) => (
                <div key={r.label} className="rounded-lg border border-app-border bg-app-surface-2 p-1.5">
                  <div className="text-[10px] text-emerald-500 font-bold">{r.label}</div>
                  <div className="truncate font-semibold" title={String(r.val)}>
                    {r.val.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}
                  </div>
                </div>
              ))}
            </div>
            {(hp.cf0 !== 0 || hp.cashFlows.length > 0) && (
              <div className="text-[11px] text-app-text-muted pt-1 border-t border-app-border">
                Fluxo de caixa: CF0 = <strong className="font-mono">{hp.cf0}</strong> · {hp.cashFlows.length} grupo(s) CFj
              </div>
            )}
            {memoryEntries.length > 0 && (
              <div className="text-[11px] text-app-text-muted pt-1 border-t border-app-border flex flex-wrap gap-2">
                {memoryEntries.map(([k, v]) => (
                  <code key={k} className="rounded bg-app-surface-hover px-1.5 py-0.5 font-mono">
                    R{k}={v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}
                  </code>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-4 space-y-2.5">
            <h3 className="text-[13px] font-semibold flex items-center gap-1.5">
              <BookOpen className="h-4 w-4 text-emerald-500" />
              Exemplos prontos (1 clique)
            </h3>
            <div className="space-y-2">
              {KEY_TUTORIALS.map((tut) => (
                <button
                  key={tut.title}
                  type="button"
                  onClick={() => runTutorial(tut.steps)}
                  className="w-full text-left rounded-xl border border-app-border bg-app-surface-2 px-3 py-2 hover:border-emerald-500/40 hover:bg-emerald-500/5 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold text-app-text">{tut.title}</span>
                    <span className="text-[11px] font-mono text-emerald-500">{tut.expectedHint}</span>
                  </div>
                  <div className="text-[11px] text-app-text-subtle">{tut.description}</div>
                </button>
              ))}
            </div>
          </Card>

          {hp.history.length > 0 && (
            <Card className="p-4 space-y-2">
              <h3 className="text-[12.5px] font-semibold">Fita de operações</h3>
              <div className="max-h-[150px] overflow-y-auto space-y-1 font-mono text-[11px]">
                {hp.history.slice(0, 12).map((h, idx) => (
                  <div
                    key={`${h.key}-${idx}`}
                    className="flex items-center justify-between border-b border-app-border/50 pb-1 last:border-0"
                  >
                    <span className="text-app-text-subtle">{h.key}</span>
                    <strong className="tabular-nums text-app-text">{h.display}</strong>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
