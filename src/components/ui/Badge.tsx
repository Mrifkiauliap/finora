import * as React from 'react';
import { cn } from '@/lib/cn';

export type BadgeTone = 'neutral' | 'success' | 'warning' | 'danger' | 'accent';

const toneClasses: Record<BadgeTone, string> = {
  neutral:
    'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)]',
  accent:
    'bg-[var(--brand-subtle)] text-[var(--accent-primary)] border-[var(--brand-soft)]',
  success:
    'bg-green-500/12 text-[var(--status-success)] border-green-500/25',
  warning:
    'bg-amber-500/12 text-[var(--status-warning-text)] border-amber-500/25',
  danger:
    'bg-red-500/12 text-[var(--status-danger-text)] border-red-500/25',
};

export function Badge({
  tone = 'neutral',
  className,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap shrink-0',
        toneClasses[tone],
        className
      )}
    >
      {children}
    </span>
  );
}
