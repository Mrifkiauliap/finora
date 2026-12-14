'use client';

import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Keyboard, X } from 'lucide-react';

interface ShortcutEntry {
  id: string;
  label: string;
  description: string;
  keys: string[];
}

export function KeyboardShortcutsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [modKey, setModKey] = React.useState('Ctrl');

  React.useEffect(() => {
    if (
      typeof navigator !== 'undefined' &&
      /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent)
    ) {
      setModKey('⌘');
    }
  }, []);

  const sections: Array<{ title: string; items: ShortcutEntry[] }> = [
    {
      title: 'Navigasi & Aksi Global',
      items: [
        {
          id: 'cmd-palette',
          label: 'Pencarian Global & Perintah',
          description: 'Buka Command Palette untuk mencari transaksi, akun, atau menu',
          keys: [modKey, 'K'],
        },
        {
          id: 'new-tx',
          label: 'Catat Transaksi Baru',
          description: 'Buka formulir pencatatan transaksi (di luar kolom input)',
          keys: ['N'],
        },
        {
          id: 'toggle-sidebar',
          label: 'Lipat / Buka Sidebar',
          description: 'Ubah sidebar desktop antara tampilan penuh dan ikon ringkas',
          keys: ['['],
        },
        {
          id: 'open-shortcuts',
          label: 'Panduan Pintasan',
          description: 'Tampilkan daftar referensi pintasan keyboard ini',
          keys: ['?'],
        },
      ],
    },
    {
      title: 'Dialog & Palet Perintah',
      items: [
        {
          id: 'dialog-arrows',
          label: 'Navigasi Daftar Perintah',
          description: 'Pindah antar-opsi saat Command Palette terbuka',
          keys: ['↑', '↓'],
        },
        {
          id: 'dialog-enter',
          label: 'Pilih Perintah Aktif',
          description: 'Jalankan aksi atau buka halaman yang disorot',
          keys: ['Enter'],
        },
        {
          id: 'dialog-esc',
          label: 'Tutup Dialog',
          description: 'Tutup modal, sheet navigasi, atau Command Palette aktif',
          keys: ['Esc'],
        },
      ],
    },
  ];

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-slate-950/60" />
        <DialogPrimitive.Content className="fixed z-50 left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[calc(100%-2rem)] max-w-md rounded-2xl bg-[var(--bg-popover)] border border-[var(--border-subtle)] shadow-[var(--overlay-shadow)] overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div
                aria-hidden="true"
                className="w-9 h-9 rounded-[10px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-primary)] shrink-0 mt-0.5"
              >
                <Keyboard className="w-4 h-4" strokeWidth={1.75} />
              </div>
              <div className="min-w-0">
                <DialogPrimitive.Title className="text-base font-bold text-[var(--text-primary)] leading-snug">
                  Pintasan Keyboard
                </DialogPrimitive.Title>
                <DialogPrimitive.Description className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Pintasan satu tombol aktif saat kursor tidak berada di kolom input.
                </DialogPrimitive.Description>
              </div>
            </div>
            <DialogPrimitive.Close
              aria-label="Tutup panduan pintasan keyboard"
              className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </DialogPrimitive.Close>
          </div>

          <div className="px-5 py-4 max-h-[65dvh] overflow-y-auto space-y-5">
            {sections.map((section) => (
              <section key={section.title} aria-label={section.title}>
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)] mb-2">
                  {section.title}
                </h3>
                <ul className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
                  {section.items.map((item) => (
                    <li
                      key={item.id}
                      className="py-2.5 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[var(--text-primary)] leading-snug">
                          {item.label}
                        </p>
                        <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                          {item.description}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {item.keys.map((key) => (
                          <kbd
                            key={key}
                            className="min-w-[26px] h-6 px-1.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] font-mono font-medium text-[var(--text-primary)] inline-flex items-center justify-center tabular-nums"
                          >
                            {key}
                          </kbd>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>

          <div className="px-5 py-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
            <span>Tekan Esc untuk menutup</span>
            <span className="font-mono">Finora Desktop</span>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
