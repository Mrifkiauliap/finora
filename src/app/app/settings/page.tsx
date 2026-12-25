'use client';

import * as React from 'react';
import Link from 'next/link';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  ArrowUpRight,
  Calculator,
  Check,
  CheckCircle2,
  ChevronRight,
  Database,
  DatabaseBackup,
  Download,
  Eraser,
  HardDrive,
  History,
  Lock,
  Monitor,
  Moon,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sun,
  Tags,
  Trash2,
  Wallet,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { PinSecuritySection } from '@/components/settings/PinSecuritySection';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { TypedConfirmDialog } from '@/components/shared/TypedConfirmDialog';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input, NativeSelect } from '@/components/ui/Input';
import { Switch } from '@/components/ui/Switch';
import { CURRENT_DB_SCHEMA_VERSION, db } from '@/db/database';
import type { ThemePreference, UiDensity } from '@/db/types';
import { APP_VERSION } from '@/domain/changelog';
import { cn } from '@/lib/cn';
import {
  getStorageHealth,
  requestPersistentStorage,
  type StorageHealthInfo,
} from '@/services/bootstrapService';
import { loadDemoData } from '@/services/demoDataService';
import {
  repairDataIntegrity,
  runDataIntegrityCheck,
  type IntegrityReport,
} from '@/services/integrityService';
import {
  clearTransactionsOnly,
  factoryResetDatabase,
  updateSettings,
} from '@/services/settingsService';

type SettingsTab = 'general' | 'security' | 'finance' | 'data';

const SETTINGS_TABS: ReadonlyArray<{
  id: SettingsTab;
  label: string;
  description: string;
  icon: LucideIcon;
}> = [
  {
    id: 'general',
    label: 'Umum',
    description: 'Tema, kepadatan UI & keypad',
    icon: SlidersHorizontal,
  },
  {
    id: 'security',
    label: 'Keamanan',
    description: 'Kunci PIN lokal & auto-lock',
    icon: Lock,
  },
  {
    id: 'finance',
    label: 'Keuangan',
    description: 'Periode, anggaran & master data',
    icon: Wallet,
  },
  {
    id: 'data',
    label: 'Data & Sistem',
    description: 'Storage, sync, backup & reset',
    icon: HardDrive,
  },
];

