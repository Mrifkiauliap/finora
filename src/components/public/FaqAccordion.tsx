'use client';

import * as React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface FaqItem {
  question: string;
  answer: string;
}

export function FaqAccordion({ items }: { items: FaqItem[] }) {
  const [openIndex, setOpenIndex] = React.useState<number | null>(0);
  const baseId = React.useId();

  return (
    <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] overflow-hidden">
      {items.map((item, idx) => {
        const isOpen = openIndex === idx;
        const panelId = `${baseId}-panel-${idx}`;
        const buttonId = `${baseId}-btn-${idx}`;
        const indexLabel = String(idx + 1).padStart(2, '0');

        return (
          <div key={item.question}>
            <button
              id={buttonId}
              type="button"
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() => setOpenIndex(isOpen ? null : idx)}
              className="w-full min-h-14 px-5 sm:px-6 py-4 text-left flex items-start sm:items-center justify-between gap-4 text-sm sm:text-base font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]/60 transition-colors cursor-pointer"
            >
              <span className="flex items-baseline gap-3.5 min-w-0">
                <span
                  aria-hidden="true"
                  className="font-mono text-xs font-medium tabular-nums text-[var(--text-secondary)] shrink-0"
                >
                  {indexLabel}
                </span>
                <span>{item.question}</span>
              </span>
              <ChevronDown
                className={cn(
                  'w-4 h-4 shrink-0 mt-1 sm:mt-0 text-[var(--text-secondary)] transition-transform duration-150',
                  isOpen && 'rotate-180 text-[var(--accent-primary)]'
                )}
                aria-hidden="true"
              />
            </button>
            {isOpen ? (
              <div
                id={panelId}
                role="region"
                aria-labelledby={buttonId}
                className="px-5 sm:px-6 pb-5 pt-1 sm:pl-14 text-sm leading-relaxed text-[var(--text-secondary)]"
              >
                {item.answer}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
