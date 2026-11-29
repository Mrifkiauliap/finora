'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Calculator,
  ChevronRight,
  DatabaseBackup,
  HardDrive,
  History,
  Monitor,
  Moon,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Tags,
  Trash2,
  Wallet,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { TypedConfirmDialog } from '@/components/shared/TypedConfirmDialog';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input, NativeSelect } from '@/components/ui/Input';
import { Switch } from '@/components/ui/Switch';
import { CURRENT_DB_SCHEMA_VERSION } from '@/db/database';
import type { ThemePreference } from '@/db/types';
import { APP_VERSION } from '@/domain/changelog';
import { cn } from '@/lib/cn';
import {
  getStorageHealth,
  requestPersistentStorage,
  type StorageHealthInfo,
} from '@/services/bootstrapService';
import { loadDemoData } from '@/services/demoDataService';
import { factoryResetDatabase, updateSettings } from '@/services/settingsService';

export default function SettingsPage() {
  const { settings, bootstrapReady, setThemePreference, showToast } = useAppContext();

  const [storageInfo, setStorageInfo] = React.useState<StorageHealthInfo | null>(null);
  const [demoOpen, setDemoOpen] = React.useState(false);
  const [loadingDemo, setLoadingDemo] = React.useState(false);
  const [resetOpen, setResetOpen] = React.useState(false);
  const [reseedDefault, setReseedDefault] = React.useState(true);
  const [resetting, setResetting] = React.useState(false);
  const [thresholdDraft, setThresholdDraft] = React.useState<number>(80);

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

  if (!bootstrapReady || !settings) {
    return (
      <div className="max-w-3xl mx-auto space-y-4 animate-pulse">
        <Card className="h-24" />
        <Card className="h-56" />
        <Card className="h-48" />
      </div>
    );
  }

  const formatMb = (bytes: number | null) =>
    bytes === null ? 'Tidak tersedia' : `${(bytes / (1024 * 1024)).toFixed(2)} MB`;

  const keypadEnabled = settings.useCalculatorKeypad ?? true;

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Overview Header */}
      <Card className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-[var(--accent-primary)] flex items-center justify-center shrink-0">
            <SlidersHorizontal className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Preferensi & Konfigurasi Lokal
            </h2>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Semua pengaturan tersimpan langsung di perangkat Anda tanpa akun cloud.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <Badge tone={keypadEnabled ? 'accent' : 'neutral'}>
            Keypad: {keypadEnabled ? 'Aktif' : 'Standar'}
          </Badge>
          <Badge tone={storageInfo?.persisted ? 'success' : 'neutral'}>
            {storageInfo?.persisted ? 'Persisten' : 'Standar Browser'}
          </Badge>
        </div>
      </Card>

      {/* Group 1: Appearance & Input */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Tampilan & Input Nominal</CardTitle>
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
              onCheckedChange={(checked) => void updateSettings({ showBalancesMasked: checked })}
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

      {/* Group 2: Financial Preferences & Shortcuts */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Preferensi Keuangan & Pengelolaan</CardTitle>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Pengaturan periode mingguan, batas anggaran, dan master data akun/kategori.
            </p>
          </div>
          <Badge tone="neutral">IDR (Rp)</Badge>
        </CardHeader>

        <div className="divide-y divide-[var(--border-subtle)]">
          <div className="pb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <label htmlFor="set-week" className="text-sm font-medium text-[var(--text-primary)]">
                Hari Awal Minggu
              </label>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Digunakan untuk pengelompokan periode mingguan.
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
              <label htmlFor="set-thresh" className="text-sm font-medium text-[var(--text-primary)]">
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
                    Akun & Dompet
                  </p>
                  <p className="text-xs text-[var(--text-secondary)] truncate">
                    Bank, e-wallet & transfer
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
                    Ikon, warna & arsip kategori
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
            </Link>
          </div>
        </div>
      </Card>

      {/* Group 3: Storage & Data */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <HardDrive className="w-5 h-5 text-[var(--accent-primary)]" aria-hidden="true" />
            <CardTitle>Penyimpanan Lokal & Data</CardTitle>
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
              Backup & Restore JSON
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

      {/* Group 4: Version / Changelog & Danger Zone */}
      <div className="grid grid-cols-1 gap-6">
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
            <span>Siapkan ulang kategori & akun bawaan setelah reset</span>
          </label>
          <Button variant="destructive" onClick={() => setResetOpen(true)}>
            <Trash2 className="w-4 h-4" />
            Hapus Semua Data Lokal
          </Button>
        </Card>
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
