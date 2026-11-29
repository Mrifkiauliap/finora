'use client';

import * as React from 'react';
import { useAppContext } from '@/components/providers/AppProviders';
import { PinLockOverlay } from '@/components/security/PinLockOverlay';
import { AppSidebar } from './AppSidebar';
import { CommandPalette } from './CommandPalette';
import { DemoModeBanner } from './DemoModeBanner';
import { MobileBottomNav } from './MobileBottomNav';
import { OfflineStatusBanner } from './OfflineStatusBanner';
import { SwUpdateBanner } from './SwUpdateBanner';
import { TopHeader } from './TopHeader';

export function AppShell({ children }: { children: React.ReactNode }) {
  const { isLocked, unlockApp } = useAppContext();
  const [commandOpen, setCommandOpen] = React.useState(false);

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col print:bg-white">
      <AppSidebar />
      <div className="lg:pl-64 print:pl-0 flex-1 flex flex-col min-w-0">
        <OfflineStatusBanner />
        <SwUpdateBanner />
        <DemoModeBanner />
        <TopHeader onOpenCommand={() => setCommandOpen(true)} />
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 lg:py-8 pb-24 lg:pb-8 print:max-w-none print:p-0 print:m-0">
          {children}
        </main>
      </div>
      <MobileBottomNav />
      <CommandPalette open={commandOpen} onOpenChange={setCommandOpen} />
      {isLocked ? <PinLockOverlay onUnlocked={unlockApp} /> : null}
    </div>
  );
}
