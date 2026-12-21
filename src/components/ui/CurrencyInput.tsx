import { useEffect, useState } from 'react';
import { formatDigitsAsBRL, formatNumberAsBRLInput, parseBRLInput } from '@/engine';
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

export function CurrencyInput({
  id,
  value,
  onChange,
  allowNegative = false,
  placeholder = '0,00',
  className,
  disabled = false,
}: CurrencyInputProps) {
  const [negativeSign, setNegativeSign] = useState<boolean>(allowNegative && value < 0);
  const [text, setText] = useState<string>(() =>
    formatNumberAsBRLInput(allowNegative ? value : Math.max(0, value)),
  );

  useEffect(() => {
    const targetVal = allowNegative ? value : Math.max(0, value);
    if (allowNegative && targetVal < 0) {
      setNegativeSign(true);
    } else if (allowNegative && targetVal > 0) {
      setNegativeSign(false);
    }
    setText(formatNumberAsBRLInput(targetVal));
  }, [value, allowNegative]);

  const applySignedValue = (absValue: number, useNeg: boolean) => {
    if (!allowNegative) {
      onChange(absValue);
      return;
    }
    onChange(useNeg && absValue > 0 ? -absValue : absValue);
  };

  const handleToggleSign = () => {
    if (!allowNegative || disabled) return;
    const nextNeg = !negativeSign;
    setNegativeSign(nextNeg);
    const abs = Math.abs(value);
    if (abs > 0) {
      onChange(nextNeg ? -abs : abs);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!allowNegative || disabled) return;
    if (e.key === '-') {
      e.preventDefault();
      setNegativeSign(true);
      const abs = Math.abs(value);
      if (abs > 0) onChange(-abs);
    } else if (e.key === '+') {
      e.preventDefault();
      setNegativeSign(false);
      const abs = Math.abs(value);
      if (abs > 0) onChange(abs);
    }
  };

  const handleChange = (raw: string) => {
    let useNeg = negativeSign;
    if (allowNegative) {
      if (raw.includes('-')) {
        useNeg = true;
        setNegativeSign(true);
      } else if (raw.includes('+')) {
        useNeg = false;
        setNegativeSign(false);
      }
    }

    const { value: absValue, formatted } = formatDigitsAsBRL(raw);
    setText(formatted);
    applySignedValue(absValue, useNeg);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text');
    if (!pasted) return;
    const parsed = parseBRLInput(pasted);
    if (parsed === null) return;
    e.preventDefault();

    const useNeg = allowNegative && parsed < 0;
    const absValue = Math.abs(parsed);
    setNegativeSign(useNeg);
    setText(formatNumberAsBRLInput(absValue));
    applySignedValue(absValue, useNeg);
  };

  const isNegativeVisual = allowNegative && (value < 0 || negativeSign);

  return (
    <div className={cn('relative flex items-center gap-1.5', className)}>
      {allowNegative && (
        <button
          type="button"
          disabled={disabled}
          onClick={handleToggleSign}
          title={
            isNegativeVisual
              ? 'Saldo negativo (clique para mudar para positivo)'
              : 'Saldo positivo (clique para marcar como negativo)'
          }
          aria-label={
            isNegativeVisual
              ? 'Valor negativo — alternar sinal'
              : 'Valor positivo — alternar sinal'
          }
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
          inputMode="numeric"
          disabled={disabled}
          value={text}
          placeholder={placeholder}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          onChange={(e) => handleChange(e.target.value)}
          className={cn(
            'w-full rounded-xl border border-app-border bg-app-surface-2 py-2 pr-3 text-[13px] font-medium tabular-nums transition-colors placeholder:text-app-text-subtle focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 disabled:opacity-60',
            isNegativeVisual
              ? 'pl-11 text-rose-500 border-rose-500/35 focus:border-rose-500 focus:ring-rose-500/20'
              : 'pl-9',
          )}
        />
      </div>
    </div>
  );
}
