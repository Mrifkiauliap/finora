'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowLeftRight,
  BarChart3,
  CalendarDays,
  ClipboardCheck,
  DatabaseBackup,
  FileSpreadsheet,
  Globe,
  HandCoins,
  History,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  PieChart,
  Plus,
  RefreshCw,
  Repeat,
  Settings,
  ShieldCheck,
  Tags,
  Target,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { FinoraLogo } from '@/components/shared/FinoraLogo';
import { cn } from '@/lib/cn';

export const SIDEBAR_STORAGE_KEY = 'finora_sidebar_collapsed';

export const PRIMARY_NAV_ITEMS = [
  { href: '/app', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/app/transactions', label: 'Transaksi', icon: ArrowLeftRight },
  { href: '/app/accounts', label: 'Akun & Dompet', icon: Wallet },
  { href: '/app/categories', label: 'Kategori', icon: Tags },
] as const;

export const INSIGHTS_NAV_ITEMS = [
  { href: '/app/analytics', label: 'Analitik', icon: BarChart3 },
  { href: '/app/forecast', label: 'Forecast', icon: TrendingUp },
  { href: '/app/reports', label: 'Laporan', icon: FileSpreadsheet },
  { href: '/app/review', label: 'Tinjauan Bulanan', icon: ClipboardCheck },
] as const;

export const PLANNING_NAV_ITEMS = [
  { href: '/app/budgets', label: 'Anggaran', icon: PieChart },
  { href: '/app/goals', label: 'Target', icon: Target },
  { href: '/app/recurring', label: 'Tagihan & Berulang', icon: Repeat },
  { href: '/app/debts', label: 'Utang & Piutang', icon: HandCoins },
  { href: '/app/calendar', label: 'Kalender', icon: CalendarDays },
] as const;

export const SECONDARY_NAV_ITEMS = [
  { href: '/app/sync', label: 'Sync P2P', icon: RefreshCw },
  { href: '/app/settings/backup', label: 'Backup & Restore', icon: DatabaseBackup },
  { href: '/app/changelog', label: 'Changelog', icon: History },
  { href: '/app/settings', label: 'Pengaturan', icon: Settings },
] as const;

export const SIDEBAR_SECTIONS = [
  { title: 'Utama', items: PRIMARY_NAV_ITEMS },
  { title: 'Wawasan Keuangan', items: INSIGHTS_NAV_ITEMS },
  { title: 'Perencanaan', items: PLANNING_NAV_ITEMS },
  { title: 'Pengelolaan', items: SECONDARY_NAV_ITEMS },
] as const;

export interface AppSidebarProps {
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

export function AppSidebar({ collapsed, onToggleCollapse }: AppSidebarProps = {}) {
  const pathname = usePathname();
  const [internalCollapsed, setInternalCollapsed] = React.useState(false);

  React.useEffect(() => {
    if (collapsed !== undefined) return;
    try {
      setInternalCollapsed(window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true');
    } catch {
      // Ignore storage access errors
    }
  }, [collapsed]);

  const isCollapsed = collapsed ?? internalCollapsed;

  const handleToggle = () => {
    if (onToggleCollapse) {
      onToggleCollapse();
      return;
    }
    setInternalCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage access errors
      }
      return next;
    });
  };

  const isActive = (href: string) => {
    if (href === '/app') return pathname === '/app';
    if (href === '/app/settings') return pathname === '/app/settings';
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <aside
      className={cn(
        'no-print hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 bg-[var(--bg-surface)] border-r border-[var(--border-subtle)] z-30 transition-[width] duration-150 ease-out',
        isCollapsed ? 'lg:w-[68px]' : 'lg:w-60'
      )}
    >
      <div
        className={cn(
          'border-b border-[var(--border-subtle)] flex items-center',
          isCollapsed ? 'py-2.5 px-2 flex-col justify-center gap-1.5' : 'h-16 px-4 justify-between gap-2'
        )}
      >
        <Link
          href="/app"
          aria-label="Finora Dashboard"
          title={isCollapsed ? 'Finora Dashboard' : undefined}
          className={cn(
            'flex items-center min-w-0 rounded-lg',
            isCollapsed ? 'justify-center p-1' : 'gap-2.5'
          )}
        >
          <FinoraLogo size={isCollapsed ? 30 : 32} />
          {!isCollapsed ? (
            <div className="min-w-0">
              <p className="text-[15px] font-bold tracking-tight text-[var(--text-primary)] leading-tight">
                Finora
              </p>
              <p className="text-[11px] text-[var(--text-secondary)] truncate">
                Your Money, Your Control
              </p>
            </div>
          ) : null}
        </Link>

        <button
          type="button"
          onClick={handleToggle}
          aria-expanded={!isCollapsed}
          aria-label={isCollapsed ? 'Buka sidebar navigasi' : 'Lipat sidebar navigasi'}
          title={isCollapsed ? 'Buka sidebar ([)' : 'Lipat sidebar ([)'}
          className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors shrink-0"
        >
          {isCollapsed ? (
            <PanelLeftOpen className="w-4 h-4" aria-hidden="true" strokeWidth={1.75} />
          ) : (
            <PanelLeftClose className="w-4 h-4" aria-hidden="true" strokeWidth={1.75} />
          )}
        </button>
      </div>

      <div className={cn('pt-3 pb-2', isCollapsed ? 'px-2 flex justify-center' : 'px-3')}>
        <Link
          href="/app/transactions/new"
          aria-label="Catat Transaksi"
          title={isCollapsed ? 'Catat Transaksi (N)' : undefined}
          className={cn(
            'h-10 rounded-[10px] bg-[var(--accent-primary)] text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)] active:scale-[0.985] font-semibold text-sm inline-flex items-center justify-center shadow-xs transition-[background-color,transform] duration-150',
            isCollapsed ? 'w-10 px-0' : 'w-full px-3.5 gap-2'
          )}
        >
          <Plus className="w-4 h-4 shrink-0" aria-hidden="true" strokeWidth={2.25} />
          <span className={isCollapsed ? 'sr-only' : 'truncate'}>Catat Transaksi</span>
        </Link>
      </div>

      <nav
        aria-label="Navigasi Utama"
        className={cn(
          'flex-1 overflow-y-auto overflow-x-hidden pb-4',
          isCollapsed ? 'px-2 space-y-2.5 pt-1' : 'px-2.5 space-y-4 pt-1'
        )}
      >
        {SIDEBAR_SECTIONS.map((section, idx) => (
          <div
            key={section.title}
            className={cn(
              idx > 0 && 'border-t border-[var(--border-subtle)]',
              idx > 0 && (isCollapsed ? 'pt-2.5' : 'pt-3.5')
            )}
          >
            <p
              className={cn(
                isCollapsed
                  ? 'sr-only'
                  : 'px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]'
              )}
            >
              {section.title}
            </p>
            <ul className="space-y-0.5">
              {section.items.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                      title={isCollapsed ? item.label : undefined}
                      className={cn(
                        'relative flex items-center rounded-[10px] text-sm transition-[background-color,color,transform] duration-150 active:scale-[0.99]',
                        isCollapsed
                          ? 'h-10 w-11 mx-auto justify-center px-0'
                          : 'h-9 gap-2.5 px-3',
                        active
                          ? 'bg-[var(--brand-subtle)] text-[var(--accent-primary)] font-semibold'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] font-medium'
                      )}
                    >
                      {active ? (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-[var(--accent-primary)]"
                        />
                      ) : null}
                      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" strokeWidth={active ? 2 : 1.75} />
                      <span className={isCollapsed ? 'sr-only' : 'truncate'}>{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div
        className={cn(
          'border-t border-[var(--border-subtle)]',
          isCollapsed
            ? 'py-2.5 px-2 flex flex-col items-center gap-1.5'
            : 'px-3.5 py-3 flex items-center justify-between gap-2'
        )}
      >
        <div
          title={isCollapsed ? 'Penyimpanan Lokal, Offline Siap' : undefined}
          className={cn(
            'flex items-center text-xs text-[var(--text-secondary)]',
            isCollapsed ? 'h-8 w-8 justify-center' : 'gap-2 min-w-0'
          )}
        >
          <ShieldCheck
            className="w-4 h-4 text-[var(--accent-primary)] shrink-0"
            aria-hidden="true"
            strokeWidth={1.75}
          />
          <span className={isCollapsed ? 'sr-only' : 'truncate'}>
            Penyimpanan Lokal • Offline
          </span>
        </div>

        <Link
          href="/"
          title="Kembali ke halaman utama Finora"
          aria-label="Kembali ke halaman utama Finora"
          className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors shrink-0"
        >
          <Globe className="w-4 h-4" aria-hidden="true" strokeWidth={1.75} />
        </Link>
      </div>
    </aside>
  );
}
