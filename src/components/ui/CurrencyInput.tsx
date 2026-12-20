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

export function CurrencyInput({
  id,
  value,
  onChange,
  allowNegative = false,
  placeholder = '0,00',
  className,
  disabled = false,
}: CurrencyInputProps) {
  const [text, setText] = useState<string>(() =>
    value === 0 ? '' : value.toFixed(2).replace('.', ','),
  );
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setText(value === 0 ? '' : value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    }
  }, [value, focused]);

  const handleChange = (raw: string) => {
    setText(raw);
    if (!raw.trim()) {
      onChange(0);
      return;
    }
    const parsed = parseBRLInput(raw);
    if (parsed !== null) {
      if (!allowNegative && parsed < 0) return;
      onChange(parsed);
    }
  };

  return (
    <div className={cn('relative flex items-center', className)}>
      <span className="pointer-events-none absolute left-3 text-[12px] font-medium text-app-text-subtle">
        R$
      </span>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        disabled={disabled}
        value={text}
        placeholder={placeholder}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          const parsed = parseBRLInput(text);
          if (parsed !== null && (allowNegative || parsed >= 0)) {
            onChange(parsed);
            setText(
              parsed === 0
                ? ''
                : parsed.toLocaleString('pt-BR', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  }),
            );
          } else {
            setText(
              value === 0
                ? ''
                : value.toLocaleString('pt-BR', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  }),
            );
          }
        }}
        onChange={(e) => handleChange(e.target.value)}
        className="w-full rounded-xl border border-app-border bg-app-surface-2 py-2 pl-9 pr-3 text-[13px] font-medium tabular-nums transition-colors placeholder:text-app-text-subtle focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 disabled:opacity-60"
      />
    </div>
  );
}
