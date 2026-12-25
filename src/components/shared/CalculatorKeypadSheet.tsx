'use client';

import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Check, Delete, X } from 'lucide-react';
import {
  evaluateCalculatorExpression,
  formatCalculatorExpressionDisplay,
  type CalculatorOp,
} from '@/domain/calculator';
import { MAX_IDR_AMOUNT } from '@/domain/constants';
import { formatIdr } from '@/domain/money';
import { cn } from '@/lib/cn';

const OPS: CalculatorOp[] = ['+', '-', '*', '/'];

function isOperatorChar(ch: string | undefined): boolean {
  return Boolean(ch && OPS.includes(ch as CalculatorOp));
}

export interface CalculatorKeypadSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  initialValue: number | null;
  onConfirm: (value: number | null) => void;
}

export function CalculatorKeypadSheet({
  open,
  onOpenChange,
  title,
  initialValue,
  onConfirm,
}: CalculatorKeypadSheetProps) {
  const [expr, setExpr] = React.useState('');

  React.useEffect(() => {
    if (open) {
      setExpr(initialValue && initialValue > 0 ? String(Math.trunc(initialValue)) : '');
    }
  }, [open, initialValue]);

  const evaluation = React.useMemo(
    () => evaluateCalculatorExpression(expr),
    [expr]
  );

  const hasOperator = React.useMemo(
    () => /[+\-*/]/.test(expr.replace(/^-/, '')),
    [expr]
  );

  const appendDigits = (digits: string) => {
    setExpr((prev) => {
      if (prev.length >= 36) return prev;
      if (!prev) {
        return digits === '000' || digits === '0' ? '0' : digits;
      }
      // Ambil segmen angka terakhir setelah operator
      const lastOpIdx = Math.max(
        prev.lastIndexOf('+'),
        prev.lastIndexOf('-'),
        prev.lastIndexOf('*'),
        prev.lastIndexOf('/')
      );
      const currentSegment = prev.slice(lastOpIdx + 1);
      if (currentSegment === '0') {
        if (digits === '0' || digits === '000') return prev;
        return `${prev.slice(0, lastOpIdx + 1)}${digits}`;
      }
      if (!currentSegment && digits === '000') {
        return `${prev}0`;
      }
      return `${prev}${digits}`;
    });
  };

  const appendOperator = (op: CalculatorOp) => {
    setExpr((prev) => {
      if (!prev) return '';
      const lastChar = prev[prev.length - 1];
      if (isOperatorChar(lastChar)) {
        return `${prev.slice(0, -1)}${op}`;
      }
      return `${prev}${op}`;
    });
  };

  const handleBackspace = () => {
    setExpr((prev) => prev.slice(0, -1));
  };

  const handleClear = () => {
    setExpr('');
  };

  const handleEvaluateInPlace = () => {
    const res = evaluateCalculatorExpression(expr);
    if (!res.ok) return;
    setExpr(res.value > 0 ? String(res.value) : '');
  };

  const handleQuickAdd = (delta: number) => {
    const res = evaluateCalculatorExpression(expr);
    const base = res.ok ? res.value : 0;
    const next = Math.min(MAX_IDR_AMOUNT, base + delta);
    setExpr(String(next));
  };

  const handleConfirm = () => {
    const res = evaluateCalculatorExpression(expr);
    if (!res.ok) return;
    onConfirm(res.value > 0 ? res.value : null);
    onOpenChange(false);
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="finora-overlay-in fixed inset-0 z-50 bg-slate-950/55" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="finora-sheet-up fixed inset-x-0 bottom-0 sm:inset-auto sm:left-1/2 sm:bottom-6 sm:-translate-x-1/2 z-50 w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl bg-[var(--bg-popover)] border-t sm:border border-[var(--border-subtle)] shadow-[var(--overlay-shadow)] overflow-hidden pb-[env(safe-area-inset-bottom)]"
        >
          {/* Drag Handle (Mobile) */}
          <div
            aria-hidden="true"
            className="w-10 h-1 rounded-full bg-[var(--border-control)]/70 mx-auto mt-2.5 sm:hidden"
          />

          {/* Header */}
          <div className="px-4 pt-2.5 pb-2 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)]">
            <DialogPrimitive.Title className="text-sm font-semibold text-[var(--text-primary)] truncate">
              {title}
            </DialogPrimitive.Title>
            <DialogPrimitive.Close
              aria-label="Tutup kalkulator nominal"
              className="h-10 w-10 sm:h-8 sm:w-8 -mr-1 rounded-lg inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] active:scale-95 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </DialogPrimitive.Close>
          </div>

          {/* Display Screen */}
          <div className="px-4 py-3 bg-[var(--bg-canvas)] border-b border-[var(--border-subtle)] space-y-2">
            <div className="text-right space-y-0.5 min-h-[54px] flex flex-col justify-end">
              <p
                className={cn(
                  'tabular-nums break-all leading-tight',
                  hasOperator
                    ? 'text-sm text-[var(--text-secondary)]'
                    : 'text-2xl font-bold text-[var(--text-primary)]'
                )}
              >
                {expr ? formatCalculatorExpressionDisplay(expr) : '0'}
              </p>

              {!evaluation.ok ? (
                <p className="text-xs font-medium text-[var(--status-danger-text)]">
                  {evaluation.error}
                </p>
              ) : hasOperator ? (
                <p className="text-xl font-bold tabular-nums text-[var(--accent-primary)]">
                  = {formatIdr(evaluation.value)}
                </p>
              ) : (
                <p className="text-xs text-[var(--text-secondary)] tabular-nums">
                  {evaluation.value > 0 ? formatIdr(evaluation.value) : 'Masukkan nominal'}
                </p>
              )}
            </div>

            {/* Quick Nominal Chips */}
            <div className="flex items-center gap-1.5 justify-end">
              {[
                { label: '+10rb', value: 10_000 },
                { label: '+50rb', value: 50_000 },
                { label: '+100rb', value: 100_000 },
              ].map((chip) => (
                <button
                  key={chip.value}
                  type="button"
                  onClick={() => handleQuickAdd(chip.value)}
                  className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--accent-primary)] hover:border-[var(--accent-primary)]/50 transition-colors cursor-pointer tabular-nums"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          {/* 4x5 Calculator Keypad */}
          <div className="p-3 grid grid-cols-4 gap-2 bg-[var(--bg-surface)]">
            {/* Row 1 */}
            <button
              type="button"
              onClick={handleClear}
              className="h-12 sm:h-11 rounded-xl bg-red-500/10 text-[var(--status-danger-text)] font-bold text-base hover:bg-red-500/20 active:scale-95 transition-all cursor-pointer"
            >
              C
            </button>
            <button
              type="button"
              aria-label="Hapus satu digit"
              onClick={handleBackspace}
              className="h-12 sm:h-11 rounded-xl bg-[var(--bg-elevated)] text-[var(--text-primary)] flex items-center justify-center hover:bg-[var(--border-subtle)] active:scale-95 transition-all cursor-pointer"
            >
              <Delete className="w-5 h-5" />
            </button>
            <button
              type="button"
              aria-label="Bagi"
              onClick={() => appendOperator('/')}
              className="h-12 sm:h-11 rounded-xl bg-emerald-500/15 text-[var(--accent-primary)] font-bold text-lg hover:bg-emerald-500/25 active:scale-95 transition-all cursor-pointer"
            >
              ÷
            </button>
            <button
              type="button"
              aria-label="Kali"
              onClick={() => appendOperator('*')}
              className="h-12 sm:h-11 rounded-xl bg-emerald-500/15 text-[var(--accent-primary)] font-bold text-lg hover:bg-emerald-500/25 active:scale-95 transition-all cursor-pointer"
            >
              ×
            </button>

            {/* Row 2 */}
            {['7', '8', '9'].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => appendDigits(d)}
                className="h-12 sm:h-11 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-semibold text-lg tabular-nums hover:bg-[var(--bg-elevated)] active:scale-95 transition-all cursor-pointer"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              aria-label="Kurang"
              onClick={() => appendOperator('-')}
              className="h-12 sm:h-11 rounded-xl bg-emerald-500/15 text-[var(--accent-primary)] font-bold text-lg hover:bg-emerald-500/25 active:scale-95 transition-all cursor-pointer"
            >
              −
            </button>

            {/* Row 3 */}
            {['4', '5', '6'].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => appendDigits(d)}
                className="h-12 sm:h-11 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-semibold text-lg tabular-nums hover:bg-[var(--bg-elevated)] active:scale-95 transition-all cursor-pointer"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              aria-label="Tambah"
              onClick={() => appendOperator('+')}
              className="h-12 sm:h-11 rounded-xl bg-emerald-500/15 text-[var(--accent-primary)] font-bold text-lg hover:bg-emerald-500/25 active:scale-95 transition-all cursor-pointer"
            >
              +
            </button>

            {/* Row 4 */}
            {['1', '2', '3'].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => appendDigits(d)}
                className="h-12 sm:h-11 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-semibold text-lg tabular-nums hover:bg-[var(--bg-elevated)] active:scale-95 transition-all cursor-pointer"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              aria-label="Hitung hasil"
              onClick={handleEvaluateInPlace}
              className="h-12 sm:h-11 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-bold text-lg hover:bg-[var(--border-subtle)] active:scale-95 transition-all cursor-pointer"
            >
              =
            </button>

            {/* Row 5 */}
            <button
              type="button"
              onClick={() => appendDigits('0')}
              className="h-12 sm:h-11 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-semibold text-lg tabular-nums hover:bg-[var(--bg-elevated)] active:scale-95 transition-all cursor-pointer"
            >
              0
            </button>
            <button
              type="button"
              onClick={() => appendDigits('000')}
              className="h-12 sm:h-11 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-semibold text-base tabular-nums hover:bg-[var(--bg-elevated)] active:scale-95 transition-all cursor-pointer"
            >
              000
            </button>
            <button
              type="button"
              disabled={!evaluation.ok}
              onClick={handleConfirm}
              className="col-span-2 h-12 sm:h-11 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)] font-bold text-sm inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
            >
              <Check className="w-4 h-4" aria-hidden="true" />
              Gunakan
            </button>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