export default function SettingsPage() {
  const {
    settings,
    bootstrapReady,
    isPinLockEnabled,
    uiDensity,
    canInstallPwa,
    isPwaInstalled,
    isIosDevice,
    promptInstallPwa,
    setThemePreference,
    setUiDensity,
    showToast,
  } = useAppContext();

  const [activeTab, setActiveTab] = React.useState<SettingsTab>('general');
  const [storageInfo, setStorageInfo] = React.useState<StorageHealthInfo | null>(null);
  const [demoOpen, setDemoOpen] = React.useState(false);
  const [loadingDemo, setLoadingDemo] = React.useState(false);

  // Clear Transactions Only state
  const [clearTxOpen, setClearTxOpen] = React.useState(false);
  const [includeTransfersInClear, setIncludeTransfersInClear] = React.useState(false);
  const [clearingTx, setClearingTx] = React.useState(false);

  // Full Factory Reset state
  const [resetOpen, setResetOpen] = React.useState(false);
  const [reseedDefault, setReseedDefault] = React.useState(true);
  const [resetting, setResetting] = React.useState(false);

  const [thresholdDraft, setThresholdDraft] = React.useState<number>(80);
  const [integrityReport, setIntegrityReport] = React.useState<IntegrityReport | null>(null);
  const [checkingIntegrity, setCheckingIntegrity] = React.useState(false);
  const [repairingIntegrity, setRepairingIntegrity] = React.useState(false);

  const counts = useLiveQuery(
    async () => {
      if (!bootstrapReady) return { transactions: 0, transfers: 0 };
      const [transactions, transfers] = await Promise.all([
        db.transactions.count(),
        db.accountTransfers.count(),
      ]);
      return { transactions, transfers };
    },
    [bootstrapReady],
    { transactions: 0, transfers: 0 }
  );

  React.useEffect(() => {
    const tabParam = new URLSearchParams(window.location.search).get('tab');
    if (
      tabParam === 'general' ||
      tabParam === 'security' ||
      tabParam === 'finance' ||
      tabParam === 'data'
    ) {
      setActiveTab(tabParam);
    }
  }, []);

  React.useEffect(() => {
    if (settings) {
      setThresholdDraft(settings.defaultWarningThresholdPct);
    }
  }, [settings]);

  React.useEffect(() => {
    void getStorageHealth().then(setStorageInfo);
  }, []);

  const handleRequestPersist = async () => {
    const res = await requestPersistentStorage();
    const updated = await getStorageHealth();
    setStorageInfo(updated);
    if (!res.supported) {
      showToast('Browser ini tidak mendukung Persistent Storage API.', 'info');
    } else if (res.granted) {
      showToast('Penyimpanan persisten disetujui oleh browser.');
    } else {
      showToast('Permintaan penyimpanan persisten ditolak oleh browser.', 'info');
    }
  };

  const handleThresholdSave = async () => {
    const res = await updateSettings({ defaultWarningThresholdPct: thresholdDraft });
    if (!res.ok) {
      showToast(res.error.message, 'error');
      return;
    }
    showToast('Ambang peringatan default diperbarui.');
  };

  const handleToggleCalculatorKeypad = async (checked: boolean) => {
    const res = await updateSettings({ useCalculatorKeypad: checked });
    if (!res.ok) {
      showToast(res.error.message, 'error');
      return;
    }
    showToast(
      checked
        ? 'Keypad kalkulator nominal diaktifkan.'
        : 'Keypad kalkulator dinonaktifkan. Input menggunakan keyboard standar.',
      'info'
    );
  };

  const handleConfirmLoadDemo = async () => {
    setLoadingDemo(true);
    const res = await loadDemoData();
    setLoadingDemo(false);
    setDemoOpen(false);
    if (!res.ok) {
      showToast(res.error.message, 'error');
      return;
    }
    showToast('Data contoh berhasil dimuat. Buka Dashboard untuk mencobanya.');
  };

  const handleConfirmClearTransactions = async () => {
    setClearingTx(true);
    const res = await clearTransactionsOnly('HAPUS TRANSAKSI', {
      includeTransfers: includeTransfersInClear,
    });
    setClearingTx(false);
    setClearTxOpen(false);
    if (!res.ok) {
      showToast(res.error.message, 'error');
      return;
    }
    const transferSuffix =
      res.data.deletedTransfers > 0
        ? ` dan ${res.data.deletedTransfers} transfer antar-akun`
        : '';
    showToast(
      `${res.data.deletedTransactions} transaksi${transferSuffix} dihapus. Akun, kategori, anggaran, target, utang, dan tagihan tetap aman.`
    );
  };

  const handleConfirmFactoryReset = async () => {
    setResetting(true);
    const res = await factoryResetDatabase('HAPUS', {
      reseedDefaultCategories: reseedDefault,
    });
    setResetting(false);
    setResetOpen(false);
    if (!res.ok) {
      showToast(res.error.message, 'error');
      return;
    }
    showToast('Seluruh data lokal berhasil dihapus.');
  };

  const handleRunIntegrityCheck = async () => {
    setCheckingIntegrity(true);
    const res = await runDataIntegrityCheck();
    setCheckingIntegrity(false);
    if (!res.ok) {
      showToast(res.error.message, 'error');
      return;
    }
    setIntegrityReport(res.data);
    if (res.data.issues.length === 0) {
      showToast(`Integritas data sehat (${res.data.totalRecords} data diperiksa).`);
    } else {
      showToast(`Ditemukan ${res.data.issues.length} masalah konsistensi data.`, 'info');
    }
  };

  const handleRepairIntegrity = async () => {
    setRepairingIntegrity(true);
    const repairRes = await repairDataIntegrity();
    if (!repairRes.ok) {
      setRepairingIntegrity(false);
      showToast(repairRes.error.message, 'error');
      return;
    }
    const recheck = await runDataIntegrityCheck();
    setRepairingIntegrity(false);
    if (recheck.ok) {
      setIntegrityReport(recheck.data);
    }
    showToast(`${repairRes.data.repairedCount} inkonsistensi data berhasil diperbaiki otomatis.`);
  };

  if (!bootstrapReady || !settings) {
    return (
      <div className="max-w-5xl mx-auto space-y-5 animate-pulse">
        <Card className="h-28" />
        <div className="grid grid-cols-1 lg:grid-cols-[248px_minmax(0,1fr)] gap-6">
          <Card className="h-64" />
          <Card className="h-80" />
        </div>
      </div>
    );
  }

  const formatMb = (bytes: number | null) =>
    bytes === null ? 'Tidak tersedia' : `${(bytes / (1024 * 1024)).toFixed(2)} MB`;

  const keypadEnabled = settings.useCalculatorKeypad ?? true;
  const themeLabel =
    settings.theme === 'dark' ? 'Gelap' : settings.theme === 'light' ? 'Terang' : 'Sistem';
  const densityLabel =
    uiDensity === 'minimal' ? 'Minimalis' : uiDensity === 'detailed' ? 'Lengkap' : 'Standar';

  const storageUsagePct =
    storageInfo?.usageBytes !== null &&
    storageInfo?.usageBytes !== undefined &&
    storageInfo?.quotaBytes !== null &&
    storageInfo?.quotaBytes !== undefined &&
    storageInfo.quotaBytes > 0
      ? Math.min(100, Math.max(1, (storageInfo.usageBytes / storageInfo.quotaBytes) * 100))
      : null;

  const canClearTransactions =
    counts.transactions > 0 || (includeTransfersInClear && counts.transfers > 0);

  return (
    <div className="max-w-5xl mx-auto space-y-5 sm:space-y-6">
      {/* Structured Overview Header + 4-Cell Ledger Status Strip */}
      <Card className="p-0 overflow-hidden">
        <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[var(--brand-subtle)] border border-[var(--brand-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold tracking-tight text-[var(--text-primary)]">
                Preferensi &amp; Konfigurasi Lokal
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                Seluruh pengaturan tersimpan langsung di perangkat Anda tanpa akun cloud.
              </p>
            </div>
          </div>

          <Link
            href="/app/changelog"
            className="inline-flex items-center justify-center gap-1.5 self-start sm:self-auto min-h-10 sm:min-h-0 h-9 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] text-xs font-semibold text-[var(--text-primary)] transition-colors shrink-0"
          >
            <History className="w-3.5 h-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>Finora v{APP_VERSION}</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
          </Link>
        </div>

        <dl className="grid grid-cols-2 sm:grid-cols-4 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-subtle)]">
          <div className="px-4 py-3">
            <dt className="text-[11px] font-medium text-[var(--text-secondary)]">Tampilan</dt>
            <dd className="text-xs sm:text-sm font-semibold text-[var(--text-primary)] mt-0.5 truncate">
              {themeLabel} · {densityLabel}
            </dd>
          </div>
          <div className="px-4 py-3 border-l border-[var(--border-subtle)] sm:border-l-0">
            <dt className="text-[11px] font-medium text-[var(--text-secondary)]">Kunci PIN</dt>
            <dd
              className={cn(
                'text-xs sm:text-sm font-semibold mt-0.5',
                isPinLockEnabled ? 'text-[var(--status-success)]' : 'text-[var(--text-primary)]'
              )}
            >
              {isPinLockEnabled ? 'Aktif' : 'Nonaktif'}
            </dd>
          </div>
          <div className="px-4 py-3">
            <dt className="text-[11px] font-medium text-[var(--text-secondary)]">Transaksi Lokal</dt>
            <dd className="text-xs sm:text-sm font-semibold tabular-nums text-[var(--text-primary)] mt-0.5">
              {counts.transactions.toLocaleString('id-ID')} catatan
            </dd>
          </div>
          <div className="px-4 py-3 border-l border-[var(--border-subtle)] sm:border-l-0">
            <dt className="text-[11px] font-medium text-[var(--text-secondary)]">Penyimpanan</dt>
            <dd className="text-xs sm:text-sm font-semibold text-[var(--text-primary)] mt-0.5 truncate">
              {storageInfo?.persisted ? 'Persisten' : 'Standar Browser'}
            </dd>
          </div>
        </dl>
      </Card>

      {/* Mobile & Tablet Grid Tabs (2x2 on phones, 4-col on sm/md — zero clipped overflow) */}
      <div
        role="tablist"
        aria-label="Kategori Pengaturan"
        className="lg:hidden grid grid-cols-2 sm:grid-cols-4 gap-2"
      >
        {SETTINGS_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'flex items-center justify-center sm:justify-start gap-2 min-h-11 px-3 py-2 rounded-xl text-xs font-semibold border transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.985] cursor-pointer',
                active
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-foreground)] border-transparent shadow-xs'
                  : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
              )}
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{tab.label}</span>
              {tab.id === 'security' && isPinLockEnabled ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    'w-1.5 h-1.5 rounded-full shrink-0',
                    active ? 'bg-[var(--accent-foreground)]' : 'bg-[var(--status-success)]'
                  )}
                />
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Main Split Layout: Desktop Left Submenu + Active Right Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-[248px_minmax(0,1fr)] gap-6 items-start">
        <aside className="hidden lg:block lg:sticky lg:top-22 space-y-3">
          <Card className="p-2">
            <nav aria-label="Submenu Pengaturan" className="space-y-1">
              {SETTINGS_TABS.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      'relative w-full flex items-start gap-3 px-3 py-2.5 rounded-xl text-left transition-colors active:scale-[0.99] cursor-pointer',
                      active
                        ? 'bg-[var(--brand-subtle)] text-[var(--accent-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                    )}
                  >
                    {active ? (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[var(--accent-primary)]"
                      />
                    ) : null}
                    <Icon
                      className={cn(
                        'w-4 h-4 shrink-0 mt-0.5',
                        active ? 'text-[var(--accent-primary)]' : 'text-[var(--text-secondary)]'
                      )}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold truncate">{tab.label}</span>
                        {tab.id === 'security' ? (
                          <span
                            className={cn(
                              'text-[10px] font-semibold px-1.5 py-0.5 rounded-full',
                              isPinLockEnabled
                                ? 'bg-green-500/12 text-[var(--status-success)]'
                                : 'bg-[var(--bg-elevated)] text-[var(--text-muted)]'
                            )}
                          >
                            {isPinLockEnabled ? 'ON' : 'OFF'}
                          </span>
                        ) : null}
                      </div>
                      <p className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                        {tab.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </nav>
          </Card>

          <Card className="p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--text-primary)]">FinoraDB</span>
              <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                Skema v{CURRENT_DB_SCHEMA_VERSION}
              </span>
            </div>
            <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
              IndexedDB lokal tanpa server eksternal. Gunakan Backup JSON atau Sync P2P untuk pindah perangkat.
            </p>
          </Card>
        </aside>

        <div className="min-w-0 space-y-5 sm:space-y-6">
          {/* Submenu 1: Umum (Appearance & Input) */}
          {activeTab === 'general' ? (
            <>
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>Tampilan Layar</CardTitle>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                      Sesuaikan tema warna dan tingkat kepadatan informasi pada antarmuka.
                    </p>
                  </div>
                </CardHeader>

                <div className="divide-y divide-[var(--border-subtle)]">
                  {/* Theme Segmented Control */}
                  <div className="pb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="max-w-md">
                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        Tema Antarmuka
                      </p>
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                        Pilih mode Terang, Gelap, atau ikuti preferensi sistem perangkat.
                      </p>
                    </div>
                    <div
                      role="group"
                      aria-label="Pilih tema antarmuka"
                      className="grid grid-cols-3 sm:inline-flex rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-1 gap-1"
                    >
                      {(
                        [
                          { value: 'light', label: 'Terang', Icon: Sun },
                          { value: 'dark', label: 'Gelap', Icon: Moon },
                          { value: 'system', label: 'Sistem', Icon: Monitor },
                        ] as const
                      ).map(({ value, label, Icon }) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() => void setThemePreference(value as ThemePreference)}
                          aria-pressed={settings.theme === value}
                          className={cn(
                            'inline-flex items-center justify-center gap-1.5 min-h-10 sm:min-h-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors active:scale-[0.985] cursor-pointer',
                            settings.theme === value
                              ? 'bg-[var(--accent-primary)] text-[var(--accent-foreground)] shadow-xs'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]/60'
                          )}
                        >
                          <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* UI Density Selector */}
                  <div className="pt-5 space-y-3">
                    <div>
                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        Gaya Tampilan (Kepadatan UI)
                      </p>
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                        Atur seberapa ringkas atau lengkap teks keterangan pada kartu dan grafik.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {(
                        [
                          {
                            value: 'minimal',
                            label: 'Minimalis',
                            desc: 'Fokus pada angka dan aksi inti dengan kartu yang lebih ringkas.',
                          },
                          {
                            value: 'standard',
                            label: 'Standar',
                            desc: 'Seimbang untuk pemakaian harian tanpa teks penjelasan berlebihan.',
                          },
                          {
                            value: 'detailed',
                            label: 'Lengkap',
                            desc: 'Menampilkan seluruh keterangan metrik, sub-judul, dan rumus.',
                          },
                        ] as const
                      ).map((opt) => {
                        const active = uiDensity === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            aria-pressed={active}
                            onClick={() => {
                              void setUiDensity(opt.value as UiDensity);
                              showToast(`Gaya tampilan diubah ke mode ${opt.label}.`);
                            }}
                            className={cn(
                              'rounded-xl border p-3.5 text-left transition-[border-color,background-color,transform] duration-150 active:scale-[0.99] cursor-pointer',
                              active
                                ? 'border-[var(--accent-primary)] bg-[var(--brand-subtle)]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]'
                            )}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={cn(
                                  'text-xs font-bold',
                                  active ? 'text-[var(--accent-primary)]' : 'text-[var(--text-primary)]'
                                )}
                              >
                                {opt.label}
                              </span>
                              {active ? (
                                <span
                                  aria-hidden="true"
                                  className="w-5 h-5 rounded-full bg-[var(--accent-primary)] text-[var(--accent-foreground)] inline-flex items-center justify-center"
                                >
                                  <Check className="w-3 h-3" strokeWidth={2.5} />
                                </span>
                              ) : opt.value === 'standard' ? (
                                <Badge tone="neutral">Default</Badge>
                              ) : null}
                            </div>
                            <p className="text-[11px] text-[var(--text-secondary)] mt-1.5 leading-relaxed">
                              {opt.desc}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </Card>

              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>Privasi Layar &amp; Input Nominal</CardTitle>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                      Kontrol cepat untuk menyamarkan saldo dan mempercepat pencatatan angka.
                    </p>
                  </div>
                </CardHeader>

                <div className="divide-y divide-[var(--border-subtle)]">
                  {/* Privacy Mask */}
                  <div className="pb-5 flex items-center justify-between gap-4">
                    <div className="max-w-lg">
                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        Sembunyikan Nominal Saldo (Privacy Mask)
                      </p>
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                        Menyamarkan angka keuangan saat membuka Finora di tempat umum.
                      </p>
                    </div>
                    <Switch
                      aria-label="Sembunyikan nominal saldo secara default"
                      checked={settings.showBalancesMasked}
                      onCheckedChange={(checked) =>
                        void updateSettings({ showBalancesMasked: checked })
                      }
                    />
                  </div>

                  {/* Calculator Keypad Toggle */}
                  <div className="pt-5 flex items-center justify-between gap-4">
                    <div className="flex items-start gap-3 max-w-lg">
                      <div className="w-9 h-9 rounded-xl bg-[var(--brand-subtle)] border border-[var(--brand-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0 mt-0.5">
                        <Calculator className="w-4 h-4" aria-hidden="true" />
                      </div>
                      <div>
                        <p className="text-sm font-medium text-[var(--text-primary)]">
                          Keypad Kalkulator Nominal
                        </p>
                        <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                          Di ponsel, mengetuk kolom nominal otomatis membuka keypad kalkulator (+, −, ×, ÷, 000). Di desktop, tombol kalkulator tampil di sisi input.
                        </p>
                      </div>
                    </div>
                    <Switch
                      aria-label="Aktifkan keypad kalkulator untuk input nominal"
                      checked={keypadEnabled}
                      onCheckedChange={(checked) => void handleToggleCalculatorKeypad(checked)}
                    />
                  </div>
                </div>
              </Card>
            </>
          ) : null}

          {/* Submenu 2: Keamanan (PIN Lock) */}
          {activeTab === 'security' ? <PinSecuritySection /> : null}

          {/* Submenu 3: Keuangan */}
          {activeTab === 'finance' ? (
            <>
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>Aturan Periode &amp; Anggaran</CardTitle>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                      Preferensi awal minggu kalender serta ambang peringatan anggaran bulanan.
                    </p>
                  </div>
                  <Badge tone="neutral">IDR (Rp)</Badge>
                </CardHeader>

                <div className="divide-y divide-[var(--border-subtle)]">
                  <div className="pb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="max-w-md">
                      <label
                        htmlFor="set-week"
                        className="text-sm font-medium text-[var(--text-primary)]"
                      >
                        Hari Awal Minggu
                      </label>
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                        Digunakan pada kalender keuangan dan pengelompokan mingguan.
                      </p>
                    </div>
                    <NativeSelect
                      id="set-week"
                      value={String(settings.firstDayOfWeek)}
                      onChange={(e) =>
                        void updateSettings({
                          firstDayOfWeek: e.target.value === '0' ? 0 : 1,
                        })
                      }
                      className="sm:w-44"
                    >
                      <option value="1">Senin</option>
                      <option value="0">Minggu</option>
                    </NativeSelect>
                  </div>

                  <div className="pt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="max-w-md">
                      <label
                        htmlFor="set-thresh"
                        className="text-sm font-medium text-[var(--text-primary)]"
                      >
                        Ambang Peringatan Anggaran Default (%)
                      </label>
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                        Rentang valid 50% hingga 95% (default 80%).
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Input
                        id="set-thresh"
                        type="number"
                        min={50}
                        max={95}
                        value={thresholdDraft}
                        onChange={(e) => setThresholdDraft(Number(e.target.value))}
                        className="w-24 tabular-nums"
                      />
                      <Button size="sm" variant="secondary" onClick={() => void handleThresholdSave()}>
                        Simpan
                      </Button>
                    </div>
                  </div>
                </div>
              </Card>

              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>Master Data Keuangan</CardTitle>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                      Kelola daftar rekening bank, e-wallet, dompet tunai, serta kategori transaksi.
                    </p>
                  </div>
                </CardHeader>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Link
                    href="/app/accounts"
                    className="group flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:shadow-[var(--card-shadow-hover)] active:scale-[0.99] transition-[border-color,box-shadow,transform] duration-150"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-[var(--brand-subtle)] border border-[var(--brand-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                        <Wallet className="w-4 h-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-primary)] transition-colors truncate">
                          Akun &amp; Dompet
                        </p>
                        <p className="text-xs text-[var(--text-secondary)] truncate">
                          Bank, e-wallet, saldo awal &amp; transfer
                        </p>
                      </div>
                    </div>
                    <ChevronRight
                      className="w-4 h-4 text-[var(--text-muted)] group-hover:text-[var(--accent-primary)] group-hover:translate-x-0.5 transition-all shrink-0"
                      aria-hidden="true"
                    />
                  </Link>

                  <Link
                    href="/app/categories"
                    className="group flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:shadow-[var(--card-shadow-hover)] active:scale-[0.99] transition-[border-color,box-shadow,transform] duration-150"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-sky-500/12 border border-sky-500/25 text-[var(--chart-3)] flex items-center justify-center shrink-0">
                        <Tags className="w-4 h-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-primary)] transition-colors truncate">
                          Kategori Transaksi
                        </p>
                        <p className="text-xs text-[var(--text-secondary)] truncate">
                          Ikon, warna, urutan &amp; arsip kategori
                        </p>
                      </div>
                    </div>
                    <ChevronRight
                      className="w-4 h-4 text-[var(--text-muted)] group-hover:text-[var(--accent-primary)] group-hover:translate-x-0.5 transition-all shrink-0"
                      aria-hidden="true"
                    />
                  </Link>
                </div>
              </Card>
            </>
          ) : null}

          {/* Submenu 4: Data & Sistem */}
          {activeTab === 'data' ? (
            <div className="space-y-5 sm:space-y-6">
              {/* Storage, Sync & Backup */}
              <Card>
                <CardHeader>
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[var(--brand-subtle)] border border-[var(--brand-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                      <HardDrive className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <CardTitle>Penyimpanan Lokal, Sync &amp; Cadangan</CardTitle>
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                        Pantau kuota browser, buat cadangan terenkripsi, atau sinkronkan antar perangkat.
                      </p>
                    </div>
                  </div>
                  <Badge tone={storageInfo?.persisted ? 'success' : 'neutral'}>
                    {storageInfo?.persisted ? 'Persisten' : 'Standar Browser'}
                  </Badge>
                </CardHeader>

                <div className="space-y-5 text-sm">
                  <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-4 space-y-3">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <p className="text-xs text-[var(--text-secondary)]">Estimasi Terpakai</p>
                        <p className="text-base font-bold tabular-nums text-[var(--text-primary)] mt-0.5">
                          {formatMb(storageInfo?.usageBytes ?? null)}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-[var(--text-secondary)]">Kuota Browser</p>
                        <p className="text-base font-bold tabular-nums text-[var(--text-primary)] mt-0.5">
                          {formatMb(storageInfo?.quotaBytes ?? null)}
                        </p>
                      </div>
                    </div>
                    {storageUsagePct !== null ? (
                      <div
                        role="progressbar"
                        aria-label="Persentase penggunaan penyimpanan lokal"
                        aria-valuenow={Math.round(storageUsagePct)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        className="h-1.5 w-full rounded-full bg-[var(--bg-elevated)] overflow-hidden"
                      >
                        <div
                          className="h-full rounded-full bg-[var(--accent-graphic)]"
                          style={{ width: `${storageUsagePct}%` }}
                        />
                      </div>
                    ) : null}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <Link
                      href="/app/settings/backup"
                      className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-0 sm:h-10 px-4 rounded-[10px] bg-[var(--accent-primary)] text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)] active:scale-[0.985] shadow-xs font-semibold text-sm transition-[background-color,transform] duration-150"
                    >
                      <DatabaseBackup className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Backup &amp; Restore</span>
                    </Link>
                    <Link
                      href="/app/sync"
                      className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-0 sm:h-10 px-4 rounded-[10px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated-hover)] hover:border-[var(--border-strong)] active:scale-[0.985] font-medium text-sm transition-[background-color,border-color,transform] duration-150"
                    >
                      <RefreshCw
                        className="w-4 h-4 text-[var(--accent-primary)] shrink-0"
                        aria-hidden="true"
                      />
                      <span>Sync HP ↔ Laptop</span>
                    </Link>
                    <Button
                      variant="secondary"
                      onClick={() => void handleRequestPersist()}
                      className="w-full"
                    >
                      <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Penyimpanan Persisten</span>
                    </Button>
                  </div>

                  <div className="pt-4 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="max-w-lg">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-[var(--text-primary)]">
                          Data Contoh (Mode Coba)
                        </p>
                        <Badge tone="accent">Demo</Badge>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                        Isi database lokal dengan akun BSI, Bank Jago, GoPay, Dana, dan 3 bulan transaksi contoh.
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      onClick={() => setDemoOpen(true)}
                      className="w-full sm:w-auto shrink-0"
                    >
                      <Database
                        className="w-4 h-4 text-[var(--accent-primary)]"
                        aria-hidden="true"
                      />
                      Muat Data Contoh
                    </Button>
                  </div>
                </div>
              </Card>

              {/* Data Integrity & PWA in balanced 2-column grid on xl, stacked on smaller screens */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 sm:gap-6 items-start">
                <Card>
                  <CardHeader>
                    <div className="flex items-start gap-2.5 min-w-0">
                      <ShieldAlert
                        className="w-5 h-5 text-[var(--accent-primary)] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <CardTitle>Integritas Database</CardTitle>
                        <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                          Validasi referensi akun/kategori, saldo target, dan status cicilan utang.
                        </p>
                      </div>
                    </div>
                    {integrityReport ? (
                      <Badge tone={integrityReport.issues.length === 0 ? 'success' : 'warning'}>
                        {integrityReport.issues.length === 0
                          ? 'Sehat'
                          : `${integrityReport.issues.length} Temuan`}
                      </Badge>
                    ) : null}
                  </CardHeader>

                  <div className="space-y-4 text-sm">
                    <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2">
                      <Button
                        variant="secondary"
                        disabled={checkingIntegrity || repairingIntegrity}
                        onClick={() => void handleRunIntegrityCheck()}
                      >
                        <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                        {checkingIntegrity ? 'Memeriksa...' : 'Periksa Integritas'}
                      </Button>
                      {integrityReport && integrityReport.fixableCount > 0 ? (
                        <Button
                          disabled={repairingIntegrity || checkingIntegrity}
                          onClick={() => void handleRepairIntegrity()}
                        >
                          <Wrench className="w-4 h-4" aria-hidden="true" />
                          {repairingIntegrity
                            ? 'Memperbaiki...'
                            : `Perbaiki (${integrityReport.fixableCount})`}
                        </Button>
                      ) : null}
                    </div>

                    {integrityReport ? (
                      integrityReport.issues.length === 0 ? (
                        <div className="rounded-xl bg-[var(--brand-subtle)] border border-[var(--brand-soft)] p-3.5 flex items-center gap-2.5 text-xs text-[var(--status-success)]">
                          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>
                            Seluruh {integrityReport.totalRecords} baris data konsisten tanpa referensi yatim.
                          </span>
                        </div>
                      ) : (
                        <ul className="space-y-2">
                          {integrityReport.issues.slice(0, 6).map((issue) => (
                            <li
                              key={issue.id}
                              className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3 text-xs space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-[var(--text-primary)]">
                                  {issue.title}
                                </span>
                                <Badge tone={issue.severity === 'error' ? 'danger' : 'warning'}>
                                  {issue.autoFixable ? 'Auto-fix' : 'Manual'}
                                </Badge>
                              </div>
                              <p className="text-[var(--text-secondary)]">{issue.detail}</p>
                            </li>
                          ))}
                          {integrityReport.issues.length > 6 ? (
                            <li className="text-xs text-[var(--text-secondary)]">
                              Dan {integrityReport.issues.length - 6} temuan lainnya...
                            </li>
                          ) : null}
                        </ul>
                      )
                    ) : null}
                  </div>
                </Card>

                <Card>
                  <CardHeader>
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Smartphone
                        className="w-5 h-5 text-[var(--accent-primary)] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <CardTitle>Aplikasi Offline (PWA)</CardTitle>
                        <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                          Pasang di layar utama HP atau desktop untuk akses cepat tanpa sinyal.
                        </p>
                      </div>
                    </div>
                    <Badge
                      tone={isPwaInstalled ? 'success' : canInstallPwa ? 'accent' : 'neutral'}
                    >
                      {isPwaInstalled
                        ? 'Terpasang'
                        : canInstallPwa
                        ? 'Siap'
                        : 'Browser'}
                    </Badge>
                  </CardHeader>

                  {isPwaInstalled ? (
                    <div className="rounded-xl bg-[var(--brand-subtle)] border border-[var(--brand-soft)] p-3.5 flex items-center gap-2.5 text-xs text-[var(--status-success)]">
                      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>
                        Finora berjalan dalam mode aplikasi mandiri (PWA) dengan dukungan cache offline aktif.
                      </span>
                    </div>
                  ) : canInstallPwa ? (
                    <div className="space-y-3">
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                        Browser Anda mendukung pemasangan langsung tanpa melalui App Store.
                      </p>
                      <Button
                        className="w-full sm:w-auto"
                        onClick={() => {
                          void promptInstallPwa().then((outcome) => {
                            if (outcome === 'dismissed') {
                              showToast(
                                'Pemasangan dibatalkan. Anda dapat memasangnya lagi kapan saja.',
                                'info'
                              );
                            }
                          });
                        }}
                      >
                        <Download className="w-4 h-4" aria-hidden="true" />
                        Instal Aplikasi Finora
                      </Button>
                    </div>
                  ) : isIosDevice ? (
                    <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3.5 text-xs text-[var(--text-secondary)] space-y-1.5 leading-relaxed">
                      <p className="font-semibold text-[var(--text-primary)]">
                        Cara Pasang di iPhone / iPad (Safari):
                      </p>
                      <p>1. Ketuk ikon Bagikan (Share) di bilah bawah Safari.</p>
                      <p>2. Pilih Tambahkan ke Layar Utama (Add to Home Screen).</p>
                    </div>
                  ) : (
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      Jika tombol instal belum muncul, buka menu browser lalu pilih{' '}
                      <strong className="text-[var(--text-primary)]">
                        Instal Finora / Tambahkan ke Layar Utama
                      </strong>
                      , atau klik ikon instal di ujung bilah alamat.
                    </p>
                  )}
                </Card>
              </div>

              {/* Zona Bahaya: 2-Column Responsive Split (Hapus Transaksi Saja + Hapus Semua Data) */}
              <Card className="border-red-500/35">
                <CardHeader>
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle
                      className="w-5 h-5 text-[var(--status-danger-text)] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div>
                      <CardTitle className="text-[var(--status-danger-text)]">
                        Zona Bahaya
                      </CardTitle>
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                        Tindakan di bawah bersifat permanen. Buat Backup JSON terlebih dahulu bila data masih dibutuhkan.
                      </p>
                    </div>
                  </div>
                </CardHeader>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Option 1: Hapus Transaksi Saja */}
                  <div className="rounded-xl bg-[var(--bg-canvas)] border border-amber-500/30 p-4 flex flex-col justify-between gap-4">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-[var(--text-primary)]">
                          Hapus Transaksi Saja
                        </h3>
                        <Badge tone="warning">
                          {counts.transactions.toLocaleString('id-ID')} transaksi
                        </Badge>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                        Mengosongkan riwayat pemasukan dan pengeluaran agar Anda bisa mulai mencatat periode baru dari nol.
                      </p>
                      <p className="text-xs text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-lg px-3 py-2 leading-relaxed">
                        <span className="font-semibold text-[var(--status-success)]">Tetap aman:</span>{' '}
                        akun &amp; saldo awal, kategori, anggaran, target tabungan, tagihan berulang, utang &amp; piutang, dan pengaturan.
                      </p>
                      <label className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)] pt-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={includeTransfersInClear}
                          onChange={(e) => setIncludeTransfersInClear(e.target.checked)}
                          className="mt-0.5 h-4 w-4 rounded accent-[var(--accent-primary)] cursor-pointer"
                        />
                        <span>
                          Ikut hapus riwayat transfer antar-akun (
                          {counts.transfers.toLocaleString('id-ID')})
                        </span>
                      </label>
                    </div>

                    <Button
                      variant="outline"
                      disabled={!canClearTransactions}
                      onClick={() => setClearTxOpen(true)}
                      className="w-full border-amber-500/45 text-[var(--status-warning-text)] hover:bg-amber-500/10 hover:border-amber-500/70"
                    >
                      <Eraser className="w-4 h-4" aria-hidden="true" />
                      Hapus Transaksi Saja
                    </Button>
                  </div>

                  {/* Option 2: Hapus Semua Data Lokal */}
                  <div className="rounded-xl bg-[var(--bg-canvas)] border border-red-500/35 p-4 flex flex-col justify-between gap-4">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-[var(--status-danger-text)]">
                          Hapus Semua Data Lokal
                        </h3>
                        <Badge tone="danger">Reset Penuh</Badge>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                        Menghapus seluruh transaksi, akun, kategori kustom, anggaran, target, jadwal tagihan berulang, utang/piutang, dan pengaturan dari browser ini.
                      </p>
                      <label className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)] pt-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={reseedDefault}
                          onChange={(e) => setReseedDefault(e.target.checked)}
                          className="mt-0.5 h-4 w-4 rounded accent-[var(--accent-primary)] cursor-pointer"
                        />
                        <span>Siapkan ulang kategori &amp; akun bawaan setelah reset</span>
                      </label>
                    </div>

                    <Button
                      variant="destructive"
                      onClick={() => setResetOpen(true)}
                      className="w-full"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                      Hapus Semua Data Lokal
                    </Button>
                  </div>
                </div>
              </Card>
            </div>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={demoOpen}
        onOpenChange={setDemoOpen}
        title="Muat Data Contoh?"
        description="Seluruh transaksi, akun, anggaran, target, dan jadwal berulang yang ada saat ini akan diganti dengan data contoh Finora."
        confirmLabel="Ya, Muat Data Contoh"
        loading={loadingDemo}
        onConfirm={handleConfirmLoadDemo}
      />

      <TypedConfirmDialog
        open={clearTxOpen}
        onOpenChange={setClearTxOpen}
        title="Hapus Seluruh Riwayat Transaksi?"
        description={`Sebanyak ${counts.transactions.toLocaleString('id-ID')} transaksi${
          includeTransfersInClear && counts.transfers > 0
            ? ` dan ${counts.transfers.toLocaleString('id-ID')} transfer antar-akun`
            : ''
        } akan dihapus permanen. Akun, kategori, anggaran, target tabungan, tagihan berulang, utang/piutang, dan pengaturan tetap dipertahankan.`}
        requiredKeyword="HAPUS TRANSAKSI"
        confirmLabel="Hapus Transaksi Saja"
        loading={clearingTx}
        onConfirm={handleConfirmClearTransactions}
      />

      <TypedConfirmDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        title="Hapus Seluruh Data Lokal?"
        description="Tindakan ini mengosongkan seluruh catatan keuangan Anda di FinoraDB dan tidak dapat dibatalkan."
        requiredKeyword="HAPUS"
        confirmLabel="Hapus Permanen"
        loading={resetting}
        onConfirm={handleConfirmFactoryReset}
      />
    </div>
  );
}
