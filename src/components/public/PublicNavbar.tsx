'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowUpRight, Menu, Moon, Sun, X } from 'lucide-react';
import { FinoraLogo } from '@/components/shared/FinoraLogo';
import { cn } from '@/lib/cn';

const NAV_LINKS = [
  { href: '/', label: 'Beranda' },
  { href: '/features', label: 'Fitur' },
  { href: '/about', label: 'Tentang' },
  { href: '/privacy', label: 'Privasi' },
] as const;

export function PublicNavbar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [theme, setTheme] = React.useState<'light' | 'dark'>('light');
  const menuToggleRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    const root = document.documentElement;
    try {
      const saved = window.localStorage.getItem('finora_public_theme');
      if (saved === 'dark' || saved === 'light') {
        root.setAttribute('data-theme', saved);
        setTheme(saved);
        return;
      }
    } catch {
      // Ignore storage access errors in restricted browser contexts.
    }
    const current = root.getAttribute('data-theme');
    setTheme(current === 'dark' ? 'dark' : 'light');
  }, []);

  React.useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  React.useEffect(() => {
    if (!mobileOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileOpen(false);
        menuToggleRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen]);

  const handleToggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', nextTheme);
    setTheme(nextTheme);
    try {
      window.localStorage.setItem('finora_public_theme', nextTheme);
    } catch {
      // Ignore storage write errors in private/sandboxed sessions.
    }
  };

  const isActive = (href: string) =>
    href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2.5 shrink-0 min-h-11">
            <FinoraLogo size={34} />
            <div className="flex items-baseline gap-2">
              <span className="text-base font-bold tracking-tight text-[var(--text-primary)]">
                Finora
              </span>
              <span className="hidden lg:inline text-xs font-mono text-[var(--text-secondary)]">
                IDR
              </span>
            </div>
          </Link>

          <nav
            aria-label="Navigasi Publik"
            className="hidden md:flex items-center gap-1 pl-4 border-l border-[var(--border-subtle)]"
          >
            {NAV_LINKS.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'relative inline-flex items-center min-h-11 px-3.5 text-sm transition-colors rounded-lg',
                    active
                      ? 'text-[var(--text-primary)] font-semibold after:absolute after:inset-x-3.5 after:bottom-1.5 after:h-0.5 after:bg-[var(--accent-primary)]'
                      : 'text-[var(--text-secondary)] font-medium hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]/70'
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleTheme}
            aria-label={theme === 'dark' ? 'Beralih ke mode terang' : 'Beralih ke mode gelap'}
            title={theme === 'dark' ? 'Mode Terang' : 'Mode Gelap'}
            className="inline-flex h-11 w-11 items-center justify-center rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] active:scale-95 transition-[background-color,border-color,color,transform] duration-150 cursor-pointer"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4" aria-hidden="true" />
            )}
          </button>

          <Link
            href="/app"
            className="inline-flex items-center gap-1.5 h-11 px-4 sm:px-5 rounded-[10px] bg-[var(--accent-primary)] text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)] active:scale-[0.985] font-semibold text-xs sm:text-sm shadow-xs transition-[background-color,transform] duration-150"
          >
            <span>Open My Finance</span>
            <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
          </Link>

          <button
            ref={menuToggleRef}
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-expanded={mobileOpen}
            aria-controls="public-mobile-nav"
            aria-label={mobileOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
            className="md:hidden inline-flex h-11 w-11 items-center justify-center rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] active:scale-95 transition-[background-color,transform] duration-150 cursor-pointer"
          >
            {mobileOpen ? (
              <X className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Menu className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {mobileOpen ? (
        <nav
          id="public-mobile-nav"
          aria-label="Navigasi Publik Mobile"
          className="md:hidden border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 space-y-1"
        >
          {NAV_LINKS.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex items-center min-h-11 px-3.5 rounded-[10px] text-sm font-medium transition-colors',
                  active
                    ? 'bg-[var(--bg-elevated)] text-[var(--accent-primary)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]/60'
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      ) : null}
    </header>
  );
}
