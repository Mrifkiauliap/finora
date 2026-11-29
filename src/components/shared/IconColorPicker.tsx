'use client';

import * as React from 'react';
import { CATEGORY_COLORS } from '@/domain/constants';
import { cn } from '@/lib/cn';
import { CategoryIcon } from './CategoryIcon';

export interface IconColorPickerProps {
  icons: readonly string[];
  selectedIcon: string;
  onSelectIcon: (icon: string) => void;
  selectedColor: string;
  onSelectColor: (color: string) => void;
  previewLabel?: string;
}

export function IconColorPicker({
  icons,
  selectedIcon,
  onSelectIcon,
  selectedColor,
  onSelectColor,
  previewLabel = 'Pratinjau',
}: IconColorPickerProps) {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
        <span
          className="w-10 h-10 rounded-full flex items-center justify-center border shrink-0"
          style={{
            backgroundColor: `${selectedColor}20`,
            borderColor: `${selectedColor}45`,
            color: selectedColor,
          }}
        >
          <CategoryIcon name={selectedIcon} className="w-5 h-5" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
            Pratinjau Ikon & Warna
          </p>
          <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
            {previewLabel}
          </p>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="block text-sm font-medium text-[var(--text-primary)]">
            Ikon
          </span>
          <span className="text-xs text-[var(--text-secondary)] tabular-nums">
            {icons.length} pilihan
          </span>
        </div>
        <div className="max-h-44 overflow-y-auto grid grid-cols-6 sm:grid-cols-8 gap-2 p-1 rounded-xl bg-[var(--bg-surface)]/50 border border-[var(--border-subtle)]">
          {icons.map((ic) => (
            <button
              key={ic}
              type="button"
              aria-label={`Pilih ikon ${ic}`}
              aria-pressed={selectedIcon === ic}
              onClick={() => onSelectIcon(ic)}
              className={cn(
                'h-10 rounded-lg border flex items-center justify-center transition-colors cursor-pointer',
                selectedIcon === ic
                  ? 'bg-emerald-500/20 border-[var(--accent-primary)] text-[var(--accent-primary)]'
                  : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              <CategoryIcon name={ic} className="w-4 h-4" />
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <span className="block text-sm font-medium text-[var(--text-primary)]">
          Warna
        </span>
        <div className="flex flex-wrap gap-2">
          {CATEGORY_COLORS.map((col) => (
            <button
              key={col}
              type="button"
              aria-label={`Pilih warna ${col}`}
              aria-pressed={selectedColor === col}
              onClick={() => onSelectColor(col)}
              className={cn(
                'w-8 h-8 rounded-full border-2 transition-transform cursor-pointer',
                selectedColor === col
                  ? 'border-[var(--text-primary)] scale-110'
                  : 'border-transparent'
              )}
              style={{ backgroundColor: col }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
