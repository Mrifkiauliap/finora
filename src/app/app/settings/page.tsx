'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  ChevronRight,
  DatabaseBackup,
  Download,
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
  Sparkles,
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
import { CURRENT_DB_SCHEMA_VERSION } from '@/db/database';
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
import { factoryResetDatabase, updateSettings } from '@/services/settingsService';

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
    description: 'Tema, privasi nominal & keypad',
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
  const [resetOpen, setResetOpen] = React.useState(false);
  const [reseedDefault, setReseedDefault] = React.useState(true);
  const [resetting, setResetting] = React.useState(false);
  const [thresholdDraft, setThresholdDraft] = React.useState<number>(80);
  const [integrityReport, setIntegrityReport] = React.useState<IntegrityReport | null>(null);
  const [checkingIntegrity, setCheckingIntegrity] = React.useState(false);
  const [repairingIntegrity, setRepairingIntegrity] = React.useState(false);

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
    showToast('Data contoh berhasil dimuat! Buka Dashboard untuk mencobanya.');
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
      showToast(
        `Ditemukan ${res.data.issues.length} masalah konsistensi data.`,
        'info'
      );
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
      <div className="max-w-5xl mx-auto space-y-4 animate-pulse">
        <Card className="h-20" />
        <div className="grid grid-cols-1 md:grid-cols-[224px_minmax(0,1fr)] gap-6">
          <Card className="h-52" />
          <Card className="h-72" />
        </div>
      </div>
    );
  }

  const formatMb = (bytes: number | null) =>
    bytes === null ? 'Tidak tersedia' : `${(bytes / (1024 * 1024)).toFixed(2)} MB`;

  const keypadEnabled = settings.useCalculatorKeypad ?? true;

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      {/* Compact Header Strip */}
      <Card className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-[var(--accent-primary)] flex items-center justify-center shrink-0">
            <SlidersHorizontal className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Preferensi &amp; Konfigurasi Lokal
            </h2>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Semua pengaturan tersimpan langsung di perangkat Anda tanpa akun cloud.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <Badge tone="neutral">
            Tampilan:{' '}
            {uiDensity === 'minimal'
              ? 'Minimalis'
              : uiDensity === 'detailed'
              ? 'Lengkap'
              : 'Standar'}
          </Badge>
          <Badge tone={isPinLockEnabled ? 'success' : 'neutral'}>
            PIN: {isPinLockEnabled ? 'Aktif' : 'Nonaktif'}
          </Badge>
          <Badge tone={keypadEnabled ? 'accent' : 'neutral'}>
            Keypad: {keypadEnabled ? 'Aktif' : 'Standar'}
          </Badge>
          <Badge tone={storageInfo?.persisted ? 'success' : 'neutral'}>
            {storageInfo?.persisted ? 'Persisten' : 'Standar Browser'}
          </Badge>
        </div>
      </Card>

      {/* Mobile Horizontal Submenu Pills */}
      <div
        role="tablist"
        aria-label="Kategori Pengaturan"
        className="md:hidden flex items-center gap-2 overflow-x-auto pb-1"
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
                'inline-flex items-center gap-2 h-9 px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap border transition-colors shrink-0 cursor-pointer',
                active
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-foreground)] border-transparent'
                  : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
              )}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{tab.label}</span>
              {tab.id === 'security' && isPinLockEnabled ? (
                <span
                  className={cn(
                    'w-1.5 h-1.5 rounded-full',
                    active ? 'bg-[var(--accent-foreground)]' : 'bg-[var(--status-success)]'
                  )}
                />
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Main Split Layout: Desktop Left Submenu + Active Right Panel */}
      <div className="grid grid-cols-1 md:grid-cols-[228px_minmax(0,1fr)] gap-6 items-start">
        <aside className="hidden md:block md:sticky md:top-22">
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
                      'w-full flex items-start gap-3 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer',
                      active
                        ? 'bg-emerald-500/15 text-[var(--accent-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                    )}
                  >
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
                                ? 'bg-green-500/15 text-[var(--status-success)]'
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
        </aside>

        <div className="min-w-0 space-y-6">
          {/* Submenu 1: Umum (Appearance & Input) */}
          {activeTab === 'general' ? (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Tampilan &amp; Input Nominal</CardTitle>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Atur tema layar, privasi saldo, dan mode keyboard angka.
                  </p>
                </div>
              </CardHeader>

              <div className="divide-y divide-[var(--border-subtle)]">
                {/* Theme Segmented Control */}
                <div className="pb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      Tema Antarmuka
                    </p>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                      Pilih mode Terang, Gelap, atau ikuti preferensi perangkat.
                    </p>
                  </div>
                  <div className="inline-flex rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-1 gap-1 self-start sm:self-auto">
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
                          'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer',
                          settings.theme === value
                            ? 'bg-[var(--accent-primary)] text-[var(--accent-foreground)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        )}
                      >
                        <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* UI Density Selector */}
                <div className="py-5 space-y-3">
                  <div>
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      Gaya Tampilan (Kepadatan UI)
                    </p>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                      Sesuaikan seberapa ringkas atau lengkap teks penjelasan ditampilkan di kartu dan grafik.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {(
                      [
                        {
                          value: 'minimal',
                          label: 'Minimalis',
                          desc: 'Hanya angka & aksi inti, kartu lebih rapat, tanpa deskripsi.',
                        },
                        {
                          value: 'standard',
                          label: 'Standar',
                          desc: 'Ringkas & seimbang untuk penggunaan harian tanpa teks penuh.',
                        },
                        {
                          value: 'detailed',
                          label: 'Lengkap',
                          desc: 'Tampilkan seluruh penjelasan metrik, sub-keterangan, dan formula.',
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
                            'rounded-xl border p-3 text-left transition-colors cursor-pointer',
                            active
                              ? 'border-[var(--accent-primary)] bg-emerald-500/10'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-control)]'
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
                            {opt.value === 'standard' ? (
                              <Badge tone={active ? 'accent' : 'neutral'}>Default</Badge>
                            ) : null}
                          </div>
                          <p className="text-[11px] text-[var(--text-secondary)] mt-1 leading-relaxed">
                            {opt.desc}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Privacy Mask */}
                <div className="py-5 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      Sembunyikan Nominal Saldo (Privacy Mask)
                    </p>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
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
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-[var(--accent-primary)] flex items-center justify-center shrink-0 mt-0.5">
                      <Calculator className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        Keypad Kalkulator Nominal (ala GoPay)
                      </p>
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                        Di HP, mengetuk kolom nominal otomatis membuka keypad kalkulator (+, −, ×, ÷, 000). Di desktop, tombol kalkulator muncul di sisi input.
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
          ) : null}

          {/* Submenu 2: Keamanan (PIN Lock) */}
          {activeTab === 'security' ? <PinSecuritySection /> : null}

          {/* Submenu 3: Keuangan */}
          {activeTab === 'finance' ? (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Preferensi Keuangan &amp; Pengelolaan</CardTitle>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Pengaturan periode mingguan, batas anggaran, dan master data akun/kategori.
                  </p>
                </div>
                <Badge tone="neutral">IDR (Rp)</Badge>
              </CardHeader>

              <div className="divide-y divide-[var(--border-subtle)]">
                <div className="pb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <label
                      htmlFor="set-week"
                      className="text-sm font-medium text-[var(--text-primary)]"
                    >
                      Hari Awal Minggu
                    </label>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                      Digunakan untuk kalender keuangan dan pengelompokan mingguan.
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

                <div className="py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <label
                      htmlFor="set-thresh"
                      className="text-sm font-medium text-[var(--text-primary)]"
                    >
                      Ambang Peringatan Anggaran Default (%)
                    </label>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                      Rentang 50% – 95% (default 80%).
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
                      className="w-24"
                    />
                    <Button size="sm" variant="secondary" onClick={() => void handleThresholdSave()}>
                      Simpan
                    </Button>
                  </div>
                </div>

                <div className="pt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Link
                    href="/app/accounts"
                    className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)]/50 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                        <Wallet className="w-4 h-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                          Akun &amp; Dompet
                        </p>
                        <p className="text-xs text-[var(--text-secondary)] truncate">
                          Bank, e-wallet &amp; transfer
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                  </Link>

                  <Link
                    href="/app/categories"
                    className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)]/50 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-sky-500/15 text-[var(--chart-3)] flex items-center justify-center shrink-0">
                        <Tags className="w-4 h-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                          Kategori Transaksi
                        </p>
                        <p className="text-xs text-[var(--text-secondary)] truncate">
                          Ikon, warna &amp; arsip kategori
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                  </Link>
                </div>
              </div>
            </Card>
          ) : null}

          {/* Submenu 4: Data & Sistem */}
          {activeTab === 'data' ? (
            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <HardDrive className="w-5 h-5 text-[var(--accent-primary)]" aria-hidden="true" />
                    <CardTitle>Penyimpanan Lokal &amp; Data</CardTitle>
                  </div>
                  <Badge tone={storageInfo?.persisted ? 'success' : 'neutral'}>
                    {storageInfo?.persisted ? 'Persisten' : 'Standar Browser'}
                  </Badge>
                </CardHeader>

                <div className="space-y-5 text-sm">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-4">
                    <div>
                      <p className="text-xs text-[var(--text-secondary)]">Estimasi Terpakai</p>
                      <p className="font-semibold tabular-nums mt-0.5">
                        {formatMb(storageInfo?.usageBytes ?? null)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[var(--text-secondary)]">Kuota Browser</p>
                      <p className="font-semibold tabular-nums mt-0.5">
                        {formatMb(storageInfo?.quotaBytes ?? null)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <Button variant="secondary" onClick={() => void handleRequestPersist()}>
                      <ShieldCheck className="w-4 h-4" />
                      Minta Penyimpanan Persisten
                    </Button>
                    <Link
                      href="/app/sync"
                      className="inline-flex items-center gap-2 h-10 px-4 rounded-[10px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] font-medium text-sm"
                    >
                      <RefreshCw className="w-4 h-4 text-[var(--accent-primary)]" />
                      Sync HP ↔ Laptop (P2P)
                    </Link>
                    <Link
                      href="/app/settings/backup"
                      className="inline-flex items-center gap-2 h-10 px-4 rounded-[10px] bg-[var(--accent-primary)] text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)] font-semibold text-sm"
                    >
                      <DatabaseBackup className="w-4 h-4" />
                      Backup &amp; Restore JSON
                    </Link>
                  </div>

                  <div className="pt-4 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-[var(--text-primary)]">
                          Data Contoh (Mode Coba)
                        </p>
                        <Badge tone="accent">Demo</Badge>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                        Isi database lokal dengan akun BSI, Bank Jago, GoPay, Dana, dan 3 bulan transaksi contoh.
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      onClick={() => setDemoOpen(true)}
                      className="shrink-0 self-start sm:self-auto"
                    >
                      <Sparkles className="w-4 h-4 text-[var(--accent-primary)]" aria-hidden="true" />
                      Muat Data Contoh
                    </Button>
                  </div>
                </div>
              </Card>

              <Card>
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="w-5 h-5 text-[var(--accent-primary)]" aria-hidden="true" />
                    <div>
                      <CardTitle>Pemeriksaan Integritas Data</CardTitle>
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                        Validasi referensi akun/kategori, saldo target vs kontribusi, dan status cicilan utang secara lokal.
                      </p>
                    </div>
                  </div>
                  {integrityReport ? (
                    <Badge tone={integrityReport.issues.length === 0 ? 'success' : 'warning'}>
                      {integrityReport.issues.length === 0
                        ? 'Data Sehat'
                        : `${integrityReport.issues.length} Temuan`}
                    </Badge>
                  ) : null}
                </CardHeader>

                <div className="space-y-4 text-sm">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Button
                      variant="secondary"
                      disabled={checkingIntegrity || repairingIntegrity}
                      onClick={() => void handleRunIntegrityCheck()}
                    >
                      <ShieldCheck className="w-4 h-4" />
                      {checkingIntegrity ? 'Memeriksa...' : 'Periksa Integritas Data'}
                    </Button>
                    {integrityReport && integrityReport.fixableCount > 0 ? (
                      <Button
                        disabled={repairingIntegrity || checkingIntegrity}
                        onClick={() => void handleRepairIntegrity()}
                      >
                        <Wrench className="w-4 h-4" />
                        {repairingIntegrity
                          ? 'Memperbaiki...'
                          : `Perbaiki Otomatis (${integrityReport.fixableCount})`}
                      </Button>
                    ) : null}
                  </div>

                  {integrityReport ? (
                    integrityReport.issues.length === 0 ? (
                      <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 flex items-center gap-2.5 text-xs text-[var(--status-success)]">
                        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>
                          Seluruh {integrityReport.totalRecords} baris data di FinoraDB konsisten tanpa referensi yatim.
                        </span>
                      </div>
                    ) : (
                      <ul className="space-y-2">
                        {integrityReport.issues.slice(0, 8).map((issue) => (
                          <li
                            key={issue.id}
                            className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3 text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-[var(--text-primary)]">
                                {issue.title}
                              </span>
                              <Badge tone={issue.severity === 'error' ? 'danger' : 'warning'}>
                                {issue.autoFixable ? 'Bisa Diperbaiki' : 'Manual'}
                              </Badge>
                            </div>
                            <p className="text-[var(--text-secondary)]">{issue.detail}</p>
                          </li>
                        ))}
                        {integrityReport.issues.length > 8 ? (
                          <li className="text-xs text-[var(--text-secondary)]">
                            Dan {integrityReport.issues.length - 8} temuan lainnya...
                          </li>
                        ) : null}
                      </ul>
                    )
                  ) : null}
                </div>
              </Card>

              <Card>
                <CardHeader>
                    <div className="flex items-center gap-2">
                      <Smartphone className="w-5 h-5 text-[var(--accent-primary)]" aria-hidden="true" />
                      <div>
                        <CardTitle>Instal Aplikasi (PWA)</CardTitle>
                        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                          Pasang Finora di layar utama HP atau desktop untuk akses cepat dan mode offline penuh.
                        </p>
                      </div>
                    </div>
                    <Badge
                      tone={isPwaInstalled ? 'success' : canInstallPwa ? 'accent' : 'neutral'}
                    >
                      {isPwaInstalled
                        ? 'Terpasang'
                        : canInstallPwa
                        ? 'Siap Dipasang'
                        : 'Browser'}
                    </Badge>
                  </CardHeader>

                  {isPwaInstalled ? (
                    <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 flex items-center gap-2.5 text-xs text-[var(--status-success)]">
                      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>
                        Finora sedang berjalan dalam mode aplikasi mandiri (PWA) dengan dukungan cache offline aktif.
                      </span>
                    </div>
                  ) : canInstallPwa ? (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <p className="text-xs text-[var(--text-secondary)]">
                        Browser Anda mendukung pemasangan langsung tanpa melalui App Store.
                      </p>
                      <Button
                        className="w-full sm:w-auto shrink-0"
                        onClick={() => {
                          void promptInstallPwa().then((outcome) => {
                            if (outcome === 'dismissed') {
                              showToast('Pemasangan dibatalkan. Anda dapat memasangnya lagi kapan saja.', 'info');
                            }
                          });
                        }}
                      >
                        <Download className="w-4 h-4" />
                        Instal Aplikasi Finora
                      </Button>
                    </div>
                  ) : isIosDevice ? (
                    <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3.5 text-xs text-[var(--text-secondary)] space-y-1">
                      <p className="font-semibold text-[var(--text-primary)]">
                        Cara Pasang di iPhone / iPad (Safari):
                      </p>
                      <p>
                        1. Ketuk ikon <strong>Bagikan (Share)</strong> di bilah bawah Safari.
                      </p>
                      <p>
                        2. Pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong> lalu ketuk Tambah.
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-[var(--text-secondary)]">
                      Jika tombol instal belum muncul, buka menu browser (⋮) lalu pilih{' '}
                      <strong className="text-[var(--text-primary)]">Instal Finora / Tambahkan ke Layar Utama</strong>, atau klik ikon instal di ujung bilah alamat.
                    </p>
                  )}
                </Card>

              <Card className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[var(--bg-elevated)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                    <History className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-[var(--text-primary)]">
                        Tentang Finora v{APP_VERSION}
                      </h3>
                      <Badge tone="neutral">FinoraDB v{CURRENT_DB_SCHEMA_VERSION}</Badge>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                      Lihat catatan rilis, fitur baru, dan perbaikan di setiap versi aplikasi.
                    </p>
                  </div>
                </div>
                <Link
                  href="/app/changelog"
                  className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-[10px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] font-medium text-sm shrink-0"
                >
                  <History className="w-4 h-4 text-[var(--accent-primary)]" />
                  Lihat Changelog
                </Link>
              </Card>

              <Card className="border-red-500/40">
                <CardHeader>
                  <div className="flex items-center gap-2 text-[var(--status-danger-text)]">
                    <AlertTriangle className="w-5 h-5" aria-hidden="true" />
                    <CardTitle className="text-[var(--status-danger-text)]">Zona Bahaya</CardTitle>
                  </div>
                </CardHeader>
                <p className="text-sm text-[var(--text-secondary)] mb-4">
                  Menghapus seluruh transaksi, akun, anggaran, target, jadwal berulang, dan kategori kustom dari browser ini secara permanen. Buatlah Backup JSON terlebih dahulu bila Anda masih membutuhkan data tersebut.
                </p>
                <label className="flex items-center gap-2.5 text-xs text-[var(--text-secondary)] mb-4 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={reseedDefault}
                    onChange={(e) => setReseedDefault(e.target.checked)}
                  />
                  <span>Siapkan ulang kategori &amp; akun bawaan setelah reset</span>
                </label>
                <Button variant="destructive" onClick={() => setResetOpen(true)}>
                  <Trash2 className="w-4 h-4" />
                  Hapus Semua Data Lokal
                </Button>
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
