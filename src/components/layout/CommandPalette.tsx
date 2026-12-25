'use client';

import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { useRouter } from 'next/navigation';
import {
  ArrowLeftRight,
  BarChart3,
  CalendarDays,
  ClipboardCheck,
  DatabaseBackup,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Globe,
  HandCoins,
  History,
  Keyboard,
  LayoutDashboard,
  Lock,
  Moon,
  PanelLeft,
  PieChart,
  Plus,
  RefreshCw,
  Repeat,
  ScanLine,
  Search,
  Settings,
  Sun,
  Tags,
  Target,
  TrendingUp,
  Upload,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { db } from '@/db/database';
import { formatIndonesianDate } from '@/domain/dates';
import { formatIdr } from '@/domain/money';
import { cn } from '@/lib/cn';

type CommandGroup = 'Aksi Cepat' | 'Data Lokal' | 'Navigasi' | 'Pengaturan';

interface CommandItem {
  id: string;
  group: CommandGroup;
  label: string;
  keywords: string[];
  icon: LucideIcon;
  shortcut?: string;
  onSelect: () => void;
}

const GROUP_ORDER: CommandGroup[] = ['Aksi Cepat', 'Data Lokal', 'Navigasi', 'Pengaturan'];

export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const {
    resolvedTheme,
    setThemePreference,
    uiDensity,
    setUiDensity,
    canInstallPwa,
    promptInstallPwa,
    isMasked,
    togglePrivacyMask,
    isPinLockEnabled,
    lockAppNow,
  } = useAppContext();
  const [query, setQuery] = React.useState('');
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [liveItems, setLiveItems] = React.useState<CommandItem[]>([]);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const itemRefs = React.useRef<Record<string, HTMLButtonElement | null>>({});
  const routerRef = React.useRef(router);
  routerRef.current = router;

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(!open);
        return;
      }

      if (!open && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'n') {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target?.isContentEditable
        ) {
          return;
        }
        e.preventDefault();
        router.push('/app/transactions/new');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onOpenChange, router]);

  React.useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setLiveItems([]);
    }
  }, [open]);

  React.useEffect(() => {
    const trimmed = query.trim().toLowerCase();
    if (!open || trimmed.length < 2) {
      setLiveItems((prev) => (prev.length === 0 ? prev : []));
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const [transactions, accounts, categories, debts, goals] = await Promise.all([
            db.transactions.toArray(),
            db.accounts.toArray(),
            db.categories.toArray(),
            db.debts.toArray(),
            db.financialGoals.toArray(),
          ]);

          if (cancelled) return;

          const categoryMap = new Map(categories.map((c) => [c.id, c.name]));
          const accountMap = new Map(accounts.map((a) => [a.id, a.name]));
          const results: CommandItem[] = [];

          const matchedAccounts = accounts
            .filter(
              (a) =>
                a.name.toLowerCase().includes(trimmed) ||
                a.provider.toLowerCase().includes(trimmed)
            )
            .slice(0, 3);

          for (const acc of matchedAccounts) {
            results.push({
              id: `live-acc-${acc.id}`,
              group: 'Data Lokal',
              label: `Akun: ${acc.name}${acc.provider ? ` (${acc.provider})` : ''}`,
              keywords: [],
              icon: Wallet,
              shortcut: 'Akun',
              onSelect: () => routerRef.current.push(`/app/accounts/${acc.id}`),
            });
          }

          const matchedTxs = transactions
            .filter((tx) => {
              const catName = categoryMap.get(tx.categoryId) ?? '';
              const accName = accountMap.get(tx.accountId) ?? '';
              return (
                tx.note.toLowerCase().includes(trimmed) ||
                catName.toLowerCase().includes(trimmed) ||
                accName.toLowerCase().includes(trimmed) ||
                String(tx.amount).includes(trimmed)
              );
            })
            .sort((a, b) => b.date.localeCompare(a.date))
            .slice(0, 5);

          for (const tx of matchedTxs) {
            const catName = categoryMap.get(tx.categoryId) ?? 'Transaksi';
            const amountText = isMasked ? 'Rp •••••' : formatIdr(tx.amount);
            const titlePart = tx.note ? `${tx.note} (${catName})` : catName;
            results.push({
              id: `live-tx-${tx.id}`,
              group: 'Data Lokal',
              label: `${titlePart} • ${amountText} • ${formatIndonesianDate(tx.date)}`,
              keywords: [],
              icon: ArrowLeftRight,
              shortcut: tx.type === 'income' ? 'Masuk' : 'Keluar',
              onSelect: () => routerRef.current.push(`/app/transactions/${tx.id}/edit`),
            });
          }

          const matchedDebts = debts
            .filter(
              (d) =>
                d.personName.toLowerCase().includes(trimmed) ||
                d.note.toLowerCase().includes(trimmed)
            )
            .slice(0, 3);

          for (const d of matchedDebts) {
            const amountText = isMasked ? 'Rp •••••' : formatIdr(d.totalAmount);
            results.push({
              id: `live-debt-${d.id}`,
              group: 'Data Lokal',
              label: `${d.direction === 'payable' ? 'Utang' : 'Piutang'}: ${d.personName} • ${amountText}`,
              keywords: [],
              icon: HandCoins,
              shortcut: d.status === 'settled' ? 'Lunas' : 'Aktif',
              onSelect: () => routerRef.current.push('/app/debts'),
            });
          }

          const matchedGoals = goals
            .filter((g) => g.name.toLowerCase().includes(trimmed))
            .slice(0, 3);

          for (const g of matchedGoals) {
            results.push({
              id: `live-goal-${g.id}`,
              group: 'Data Lokal',
              label: `Target: ${g.name}`,
              keywords: [],
              icon: Target,
              shortcut: 'Target',
              onSelect: () => routerRef.current.push('/app/goals'),
            });
          }

          if (!cancelled) {
            setLiveItems(results);
          }
        } catch {
          if (!cancelled) {
            setLiveItems((prev) => (prev.length === 0 ? prev : []));
          }
        }
      })();
    }, 150);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isMasked, open, query]);

  const items = React.useMemo<CommandItem[]>(
    () => [
      {
        id: 'quick-new-tx',
        group: 'Aksi Cepat',
        label: 'Catat Transaksi Baru',
        keywords: ['tambah', 'pemasukan', 'pengeluaran', 'new', 'add'],
        icon: Plus,
        shortcut: 'N',
        onSelect: () => router.push('/app/transactions/new'),
      },
      {
        id: 'quick-scan-receipt',
        group: 'Aksi Cepat',
        label: 'Scan Struk / Screenshot',
        keywords: ['scan', 'struk', 'ocr', 'screenshot', 'ss', 'nota', 'foto', 'bukti'],
        icon: ScanLine,
        onSelect: () => router.push('/app/transactions/new?scan=1'),
      },
      {
        id: 'quick-import-csv',
        group: 'Aksi Cepat',
        label: 'Impor Transaksi CSV',
        keywords: ['csv', 'impor', 'import', 'excel', 'unggahan'],
        icon: Upload,
        onSelect: () => router.push('/app/transactions/import'),
      },
      {
        id: 'quick-privacy-mask',
        group: 'Aksi Cepat',
        label: isMasked ? 'Tampilkan Nominal Saldo' : 'Sembunyikan Nominal Saldo',
        keywords: ['privasi', 'mask', 'saldo', 'blur'],
        icon: isMasked ? Eye : EyeOff,
        onSelect: () => void togglePrivacyMask(),
      },
      {
        id: 'quick-theme',
        group: 'Aksi Cepat',
        label: resolvedTheme === 'dark' ? 'Beralih ke Mode Terang' : 'Beralih ke Mode Gelap',
        keywords: ['tema', 'theme', 'dark', 'light'],
        icon: resolvedTheme === 'dark' ? Sun : Moon,
        onSelect: () => void setThemePreference(resolvedTheme === 'dark' ? 'light' : 'dark'),
      },
      {
        id: 'quick-density',
        group: 'Aksi Cepat',
        label: `Gaya Tampilan (${
          uiDensity === 'minimal' ? 'Minimalis' : uiDensity === 'detailed' ? 'Lengkap' : 'Standar'
        }): Ganti Mode`,
        keywords: ['minimalis', 'standar', 'lengkap', 'tampilan', 'density', 'padat'],
        icon: LayoutDashboard,
        onSelect: () => {
          const next =
            uiDensity === 'minimal'
              ? 'standard'
              : uiDensity === 'standard'
              ? 'detailed'
              : 'minimal';
          void setUiDensity(next);
        },
      },
      {
        id: 'quick-toggle-sidebar',
        group: 'Aksi Cepat',
        label: 'Lipat / Buka Sidebar ([)',
        keywords: ['sidebar', 'lipat', 'buka', 'navigasi', 'panel'],
        icon: PanelLeft,
        shortcut: '[',
        onSelect: () => {
          window.dispatchEvent(new CustomEvent('finora:toggle-sidebar'));
        },
      },
      {
        id: 'quick-shortcuts',
        group: 'Aksi Cepat',
        label: 'Panduan Pintasan Keyboard (?)',
        keywords: ['shortcut', 'pintasan', 'keyboard', 'bantuan', 'hotkey'],
        icon: Keyboard,
        shortcut: '?',
        onSelect: () => {
          window.setTimeout(() => {
            window.dispatchEvent(new CustomEvent('finora:open-shortcuts'));
          }, 10);
        },
      },
      {
        id: 'quick-backup',
        group: 'Aksi Cepat',
        label: 'Backup & Restore Data',
        keywords: ['cadangan', 'ekspor', 'impor', 'json'],
        icon: DatabaseBackup,
        onSelect: () => router.push('/app/settings/backup'),
      },
      {
        id: 'quick-sync-p2p',
        group: 'Aksi Cepat',
        label: 'Sync HP ↔ Laptop (P2P QR)',
        keywords: ['sync', 'sinkronisasi', 'hp', 'laptop', 'qr', 'webrtc', 'kirim'],
        icon: RefreshCw,
        onSelect: () => router.push('/app/sync'),
      },
      ...(canInstallPwa
        ? [
            {
              id: 'quick-install-pwa',
              group: 'Aksi Cepat' as const,
              label: 'Instal Aplikasi Finora (PWA)',
              keywords: ['install', 'pasang', 'pwa', 'aplikasi', 'homescreen'],
              icon: Download,
              onSelect: () => void promptInstallPwa(),
            },
          ]
        : []),
      ...(isPinLockEnabled
        ? [
            {
              id: 'quick-lock-app',
              group: 'Aksi Cepat' as const,
              label: 'Kunci Aplikasi Sekarang (PIN)',
              keywords: ['pin', 'lock', 'kunci', 'keamanan'],
              icon: Lock,
              onSelect: () => lockAppNow(),
            },
          ]
        : []),
      {
        id: 'nav-dashboard',
        group: 'Navigasi',
        label: 'Dashboard',
        keywords: ['beranda', 'ringkasan', 'home'],
        icon: LayoutDashboard,
        onSelect: () => router.push('/app'),
      },
      {
        id: 'nav-transactions',
        group: 'Navigasi',
        label: 'Transaksi',
        keywords: ['riwayat', 'mutasi', 'daftar'],
        icon: ArrowLeftRight,
        onSelect: () => router.push('/app/transactions'),
      },
      {
        id: 'nav-accounts',
        group: 'Navigasi',
        label: 'Akun & Dompet',
        keywords: ['bank', 'bsi', 'jago', 'ewallet', 'dana', 'gopay', 'transfer', 'saldo'],
        icon: Wallet,
        onSelect: () => router.push('/app/accounts'),
      },
      {
        id: 'nav-budgets',
        group: 'Navigasi',
        label: 'Anggaran Bulanan',
        keywords: ['budget', 'batas'],
        icon: PieChart,
        onSelect: () => router.push('/app/budgets'),
      },
      {
        id: 'nav-goals',
        group: 'Navigasi',
        label: 'Target Keuangan',
        keywords: ['tabungan', 'impian', 'goal'],
        icon: Target,
        onSelect: () => router.push('/app/goals'),
      },
      {
        id: 'nav-recurring',
        group: 'Navigasi',
        label: 'Tagihan & Berulang',
        keywords: ['rutin', 'tagihan', 'langganan'],
        icon: Repeat,
        onSelect: () => router.push('/app/recurring'),
      },
      {
        id: 'nav-debts',
        group: 'Navigasi',
        label: 'Utang & Piutang',
        keywords: ['utang', 'piutang', 'pinjam', 'cicilan', 'debt'],
        icon: HandCoins,
        onSelect: () => router.push('/app/debts'),
      },
      {
        id: 'nav-calendar',
        group: 'Navigasi',
        label: 'Kalender Keuangan',
        keywords: ['kalender', 'heatmap', 'jadwal', 'tagihan', 'tanggal'],
        icon: CalendarDays,
        onSelect: () => router.push('/app/calendar'),
      },
      {
        id: 'nav-analytics',
        group: 'Navigasi',
        label: 'Analitik Keuangan',
        keywords: ['grafik', 'chart', 'insight'],
        icon: BarChart3,
        onSelect: () => router.push('/app/analytics'),
      },
      {
        id: 'nav-forecast',
        group: 'Navigasi',
        label: 'Forecast Keuangan',
        keywords: ['proyeksi', 'prediksi', 'forecast', 'simulasi'],
        icon: TrendingUp,
        onSelect: () => router.push('/app/forecast'),
      },
      {
        id: 'nav-reports',
        group: 'Navigasi',
        label: 'Laporan & Ekspor',
        keywords: ['csv', 'pdf', 'cetak'],
        icon: FileSpreadsheet,
        onSelect: () => router.push('/app/reports'),
      },
      {
        id: 'nav-review',
        group: 'Navigasi',
        label: 'Tinjauan Bulanan',
        keywords: ['review', 'bulanan', 'eksekutif', 'ringkasan bulan', 'cetak'],
        icon: ClipboardCheck,
        onSelect: () => router.push('/app/review'),
      },
      {
        id: 'set-categories',
        group: 'Pengaturan',
        label: 'Kategori',
        keywords: ['label', 'jenis'],
        icon: Tags,
        onSelect: () => router.push('/app/categories'),
      },
      {
        id: 'set-preferences',
        group: 'Pengaturan',
        label: 'Pengaturan',
        keywords: ['preferensi', 'reset', 'akun'],
        icon: Settings,
        onSelect: () => router.push('/app/settings'),
      },
      {
        id: 'set-changelog',
        group: 'Pengaturan',
        label: 'Changelog / Riwayat Pembaruan',
        keywords: ['versi', 'rilis', 'update', 'baru'],
        icon: History,
        onSelect: () => router.push('/app/changelog'),
      },
      {
        id: 'set-public',
        group: 'Pengaturan',
        label: 'Halaman Publik Finora',
        keywords: ['landing', 'beranda publik', 'tentang'],
        icon: Globe,
        onSelect: () => router.push('/'),
      },
    ],
    [
      canInstallPwa,
      isMasked,
      isPinLockEnabled,
      lockAppNow,
      promptInstallPwa,
      resolvedTheme,
      router,
      setThemePreference,
      setUiDensity,
      togglePrivacyMask,
      uiDensity,
    ]
  );

  const filteredItems = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    const staticMatches = !q
      ? items
      : items.filter(
          (item) =>
            item.label.toLowerCase().includes(q) ||
            item.group.toLowerCase().includes(q) ||
            item.keywords.some((kw) => kw.toLowerCase().includes(q))
        );
    return q.length >= 2 ? [...staticMatches, ...liveItems] : staticMatches;
  }, [items, liveItems, query]);

  const groupedSections = React.useMemo(() => {
    const sections: Array<{ group: CommandGroup; items: Array<{ item: CommandItem; index: number }> }> = [];
    let runningIndex = 0;

    for (const group of GROUP_ORDER) {
      const matches = filteredItems.filter((item) => item.group === group);
      if (matches.length > 0) {
        sections.push({
          group,
          items: matches.map((item) => ({ item, index: runningIndex++ })),
        });
      }
    }

    return sections;
  }, [filteredItems]);

  const orderedItems = React.useMemo(
    () => groupedSections.flatMap((section) => section.items.map((entry) => entry.item)),
    [groupedSections]
  );

  const selectedItem = orderedItems[activeIndex];

  React.useEffect(() => {
    if (!selectedItem) return;
    const el = itemRefs.current[selectedItem.id];
    el?.scrollIntoView?.({ block: 'nearest' });
  }, [selectedItem]);

  const runItem = React.useCallback(
    (item: CommandItem) => {
      item.onSelect();
      onOpenChange(false);
    },
    [onOpenChange]
  );

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (orderedItems.length === 0) return;
      setActiveIndex((prev) => (prev + 1) % orderedItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (orderedItems.length === 0) return;
      setActiveIndex((prev) => (prev - 1 + orderedItems.length) % orderedItems.length);
    } else if (e.key === 'Enter') {
      if (selectedItem) {
        e.preventDefault();
        runItem(selectedItem);
      }
    }
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="finora-overlay-in fixed inset-0 z-50 bg-slate-950/65" />
        <DialogPrimitive.Content
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            inputRef.current?.focus();
          }}
          className="finora-palette-in fixed z-50 left-1/2 top-[12%] sm:top-[18%] -translate-x-1/2 w-[calc(100%-2rem)] max-w-lg rounded-2xl bg-[var(--bg-popover)] border border-[var(--border-strong)] shadow-[var(--overlay-shadow)] overflow-hidden"
        >
          <DialogPrimitive.Title className="sr-only">Command Palette</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">
            Cari fitur atau jalankan perintah cepat Finora.
          </DialogPrimitive.Description>

          <div className="flex items-center gap-2.5 px-3.5 h-13 border-b border-[var(--border-subtle)] transition-[box-shadow,background-color] focus-within:bg-[var(--bg-surface)] focus-within:ring-2 focus-within:ring-inset focus-within:ring-[var(--accent-primary)]/45">
            <Search className="w-4 h-4 text-[var(--text-secondary)] shrink-0" aria-hidden="true" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={handleInputKeyDown}
              placeholder="Cari menu, transaksi, akun, target, atau utang..."
              role="combobox"
              aria-label="Cari perintah"
              aria-expanded={true}
              aria-controls="finora-command-list"
              aria-activedescendant={selectedItem ? `cmd-opt-${selectedItem.id}` : undefined}
              className="flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="min-h-8 px-2.5 py-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer shrink-0 transition-colors"
            >
              Esc
            </button>
          </div>

          <div
            id="finora-command-list"
            role="listbox"
            aria-label="Daftar perintah Finora"
            className="max-h-[55dvh] overflow-y-auto p-2 space-y-2"
          >
            {orderedItems.length === 0 ? (
              <div className="py-10 px-4 text-center text-sm text-[var(--text-secondary)]">
                Perintah tidak ditemukan untuk &ldquo;{query.trim()}&rdquo;.
              </div>
            ) : (
              groupedSections.map((section) => (
                <div key={section.group}>
                  <p className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    {section.group}
                  </p>
                  <div className="space-y-0.5">
                    {section.items.map(({ item, index }) => {
                      const Icon = item.icon;
                      const isSelected = index === activeIndex;
                      return (
                        <button
                          key={item.id}
                          id={`cmd-opt-${item.id}`}
                          ref={(node) => {
                            itemRefs.current[item.id] = node;
                          }}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onMouseEnter={() => setActiveIndex(index)}
                          onClick={() => runItem(item)}
                          className={cn(
                            'w-full flex items-center justify-between gap-3 px-2.5 py-2.5 rounded-xl text-left text-sm transition-colors cursor-pointer',
                            isSelected
                              ? 'bg-[var(--brand-subtle)] text-[var(--accent-primary)] font-medium'
                              : 'text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                          )}
                        >
                          <span className="flex items-center gap-3 min-w-0">
                            <Icon
                              className={cn(
                                'w-4 h-4 shrink-0',
                                isSelected
                                  ? 'text-[var(--accent-primary)]'
                                  : 'text-[var(--text-secondary)]'
                              )}
                              aria-hidden="true"
                            />
                            <span className="truncate">{item.label}</span>
                          </span>
                          {item.shortcut ? (
                            <kbd className="px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] font-mono text-[var(--text-secondary)] shrink-0">
                              {item.shortcut}
                            </kbd>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="px-3.5 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 flex items-center justify-between gap-3 text-[11px] text-[var(--text-secondary)]">
            <div className="flex items-center gap-3">
              <span>↑↓ Navigasi</span>
              <span>↵ Pilih</span>
              <span>Esc Tutup</span>
            </div>
            <span className="hidden sm:inline">Finora Command</span>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
