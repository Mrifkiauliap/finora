'use client';

import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowLeftRight,
  BarChart3,
  CalendarDays,
  ChevronRight,
  ClipboardCheck,
  DatabaseBackup,
  FileSpreadsheet,
  Globe,
  HandCoins,
  History,
  LayoutDashboard,
  MoreHorizontal,
  PieChart,
  Plus,
  RefreshCw,
  Repeat,
  Settings,
  Tags,
  Target,
  TrendingUp,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/cn';

interface DrawerMenuItem {
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
  emphasize?: boolean;
}

const BOTTOM_BAR_ITEMS = [
  { href: '/app', label: 'Beranda', icon: LayoutDashboard },
  { href: '/app/transactions', label: 'Transaksi', icon: ArrowLeftRight },
  { href: '/app/budgets', label: 'Anggaran', icon: PieChart },
  { href: '/app/goals', label: 'Target', icon: Target },
] as const;

const DRAWER_SECTIONS: Array<{ title: string; items: DrawerMenuItem[] }> = [
  {
    title: 'WAWASAN KEUANGAN',
    items: [
      {
        href: '/app/analytics',
        label: 'Analitik Keuangan',
        description: 'Grafik arus kas, Sankey, kategori & rasio tabungan',
        icon: BarChart3,
      },
      {
        href: '/app/forecast',
        label: 'Forecast Keuangan',
        description: 'Proyeksi saldo 7/30/90 hari, anggaran habis & simulator',
        icon: TrendingUp,
      },
      {
        href: '/app/reports',
        label: 'Laporan & Ekspor',
        description: 'Ringkasan periode, cetak PDF A4 & ekspor CSV',
        icon: FileSpreadsheet,
      },
      {
        href: '/app/review',
        label: 'Tinjauan Bulanan',
        description: 'Ringkasan eksekutif bulanan, MoM & skor kesehatan siap cetak',
        icon: ClipboardCheck,
      },
    ],
  },
  {
    title: 'PERENCANAAN & AKUN',
    items: [
      {
        href: '/app/transactions/new',
        label: 'Catat Transaksi',
        description: 'Tambah pemasukan atau pengeluaran baru',
        icon: Plus,
        emphasize: true,
      },
      {
        href: '/app/accounts',
        label: 'Akun & Dompet',
        description: 'Atur bank, e-wallet, sesuaikan saldo & transfer',
        icon: Wallet,
      },
      {
        href: '/app/recurring',
        label: 'Tagihan & Berulang',
        description: 'Ringkasan langganan & jadwal tagihan rutin otomatis',
        icon: Repeat,
      },
      {
        href: '/app/debts',
        label: 'Utang & Piutang',
        description: 'Catat pinjaman, cicilan bertahap & jatuh tempo',
        icon: HandCoins,
      },
      {
        href: '/app/calendar',
        label: 'Kalender Keuangan',
        description: 'Heatmap pengeluaran harian & jadwal tagihan bulanan',
        icon: CalendarDays,
      },
    ],
  },
  {
    title: 'PENGELOLAAN & SISTEM',
    items: [
      {
        href: '/app/categories',
        label: 'Kategori',
        description: 'Atur kategori pemasukan & pengeluaran',
        icon: Tags,
      },
      {
        href: '/app/sync',
        label: 'Sync HP ↔ Laptop',
        description: 'Kirim atau terima data langsung P2P via QR / WebRTC',
        icon: RefreshCw,
      },
      {
        href: '/app/settings/backup',
        label: 'Backup & Restore',
        description: 'Cadangkan atau pulihkan database JSON lokal',
        icon: DatabaseBackup,
      },
      {
        href: '/app/changelog',
        label: 'Riwayat Pembaruan',
        description: 'Lihat catatan rilis & fitur baru Finora',
        icon: History,
      },
      {
        href: '/app/settings',
        label: 'Pengaturan',
        description: 'Tema tampilan, privasi nominal & reset data',
        icon: Settings,
      },
      {
        href: '/',
        label: 'Halaman Publik Finora',
        description: 'Lihat beranda produk, fitur & kebijakan privasi',
        icon: Globe,
      },
    ],
  },
];

const DRAWER_ROUTES = DRAWER_SECTIONS.flatMap((section) =>
  section.items.map((item) => item.href)
).filter((href) => href !== '/');

