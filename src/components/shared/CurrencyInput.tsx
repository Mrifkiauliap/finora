'use client';

import * as React from 'react';
import { Calculator } from 'lucide-react';
import { useOptionalAppContext } from '@/components/providers/AppProviders';
import { formatIdrInputDisplay, parseIdrDigits } from '@/domain/money';
import { cn } from '@/lib/cn';
import { CalculatorKeypadSheet } from './CalculatorKeypadSheet';

export interface CurrencyInputProps {
  id: string;
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  error?: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  helperText?: string;
}

export function CurrencyInput({
  id,
  label,
  value,
  onChange,
  error,
  placeholder = '0',
  disabled = false,
  required = false,
  helperText,
}: CurrencyInputProps) {
  const appCtx = useOptionalAppContext();
  const keypadEnabled = appCtx ? appCtx.useCalculatorKeypad : false;

  const [sheetOpen, setSheetOpen] = React.useState(false);
  const [isMobileViewport, setIsMobileViewport] = React.useState(false);

  React.useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 767px), (pointer: coarse)');
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const errorId = `${id}-error`;
  const helperId = `${id}-helper`;
  const displayValue = formatIdrInputDisplay(value);
  const useMobileKeypadOnly = keypadEnabled && isMobileViewport;

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (useMobileKeypadOnly) return;
    const parsed = parseIdrDigits(e.target.value);
    onChange(parsed);
  };

  return (
    <div className="space-y-1.5">
      <label
        htmlFor={id}
        className="block text-sm font-medium text-[var(--text-primary)]"
      >
        {label}
        {required ? <span className="text-[var(--status-danger-text)] ml-1">*</span> : null}
      </label>
      <div className="relative flex items-center">
        <span
          aria-hidden="true"
          className="absolute left-3.5 text-sm font-semibold text-[var(--text-secondary)] select-none pointer-events-none"
        >
          Rp
        </span>
        <input
          id={id}
          type="text"
          readOnly={useMobileKeypadOnly}
          inputMode={useMobileKeypadOnly ? 'none' : 'numeric'}
          autoComplete="off"
          value={displayValue}
          onChange={handleChange}
          onClick={() => {
            if (useMobileKeypadOnly && !disabled) {
              setSheetOpen(true);
            }
          }}
          onKeyDown={(e) => {
            if (useMobileKeypadOnly && !disabled && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              setSheetOpen(true);
            }
          }}
          placeholder={placeholder}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : helperText ? helperId : undefined}
          className={cn(
            'w-full h-11 sm:h-10 pl-10 rounded-lg text-sm tabular-nums font-medium bg-[var(--bg-canvas)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] border transition-[border-color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--bg-surface)] disabled:opacity-50',
            keypadEnabled ? 'pr-12 sm:pr-11' : 'pr-3.5',
            useMobileKeypadOnly ? 'cursor-pointer' : '',
            error
              ? 'border-[var(--status-danger)] focus-visible:ring-[var(--status-danger)]'
              : 'border-[var(--border-control)] hover:border-[var(--text-muted)] focus:border-[var(--accent-primary)] focus-visible:ring-[var(--accent-primary)]'
          )}
        />
        {keypadEnabled && !disabled ? (
          <button
            type="button"
            aria-label={`Buka kalkulator nominal untuk ${label}`}
            title="Buka kalkulator nominal"
            onClick={() => setSheetOpen(true)}
            className="absolute right-1 h-9 w-9 sm:h-8 sm:w-8 rounded-md flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--accent-primary)] hover:bg-[var(--bg-elevated)] active:scale-95 transition-colors cursor-pointer"
          >
            <Calculator className="w-4 h-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {error ? (
        <p id={errorId} className="text-xs text-[var(--status-danger-text)]">
          {error}
        </p>
      ) : helperText ? (
        <p id={helperId} className="text-xs text-[var(--text-secondary)]">
          {helperText}
        </p>
      ) : null}

      {keypadEnabled ? (
        <CalculatorKeypadSheet
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          title={label}
          initialValue={value}
          onConfirm={onChange}
        />
      ) : null}
    </div>
  );
}
