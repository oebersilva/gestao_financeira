import { useEffect, useState } from 'react';
import { parseBRLInput } from '@/engine';
import { cn } from '@/utils/id';

interface CurrencyInputProps {
  id?: string;
  value: number;
  onChange: (value: number) => void;
  allowNegative?: boolean;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
}

function formatInputValue(val: number): string {
  const abs = Math.abs(val);
  if (abs === 0) return '';
  return abs.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function CurrencyInput({
  id,
  value,
  onChange,
  allowNegative = false,
  placeholder = '0,00',
  className,
  disabled = false,
}: CurrencyInputProps) {
  const [negativeSign, setNegativeSign] = useState<boolean>(value < 0);
  const [text, setText] = useState<string>(() =>
    allowNegative
      ? formatInputValue(value)
      : value === 0
        ? ''
        : value.toFixed(2).replace('.', ','),
  );
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      if (allowNegative) {
        setNegativeSign(value < 0);
        setText(formatInputValue(value));
      } else {
        setNegativeSign(false);
        setText(formatInputValue(Math.max(0, value)));
      }
    }
  }, [value, focused, allowNegative]);

  const handleToggleSign = () => {
    if (!allowNegative || disabled) return;
    const nextNeg = !negativeSign;
    setNegativeSign(nextNeg);
    if (value !== 0) {
      const abs = Math.abs(value);
      onChange(nextNeg ? -abs : abs);
    } else {
      const parsed = parseBRLInput(text);
      if (parsed !== null && parsed !== 0) {
        const abs = Math.abs(parsed);
        onChange(nextNeg ? -abs : abs);
      }
    }
  };

  const handleChange = (raw: string) => {
    if (allowNegative && (raw.trim().startsWith('-') || raw.trim().endsWith('-'))) {
      setNegativeSign(true);
    } else if (allowNegative && raw.trim().startsWith('+')) {
      setNegativeSign(false);
    }

    const cleanedForDisplay = allowNegative ? raw : raw;
    setText(cleanedForDisplay);

    if (!raw.trim() || raw.trim() === '-' || raw.trim() === '+') {
      onChange(0);
      return;
    }

    const parsed = parseBRLInput(raw);
    if (parsed !== null) {
      if (!allowNegative && parsed < 0) return;
      if (allowNegative) {
        const explicitNeg = raw.trim().startsWith('-') || raw.trim().endsWith('-');
        const explicitPos = raw.trim().startsWith('+');
        const useNeg = explicitNeg ? true : explicitPos ? false : negativeSign;
        setNegativeSign(useNeg);
        const abs = Math.abs(parsed);
        onChange(useNeg && abs > 0 ? -abs : abs);
      } else {
        onChange(parsed);
      }
    }
  };

  const isNegativeVisual = allowNegative && (value < 0 || negativeSign);

  return (
    <div className={cn('relative flex items-center gap-1.5', className)}>
      {allowNegative && (
        <button
          type="button"
          disabled={disabled}
          onClick={handleToggleSign}
          title={isNegativeVisual ? 'Saldo negativo (clique para mudar para positivo)' : 'Saldo positivo (clique para marcar como negativo)'}
          aria-label={isNegativeVisual ? 'Valor negativo — alternar sinal' : 'Valor positivo — alternar sinal'}
          className={cn(
            'flex h-[38px] w-10 shrink-0 items-center justify-center rounded-xl border text-[16px] font-bold transition-colors disabled:opacity-60',
            isNegativeVisual
              ? 'border-rose-500/40 bg-rose-500/15 text-rose-500 hover:bg-rose-500/25'
              : 'border-emerald-500/35 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20',
          )}
        >
          {isNegativeVisual ? '−' : '+'}
        </button>
      )}
      <div className="relative flex flex-1 items-center">
        <span
          className={cn(
            'pointer-events-none absolute left-3 text-[12px] font-medium',
            isNegativeVisual ? 'text-rose-500' : 'text-app-text-subtle',
          )}
        >
          {isNegativeVisual ? '-R$' : 'R$'}
        </span>
        <input
          id={id}
          type="text"
          inputMode={allowNegative ? 'text' : 'decimal'}
          disabled={disabled}
          value={text}
          placeholder={placeholder}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            const parsed = parseBRLInput(text);
            if (parsed !== null && (allowNegative || parsed >= 0)) {
              if (allowNegative) {
                const explicitNeg = text.trim().startsWith('-') || text.trim().endsWith('-');
                const explicitPos = text.trim().startsWith('+');
                const useNeg = explicitNeg ? true : explicitPos ? false : negativeSign;
                const abs = Math.abs(parsed);
                const nextVal = useNeg && abs > 0 ? -abs : abs;
                setNegativeSign(nextVal < 0 || (abs === 0 && useNeg));
                onChange(nextVal);
                setText(formatInputValue(nextVal));
              } else {
                onChange(parsed);
                setText(formatInputValue(parsed));
              }
            } else if (!text.trim()) {
              onChange(0);
              setText('');
            } else {
              setText(formatInputValue(allowNegative ? value : Math.max(0, value)));
            }
          }}
          onChange={(e) => handleChange(e.target.value)}
          className={cn(
            'w-full rounded-xl border border-app-border bg-app-surface-2 py-2 pr-3 text-[13px] font-medium tabular-nums transition-colors placeholder:text-app-text-subtle focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 disabled:opacity-60',
            isNegativeVisual ? 'pl-11 text-rose-500 border-rose-500/35 focus:border-rose-500 focus:ring-rose-500/20' : 'pl-9',
          )}
        />
      </div>
    </div>
  );
}
