'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Eye, EyeOff, Keyboard, Lock, Moon, Plus, Search, Sun } from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { FinoraLogo } from '@/components/shared/FinoraLogo';
import { Button } from '@/components/ui/Button';

const PAGE_TITLES: Record<string, string> = {
  '/app': 'Dashboard',
  '/app/transactions': 'Transaksi',
  '/app/transactions/new': 'Catat Transaksi',
  '/app/transactions/import': 'Impor CSV',
  '/app/accounts': 'Akun & Dompet',
  '/app/categories': 'Kategori',
  '/app/budgets': 'Anggaran',
  '/app/goals': 'Target',
  '/app/recurring': 'Tagihan & Rutin',
  '/app/debts': 'Utang & Piutang',
  '/app/calendar': 'Kalender',
  '/app/analytics': 'Analitik',
  '/app/forecast': 'Forecast',
  '/app/reports': 'Laporan',
  '/app/review': 'Tinjauan',
  '/app/sync': 'Live Sync',
  '/app/changelog': 'Riwayat Pembaruan',
  '/app/settings': 'Pengaturan',
  '/app/settings/backup': 'Backup & Restore',
};

export function TopHeader({
  onOpenCommand,
  onOpenShortcuts,
}: {
  onOpenCommand?: () => void;
  onOpenShortcuts?: () => void;
}) {
  const pathname = usePathname();
  const {
    resolvedTheme,
    setThemePreference,
    isMasked,
    togglePrivacyMask,
    isPinLockEnabled,
    lockAppNow,
    liveSync,
  } = useAppContext();
  const [shortcutLabel, setShortcutLabel] = React.useState('Ctrl K');

  React.useEffect(() => {
    if (
      typeof navigator !== 'undefined' &&
      /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent)
    ) {
      setShortcutLabel('⌘K');
    }
  }, []);

  const pageTitle =
    PAGE_TITLES[pathname] ??
    (pathname.startsWith('/app/accounts/')
      ? 'Riwayat Akun'
      : pathname.startsWith('/app/transactions/') && pathname.endsWith('/edit')
      ? 'Ubah Transaksi'
      : 'Finora');

  const handleToggleTheme = () => {
    void setThemePreference(resolvedTheme === 'dark' ? 'light' : 'dark');
  };

  const handleOpenShortcuts = () => {
    if (onOpenShortcuts) {
      onOpenShortcuts();
      return;
    }
    window.dispatchEvent(new CustomEvent('finora:open-shortcuts'));
  };

  return (
    <header className="no-print sticky top-0 z-20 h-14 sm:h-16 bg-[var(--bg-canvas)] border-b border-[var(--border-subtle)] px-4 sm:px-6 flex items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <Link
          href="/"
          aria-label="Halaman Utama Finora"
          className="lg:hidden shrink-0 rounded-lg"
        >
          <FinoraLogo size={32} className="rounded-lg" />
        </Link>
        <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[var(--text-primary)] truncate">
          {pageTitle}
        </h1>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2">
        {liveSync.config.enabled ? (
          <Link
            href="/app/sync"
            title={
              liveSync.status === 'hosting'
                ? `Host Live Sync Aktif (${liveSync.peerCount} perangkat tersambung)`
                : liveSync.status === 'connected' || liveSync.status === 'syncing'
                ? `Live Sync Aktif (${liveSync.peerCount} perangkat)`
                : liveSync.status === 'waiting_host'
                ? 'Menunggu Host Live Sync aktif. Klik untuk cek.'
                : 'Live Sync sedang menyambung ulang. Klik untuk cek.'
            }
            aria-label="Status Live Sync"
            className="hidden md:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors"
          >
            <span
              aria-hidden="true"
              className={
                liveSync.status === 'hosting' ||
                liveSync.status === 'connected' ||
                liveSync.status === 'syncing'
                  ? 'w-2 h-2 rounded-full bg-[var(--status-success)]'
                  : liveSync.status === 'starting' ||
                    liveSync.status === 'connecting' ||
                    liveSync.status === 'waiting_host' ||
                    liveSync.status === 'reconnecting'
                  ? 'w-2 h-2 rounded-full bg-[var(--status-warning)]'
                  : 'w-2 h-2 rounded-full bg-[var(--status-danger)]'
              }
            />
            <span>
              {liveSync.status === 'hosting'
                ? `Host (${liveSync.peerCount})`
                : liveSync.status === 'connected'
                ? `Live Sync (${liveSync.peerCount})`
                : liveSync.status === 'syncing'
                ? 'Menyinkronkan...'
                : liveSync.status === 'waiting_host'
                ? 'Menunggu Host'
                : liveSync.status === 'starting' ||
                  liveSync.status === 'connecting' ||
                  liveSync.status === 'reconnecting'
                ? 'Menyambungkan...'
                : 'Sync Offline'}
            </span>
          </Link>
        ) : null}

        <button
          type="button"
          onClick={() => onOpenCommand?.()}
          aria-label="Cari perintah atau fitur Finora"
          className="hidden sm:inline-flex items-center h-9 px-3 rounded-[10px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-control)] hover:bg-[var(--bg-surface-hover)] active:scale-[0.985] gap-2.5 transition-[background-color,border-color,color,transform] duration-150"
        >
          <Search className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Cari perintah...</span>
          <kbd className="px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[10px] font-mono text-[var(--text-secondary)]">
            {shortcutLabel}
          </kbd>
        </button>

        <Button
          variant="ghost"
          size="icon"
          className="sm:hidden"
          aria-label="Buka pencarian perintah"
          title="Cari perintah"
          onClick={() => onOpenCommand?.()}
        >
          <Search className="w-4 h-4" aria-hidden="true" />
        </Button>

        <Button
          variant="ghost"
          size="icon"
          className="hidden lg:inline-flex"
          aria-label="Panduan pintasan keyboard"
          title="Panduan pintasan (?)"
          onClick={handleOpenShortcuts}
        >
          <Keyboard className="w-4 h-4" aria-hidden="true" />
        </Button>

        {isPinLockEnabled ? (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Kunci aplikasi sekarang"
            title="Kunci Aplikasi (PIN)"
            onClick={lockAppNow}
          >
            <Lock className="w-4 h-4" aria-hidden="true" />
          </Button>
        ) : null}

        <Button
          variant="ghost"
          size="icon"
          aria-pressed={isMasked}
          aria-label={isMasked ? 'Tampilkan nominal saldo' : 'Sembunyikan nominal saldo'}
          title={isMasked ? 'Tampilkan nominal' : 'Sembunyikan nominal'}
          onClick={() => void togglePrivacyMask()}
        >
          {isMasked ? (
            <EyeOff className="w-4 h-4" aria-hidden="true" />
          ) : (
            <Eye className="w-4 h-4" aria-hidden="true" />
          )}
        </Button>

        <Button
          variant="ghost"
          size="icon"
          aria-label={
            resolvedTheme === 'dark' ? 'Beralih ke mode terang' : 'Beralih ke mode gelap'
          }
          title={resolvedTheme === 'dark' ? 'Mode Terang' : 'Mode Gelap'}
          onClick={handleToggleTheme}
        >
          {resolvedTheme === 'dark' ? (
            <Sun className="w-4 h-4" aria-hidden="true" />
          ) : (
            <Moon className="w-4 h-4" aria-hidden="true" />
          )}
        </Button>

        <Link
          href="/app/transactions/new"
          aria-label="Catat Transaksi Baru"
          className="inline-flex sm:hidden items-center justify-center h-11 w-11 rounded-[10px] bg-[var(--accent-primary)] text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)] active:scale-95 shadow-xs transition-[background-color,transform] duration-150"
        >
          <Plus className="w-4 h-4" aria-hidden="true" strokeWidth={2.25} />
        </Link>

        <Link
          href="/app/transactions/new"
          className="hidden sm:inline-flex lg:hidden items-center gap-1.5 h-10 px-3.5 rounded-[10px] bg-[var(--accent-primary)] text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)] active:scale-[0.985] font-semibold text-sm shadow-xs transition-[background-color,transform] duration-150"
        >
          <Plus className="w-4 h-4" aria-hidden="true" strokeWidth={2.25} />
          Catat
        </Link>
      </div>
    </header>
  );
}
