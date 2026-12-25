'use client';

import * as React from 'react';
import { useAppContext } from '@/components/providers/AppProviders';
import { PinLockOverlay } from '@/components/security/PinLockOverlay';
import { cn } from '@/lib/cn';
import { AppSidebar, SIDEBAR_STORAGE_KEY } from './AppSidebar';
import { CommandPalette } from './CommandPalette';
import { DemoModeBanner } from './DemoModeBanner';
import { KeyboardShortcutsDialog } from './KeyboardShortcutsDialog';
import { MobileBottomNav } from './MobileBottomNav';
import { OfflineStatusBanner } from './OfflineStatusBanner';
import { SwUpdateBanner } from './SwUpdateBanner';
import { TopHeader } from './TopHeader';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
    return true;
  }
  return Boolean(target.closest('[contenteditable="true"]'));
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { isLocked, unlockApp } = useAppContext();
  const [commandOpen, setCommandOpen] = React.useState(false);
  const [shortcutsOpen, setShortcutsOpen] = React.useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false);

  React.useEffect(() => {
    try {
      setSidebarCollapsed(window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true');
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const toggleSidebar = React.useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage access errors
      }
      return next;
    });
  }, []);

  React.useEffect(() => {
    const handleToggleSidebarEvent = () => {
      toggleSidebar();
    };
    const handleOpenShortcutsEvent = () => {
      setShortcutsOpen(true);
    };

    window.addEventListener('finora:toggle-sidebar', handleToggleSidebarEvent);
    window.addEventListener('finora:open-shortcuts', handleOpenShortcutsEvent);
    return () => {
      window.removeEventListener('finora:toggle-sidebar', handleToggleSidebarEvent);
      window.removeEventListener('finora:open-shortcuts', handleOpenShortcutsEvent);
    };
  }, [toggleSidebar]);

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || isLocked) {
        return;
      }
      if (isEditableTarget(e.target)) {
        return;
      }

      if (e.key === '[' && !commandOpen) {
        e.preventDefault();
        toggleSidebar();
        return;
      }

      if (e.key === '?' && !commandOpen) {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [commandOpen, isLocked, toggleSidebar]);

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col print:bg-white">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[120] focus:inline-flex focus:items-center focus:h-10 focus:px-4 focus:rounded-lg focus:bg-[var(--accent-primary)] focus:text-[var(--accent-foreground)] focus:font-semibold focus:text-sm focus:shadow-[var(--overlay-shadow)]"
      >
        Langsung ke konten utama
      </a>
      <AppSidebar collapsed={sidebarCollapsed} onToggleCollapse={toggleSidebar} />
      <div
        className={cn(
          'print:pl-0 flex-1 flex flex-col min-w-0 transition-[padding] duration-150 ease-out',
          sidebarCollapsed ? 'lg:pl-[68px]' : 'lg:pl-60'
        )}
      >
        <OfflineStatusBanner />
        <SwUpdateBanner />
        <DemoModeBanner />
        <TopHeader
          onOpenCommand={() => setCommandOpen(true)}
          onOpenShortcuts={() => setShortcutsOpen(true)}
        />
        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 lg:py-8 pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:pb-10 focus:outline-none print:max-w-none print:p-0 print:m-0"
        >
          {children}
        </main>
      </div>
      <MobileBottomNav />
      <CommandPalette open={commandOpen} onOpenChange={setCommandOpen} />
      <KeyboardShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
      {isLocked ? <PinLockOverlay onUnlocked={unlockApp} /> : null}
    </div>
  );
}
