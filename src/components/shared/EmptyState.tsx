import type { LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/Button';

export function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  secondaryActionLabel,
  onSecondaryAction,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 px-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
      <div className="w-10 h-10 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-secondary)] mb-3.5">
        <Icon className="w-5 h-5" aria-hidden="true" strokeWidth={1.75} />
      </div>
      <h3 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
        {title}
      </h3>
      <p className="mt-1.5 text-sm text-[var(--text-secondary)] max-w-md leading-relaxed">
        {description}
      </p>
      {actionLabel || secondaryActionLabel ? (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          {actionLabel && onAction ? (
            <Button onClick={onAction}>{actionLabel}</Button>
          ) : null}
          {secondaryActionLabel && onSecondaryAction ? (
            <Button variant="secondary" onClick={onSecondaryAction}>
              {secondaryActionLabel}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
