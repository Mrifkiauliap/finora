'use client';

import * as React from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';
import { db } from '@/db/database';
import type { AppSettingsRecord, ThemePreference, UiDensity } from '@/db/types';
import { initializeApp } from '@/services/bootstrapService';
import {
  liveSyncManager,
  type LiveSyncStateSnapshot,
} from '@/services/liveSyncService';
import { updateSettings } from '@/services/settingsService';
import { ErrorFallback } from '@/components/shared/ErrorFallback';

export type ToastTone = 'success' | 'error' | 'info';

interface ToastItem {
  id: string;
  tone: ToastTone;
  message: string;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface AppContextValue {
  settings: AppSettingsRecord | undefined;
  resolvedTheme: 'dark' | 'light';
  uiDensity: UiDensity;
  isMasked: boolean;
  useCalculatorKeypad: boolean;
  isPinLockEnabled: boolean;
  isLocked: boolean;
  canInstallPwa: boolean;
  isPwaInstalled: boolean;
  isIosDevice: boolean;
  promptInstallPwa: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
  lockAppNow: () => void;
  unlockApp: () => void;
  togglePrivacyMask: () => Promise<void>;
  setThemePreference: (theme: ThemePreference) => Promise<void>;
  setUiDensity: (density: UiDensity) => Promise<void>;
  showToast: (message: string, tone?: ToastTone) => void;
  bootstrapReady: boolean;
  recurringGeneratedCount: number;
  cappedRuleIds: string[];
  liveSync: LiveSyncStateSnapshot;
}

const AppContext = React.createContext<AppContextValue | null>(null);

export function useOptionalAppContext(): AppContextValue | null {
  return React.useContext(AppContext);
}

export function useAppContext(): AppContextValue {
  const ctx = React.useContext(AppContext);
  if (!ctx) {
    throw new Error('useAppContext harus dipanggil di dalam AppProviders.');
  }
  return ctx;
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [bootstrapReady, setBootstrapReady] = React.useState(false);
  const [bootstrapError, setBootstrapError] = React.useState<string | null>(null);
  const [recurringGeneratedCount, setRecurringGeneratedCount] = React.useState(0);
  const [cappedRuleIds, setCappedRuleIds] = React.useState<string[]>([]);
  const [toasts, setToasts] = React.useState<ToastItem[]>([]);
  const [systemPrefersDark, setSystemPrefersDark] = React.useState(false);
  const [unlockedSession, setUnlockedSession] = React.useState(false);
  const [deferredInstallPrompt, setDeferredInstallPrompt] =
    React.useState<BeforeInstallPromptEvent | null>(null);
  const [isPwaInstalled, setIsPwaInstalled] = React.useState(false);
  const [isIosDevice, setIsIosDevice] = React.useState(false);
  const [liveSync, setLiveSync] = React.useState<LiveSyncStateSnapshot>(() =>
    liveSyncManager.getSnapshot()
  );
  const prevPinEnabledRef = React.useRef<boolean | null>(null);
  const lastActivityRef = React.useRef<number>(Date.now());

  React.useEffect(() => {
    return liveSyncManager.subscribe(setLiveSync);
  }, []);

  React.useEffect(() => {
    if (bootstrapReady) {
      liveSyncManager.init();
    }
  }, [bootstrapReady]);

  const settings = useLiveQuery(() => db.appSettings.get('default'), [], undefined);
  const isPinLockEnabled = Boolean(
    settings?.pinLockEnabled && settings?.pinHash && settings?.pinSalt
  );
  const autoLockMinutes = settings?.pinAutoLockMinutes ?? 5;
  const isLocked = bootstrapReady && isPinLockEnabled && !unlockedSession;

  React.useEffect(() => {
    if (!bootstrapReady || settings === undefined) return;
    if (prevPinEnabledRef.current === null) {
      prevPinEnabledRef.current = isPinLockEnabled;
      return;
    }
    if (!prevPinEnabledRef.current && isPinLockEnabled) {
      // Saat user baru saja mengaktifkan PIN dari Pengaturan, jangan langsung mengunci sesi aktif.
      setUnlockedSession(true);
      lastActivityRef.current = Date.now();
    } else if (!isPinLockEnabled) {
      setUnlockedSession(false);
    }
    prevPinEnabledRef.current = isPinLockEnabled;
  }, [bootstrapReady, settings, isPinLockEnabled]);

  React.useEffect(() => {
    if (!isPinLockEnabled || !unlockedSession || autoLockMinutes <= 0) return;

    const timeoutMs = autoLockMinutes * 60_000;
    const markActivity = () => {
      const now = Date.now();
      if (now - lastActivityRef.current > 2_000) {
        lastActivityRef.current = now;
      }
    };

    const checkIdle = () => {
      if (Date.now() - lastActivityRef.current >= timeoutMs) {
        setUnlockedSession(false);
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkIdle();
      } else {
        lastActivityRef.current = Date.now();
      }
    };

    window.addEventListener('pointerdown', markActivity, { passive: true });
    window.addEventListener('keydown', markActivity, { passive: true });
    window.addEventListener('touchstart', markActivity, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
    const intervalId = window.setInterval(checkIdle, 15_000);

    return () => {
      window.removeEventListener('pointerdown', markActivity);
      window.removeEventListener('keydown', markActivity);
      window.removeEventListener('touchstart', markActivity);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.clearInterval(intervalId);
    };
  }, [isPinLockEnabled, unlockedSession, autoLockMinutes]);

  const lockAppNow = React.useCallback(() => {
    if (!isPinLockEnabled) return;
    setUnlockedSession(false);
  }, [isPinLockEnabled]);

  const unlockApp = React.useCallback(() => {
    lastActivityRef.current = Date.now();
    setUnlockedSession(true);
  }, []);

  const showToast = React.useCallback((message: string, tone: ToastTone = 'success') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const runBootstrap = React.useCallback(async () => {
    setBootstrapError(null);
    const res = await initializeApp(undefined, db, { seedDemoOnFirstRun: true });
    if (!res.ok) {
      setBootstrapError(res.error.message);
      setBootstrapReady(false);
      return;
    }
    setRecurringGeneratedCount(res.data.recurringGeneratedCount);
    setCappedRuleIds(res.data.cappedRuleIds);
    setBootstrapReady(true);
    if (res.data.demoSeeded) {
      showToast(
        'Data contoh dimuat agar Anda bisa langsung mencoba Finora. Hapus kapan saja untuk mulai kosong.',
        'info'
      );
    }
  }, [showToast]);

  React.useEffect(() => {
    void runBootstrap();
  }, [runBootstrap]);

  React.useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemPrefersDark(mq.matches);
    const handler = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const themePref: ThemePreference = settings?.theme ?? 'light';
  const uiDensity: UiDensity = settings?.uiDensity ?? 'standard';
  const resolvedTheme: 'dark' | 'light' =
    themePref === 'system' ? (systemPrefersDark ? 'dark' : 'light') : themePref;

  React.useEffect(() => {
    document.documentElement.setAttribute('data-theme', resolvedTheme);
  }, [resolvedTheme]);

  React.useEffect(() => {
    document.documentElement.setAttribute('data-density', uiDensity);
  }, [uiDensity]);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;

    const ua = navigator.userAgent || '';
    setIsIosDevice(/iPad|iPhone|iPod/i.test(ua));

    const standaloneQuery = window.matchMedia?.('(display-mode: standalone)');
    const checkInstalled = () => {
      const iosStandalone = Boolean(
        (navigator as unknown as { standalone?: boolean }).standalone
      );
      setIsPwaInstalled(Boolean(standaloneQuery?.matches || iosStandalone));
    };
    checkInstalled();

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredInstallPrompt(event as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setIsPwaInstalled(true);
      setDeferredInstallPrompt(null);
      showToast('Finora berhasil dipasang di perangkat Anda!');
    };

    standaloneQuery?.addEventListener?.('change', checkInstalled);
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);

    return () => {
      standaloneQuery?.removeEventListener?.('change', checkInstalled);
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, [showToast]);

  const promptInstallPwa = React.useCallback(async (): Promise<
    'accepted' | 'dismissed' | 'unavailable'
  > => {
    if (!deferredInstallPrompt) return 'unavailable';
    try {
      await deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setDeferredInstallPrompt(null);
      }
      return choice.outcome;
    } catch {
      return 'unavailable';
    }
  }, [deferredInstallPrompt]);

  const togglePrivacyMask = React.useCallback(async () => {
    const next = !(settings?.showBalancesMasked ?? false);
    const res = await updateSettings({ showBalancesMasked: next });
    if (res.ok) {
      showToast(
        next ? 'Nominal disamarkan untuk privasi.' : 'Nominal ditampilkan kembali.',
        'info'
      );
    }
  }, [settings?.showBalancesMasked, showToast]);

  const setThemePreference = React.useCallback(
    async (theme: ThemePreference) => {
      await updateSettings({ theme });
    },
    []
  );

  const setUiDensity = React.useCallback(async (density: UiDensity) => {
    await updateSettings({ uiDensity: density });
  }, []);

  const value = React.useMemo<AppContextValue>(
    () => ({
      settings,
      resolvedTheme,
      uiDensity,
      isMasked: settings?.showBalancesMasked ?? false,
      useCalculatorKeypad: settings?.useCalculatorKeypad ?? true,
      isPinLockEnabled,
      isLocked,
      canInstallPwa: Boolean(deferredInstallPrompt) && !isPwaInstalled,
      isPwaInstalled,
      isIosDevice,
      promptInstallPwa,
      lockAppNow,
      unlockApp,
      togglePrivacyMask,
      setThemePreference,
      setUiDensity,
      showToast,
      bootstrapReady,
      recurringGeneratedCount,
      cappedRuleIds,
      liveSync,
    }),
    [
      settings,
      resolvedTheme,
      uiDensity,
      isPinLockEnabled,
      isLocked,
      deferredInstallPrompt,
      isPwaInstalled,
      isIosDevice,
      promptInstallPwa,
      lockAppNow,
      unlockApp,
      togglePrivacyMask,
      setThemePreference,
      setUiDensity,
      showToast,
      bootstrapReady,
      recurringGeneratedCount,
      cappedRuleIds,
      liveSync,
    ]
  );

  if (bootstrapError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-[var(--bg-canvas)]">
        <ErrorFallback
          title="Penyimpanan Lokal Tidak Tersedia"
          description={bootstrapError}
          onRetry={() => void runBootstrap()}
        />
      </div>
    );
  }

  return (
    <AppContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="no-print fixed top-16 sm:top-auto sm:bottom-6 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100%-2rem)] sm:w-auto pointer-events-none"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            className="finora-toast-in pointer-events-auto flex items-center gap-3 rounded-xl bg-[var(--bg-popover)] border border-[var(--border-strong)] pl-3.5 pr-2 py-2.5 text-sm text-[var(--text-primary)] shadow-[var(--overlay-shadow)]"
          >
            {toast.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-[var(--status-success)]" aria-hidden="true" />
            ) : toast.tone === 'error' ? (
              <AlertTriangle className="w-4 h-4 shrink-0 text-[var(--status-danger-text)]" aria-hidden="true" />
            ) : (
              <Info className="w-4 h-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
            )}
            <span className="flex-1 leading-snug">{toast.message}</span>
            <button
              type="button"
              aria-label="Tutup notifikasi"
              onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
              className="h-9 w-9 rounded-lg inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] active:scale-95 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}