export function MobileBottomNav() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = React.useState(false);

  const isActive = (href: string) => {
    if (href === '/app' || href === '/') return pathname === href;
    if (href === '/app/settings') return pathname === '/app/settings';
    if (href === '/app/transactions') {
      return (
        pathname === '/app/transactions' ||
        (pathname.startsWith('/app/transactions/') && pathname !== '/app/transactions/new')
      );
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const isMoreActive =
    menuOpen || DRAWER_ROUTES.some((route) => isActive(route));

  return (
    <>
      <nav
        aria-label="Navigasi Mobile"
        className="no-print lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[var(--bg-surface)]/95 border-t border-[var(--border-subtle)] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 items-stretch h-16 px-1">
          {BOTTOM_BAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative flex flex-col items-center justify-center gap-0.5 min-h-[48px] text-[11px] rounded-lg transition-[color,transform] duration-150 active:scale-95',
                  active
                    ? 'text-[var(--accent-primary)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-medium'
                )}
              >
                {active ? (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2.5px] rounded-b-full bg-[var(--accent-primary)]"
                  />
                ) : null}
                <span
                  className={cn(
                    'inline-flex items-center justify-center w-10 h-7 rounded-full transition-colors',
                    active ? 'bg-[var(--brand-subtle)]' : ''
                  )}
                >
                  <Icon className="w-[19px] h-[19px]" aria-hidden="true" strokeWidth={active ? 2 : 1.75} />
                </span>
                <span>{item.label}</span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-expanded={menuOpen}
            className={cn(
              'relative flex flex-col items-center justify-center gap-0.5 min-h-[48px] text-[11px] rounded-lg transition-[color,transform] duration-150 active:scale-95',
              isMoreActive
                ? 'text-[var(--accent-primary)] font-semibold'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-medium'
            )}
          >
            {isMoreActive ? (
              <span
                aria-hidden="true"
                className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2.5px] rounded-b-full bg-[var(--accent-primary)]"
              />
            ) : null}
            <span
              className={cn(
                'inline-flex items-center justify-center w-10 h-7 rounded-full transition-colors',
                isMoreActive ? 'bg-[var(--brand-subtle)]' : ''
              )}
            >
              <MoreHorizontal className="w-[19px] h-[19px]" aria-hidden="true" strokeWidth={isMoreActive ? 2 : 1.75} />
            </span>
            <span>Lainnya</span>
          </button>
        </div>
      </nav>

      <DialogPrimitive.Root open={menuOpen} onOpenChange={setMenuOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="finora-overlay-in fixed inset-0 z-50 bg-slate-950/60" />
          <DialogPrimitive.Content className="finora-sheet-up fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] rounded-t-2xl bg-[var(--bg-popover)] border-t border-[var(--border-subtle)] shadow-[var(--overlay-shadow)] flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)]">
            <div
              aria-hidden="true"
              className="w-10 h-1 rounded-full bg-[var(--border-control)]/50 mx-auto mt-3 shrink-0"
            />

            <div className="px-5 pt-3 pb-3.5 border-b border-[var(--border-subtle)] flex items-start justify-between gap-3 shrink-0">
              <div>
                <DialogPrimitive.Title className="text-base font-bold text-[var(--text-primary)] leading-tight">
                  Menu Aplikasi
                </DialogPrimitive.Title>
                <DialogPrimitive.Description className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Finora • Buku Besar Lokal
                </DialogPrimitive.Description>
              </div>
              <DialogPrimitive.Close
                aria-label="Tutup menu aplikasi"
                className="h-11 w-11 -mr-1.5 rounded-[10px] inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] active:scale-95 transition-colors shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </DialogPrimitive.Close>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
              {DRAWER_SECTIONS.map((section) => (
                <section key={section.title} aria-label={section.title}>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)] mb-2">
                    {section.title}
                  </p>
                  <div className="space-y-1">
                    {section.items.map((item) => {
                      const Icon = item.icon;
                      const active = isActive(item.href);
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          aria-current={active ? 'page' : undefined}
                          onClick={() => setMenuOpen(false)}
                          className={cn(
                            'relative flex items-center gap-3.5 px-2.5 py-2.5 -mx-2.5 rounded-xl transition-colors active:bg-[var(--bg-elevated-hover)]',
                            active
                              ? 'bg-[var(--brand-subtle)]'
                              : 'hover:bg-[var(--bg-elevated)]'
                          )}
                        >
                          <div
                            className={cn(
                              'w-10 h-10 rounded-[10px] flex items-center justify-center shrink-0 border',
                              item.emphasize
                                ? 'bg-[var(--accent-primary)] text-[var(--accent-foreground)] border-transparent'
                                : active
                                ? 'bg-[var(--brand-soft)] text-[var(--accent-primary)] border-[var(--accent-primary)]/30'
                                : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                            )}
                          >
                            <Icon className="w-4 h-4" aria-hidden="true" strokeWidth={1.75} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p
                              className={cn(
                                'text-sm font-semibold leading-snug',
                                active
                                  ? 'text-[var(--accent-primary)]'
                                  : 'text-[var(--text-primary)]'
                              )}
                            >
                              {item.label}
                            </p>
                            <p className="text-xs text-[var(--text-secondary)] line-clamp-2 mt-0.5 leading-snug">
                              {item.description}
                            </p>
                          </div>
                          <ChevronRight
                            className="w-4 h-4 text-[var(--text-muted)] shrink-0"
                            aria-hidden="true"
                          />
                        </Link>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  );
}
