'use client';

import type { LucideIcon } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { cn } from '@/lib/cn';
import { MoneyText } from './MoneyText';

export function KpiSummaryCard({
  title,
  amount,
  formattedValue,
  subtitle,
  icon: Icon,
  tone = 'default',
  masked = false,
  loading = false,
}: {
  title: string;
  amount?: number;
  formattedValue?: string;
  subtitle?: string;
  icon: LucideIcon;
  tone?: 'default' | 'accent' | 'income' | 'expense' | 'warning';
  masked?: boolean;
  loading?: boolean;
}) {
  if (loading) {
    return (
      <Card className="p-4 sm:p-5 animate-pulse flex flex-col justify-between">
        <div className="flex items-center justify-between gap-2">
          <div className="h-3.5 w-24 rounded bg-[var(--bg-elevated)]" />
          <div className="h-4 w-4 rounded bg-[var(--bg-elevated)]" />
        </div>
        <div className="h-7 w-36 rounded bg-[var(--bg-elevated)] mt-3" />
        <div className="h-3 w-28 rounded bg-[var(--bg-elevated)] mt-3" />
      </Card>
    );
  }

  const iconToneClass =
    tone === 'accent'
      ? 'text-[var(--accent-primary)]'
      : tone === 'income'
        ? 'text-[var(--status-success)]'
        : tone === 'expense'
          ? 'text-[var(--status-danger-text)]'
          : tone === 'warning'
            ? 'text-[var(--status-warning)]'
            : 'text-[var(--text-muted)]';

  return (
    <Card className="p-4 sm:p-5 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-[var(--text-secondary)] truncate">
            {title}
          </p>
          <Icon
            className={cn('w-4 h-4 shrink-0', iconToneClass)}
            aria-hidden="true"
            strokeWidth={1.75}
          />
        </div>
        <div className="mt-2">
          {amount !== undefined ? (
            <MoneyText
              amount={amount}
              variant={
                tone === 'income'
                  ? 'income'
                  : tone === 'expense'
                    ? 'expense'
                    : 'balance'
              }
              masked={masked}
              size="lg"
              className="text-base sm:text-lg xl:text-xl font-bold tracking-tight"
            />
          ) : (
            <span className="tabular-nums whitespace-nowrap text-base sm:text-lg xl:text-xl font-bold tracking-tight text-[var(--text-primary)]">
              {formattedValue ?? '-'}
            </span>
          )}
        </div>
      </div>
      {subtitle ? (
        <p className="ui-sub mt-2.5 pt-2 border-t border-[var(--border-subtle)]/70 text-xs text-[var(--text-secondary)] truncate">
          {subtitle}
        </p>
      ) : null}
    </Card>
  );
}
