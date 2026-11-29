'use client';

import * as React from 'react';
import { History, PlusCircle, Sparkles, Wrench } from 'lucide-react';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { CURRENT_DB_SCHEMA_VERSION } from '@/db/database';
import {
  APP_VERSION,
  CHANGELOG_CHANGE_LABELS,
  CHANGELOG_ENTRIES,
  type ChangelogChangeType,
} from '@/domain/changelog';
import { formatIndonesianDate } from '@/domain/dates';
import { cn } from '@/lib/cn';

const CHANGE_TYPE_TONE: Record<ChangelogChangeType, BadgeTone> = {
  added: 'accent',
  improved: 'success',
  fixed: 'warning',
};

const CHANGE_TYPE_ICON = {
  added: PlusCircle,
  improved: Sparkles,
  fixed: Wrench,
} as const;

export default function ChangelogPage() {
  const [filterType, setFilterType] = React.useState<ChangelogChangeType | 'all'>('all');

  const visibleEntries = React.useMemo(() => {
    return CHANGELOG_ENTRIES.map((entry) => ({
      ...entry,
      changes:
        filterType === 'all'
          ? entry.changes
          : entry.changes.filter((c) => c.type === filterType),
    })).filter((entry) => entry.changes.length > 0);
  }, [filterType]);

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Header Summary */}
      <Card className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 text-[var(--accent-primary)] flex items-center justify-center shrink-0">
            <History className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-[var(--text-primary)]">
                Finora v{APP_VERSION}
              </h2>
              <Badge tone="accent">Versi Aktif</Badge>
              <Badge tone="neutral">Skema FinoraDB v{CURRENT_DB_SCHEMA_VERSION}</Badge>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1">
              Catatan rilis resmi pembaruan fitur, peningkatan performa, dan perbaikan aplikasi.
            </p>
          </div>
        </div>
      </Card>

      {/* Filter Bar */}
      <div className="inline-flex flex-wrap rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-1 gap-1">
        {(
          [
            ['all', 'Semua'],
            ['added', 'Fitur Baru'],
            ['improved', 'Peningkatan'],
            ['fixed', 'Perbaikan'],
          ] as const
        ).map(([val, label]) => (
          <button
            key={val}
            type="button"
            onClick={() => setFilterType(val)}
            className={cn(
              'px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer',
              filterType === val
                ? 'bg-[var(--accent-primary)] text-[var(--accent-foreground)] font-semibold'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Release Timeline */}
      <div className="space-y-5">
        {visibleEntries.map((entry) => (
          <Card key={entry.version} className="p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-lg font-bold text-[var(--text-primary)]">
                    v{entry.version}
                  </span>
                  {entry.version === APP_VERSION ? (
                    <Badge tone="accent">Terbaru</Badge>
                  ) : null}
                </div>
                <h3 className="text-sm sm:text-base font-semibold text-[var(--text-primary)]">
                  {entry.title}
                </h3>
              </div>
              <span className="text-xs font-medium text-[var(--text-secondary)] tabular-nums">
                {formatIndonesianDate(entry.date)}
              </span>
            </div>

            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              {entry.summary}
            </p>

            <div className="flex flex-wrap gap-1.5">
              {entry.highlights.map((tag) => (
                <span
                  key={tag}
                  className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-secondary)]"
                >
                  {tag}
                </span>
              ))}
            </div>

            <ul className="space-y-3 pt-1">
              {entry.changes.map((item) => {
                const Icon = CHANGE_TYPE_ICON[item.type];
                return (
                  <li
                    key={item.title}
                    className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3.5 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={CHANGE_TYPE_TONE[item.type]}>
                        <Icon className="w-3 h-3" aria-hidden="true" />
                        {CHANGELOG_CHANGE_LABELS[item.type]}
                      </Badge>
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        {item.title}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      {item.description}
                    </p>
                  </li>
                );
              })}
            </ul>
          </Card>
        ))}
      </div>
    </div>
  );
}
