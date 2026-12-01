'use client';

import * as React from 'react';
import Link from 'next/link';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileJson,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { TypedConfirmDialog } from '@/components/shared/TypedConfirmDialog';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Switch } from '@/components/ui/Switch';
import { db } from '@/db/database';
import {
  decryptBackupText,
  encryptBackupText,
  isEncryptedBackupEnvelope,
} from '@/lib/backupCrypto';
import { triggerBlobDownload } from '@/lib/download';
import {
  applyRestore,
  exportBackupJson,
  inspectBackupContent,
  inspectBackupFile,
  type BackupPreview,
} from '@/services/backupService';

export default function BackupRestorePage() {
  const { bootstrapReady, settings, showToast } = useAppContext();

  const [exporting, setExporting] = React.useState(false);
  const [encryptExport, setEncryptExport] = React.useState(false);
  const [exportPassword, setExportPassword] = React.useState('');
  const [exportPasswordConfirm, setExportPasswordConfirm] = React.useState('');
  const [inspecting, setInspecting] = React.useState(false);
  const [inspectError, setInspectError] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState<BackupPreview | null>(null);
  const [pendingEncrypted, setPendingEncrypted] = React.useState<{
    fileName: string;
    rawText: string;
  } | null>(null);
  const [unlockPassword, setUnlockPassword] = React.useState('');
  const [unlocking, setUnlocking] = React.useState(false);

  const [restoreMode, setRestoreMode] = React.useState<'merge' | 'replace'>('merge');
  const [conflictStrategy, setConflictStrategy] = React.useState<
    'skip_existing' | 'overwrite_existing'
  >('skip_existing');
  const [replaceDialogOpen, setReplaceDialogOpen] = React.useState(false);
  const [restoring, setRestoring] = React.useState(false);

  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const localCounts = useLiveQuery(async () => {
    const [acc, trf, tx, cat, bdg, goal, rec] = await Promise.all([
      db.accounts.count(),
      db.accountTransfers.count(),
      db.transactions.count(),
      db.categories.count(),
      db.budgets.count(),
      db.financialGoals.count(),
      db.recurringTransactions.count(),
    ]);
    return { acc, trf, tx, cat, bdg, goal, rec };
  }, []);

  const handleExport = async () => {
    if (encryptExport) {
      if (exportPassword.trim().length < 6) {
        showToast('Kata sandi enkripsi minimal 6 karakter.', 'error');
        return;
      }
      if (exportPassword !== exportPasswordConfirm) {
        showToast('Konfirmasi kata sandi tidak cocok.', 'error');
        return;
      }
    }

    setExporting(true);
    const res = await exportBackupJson();

    if (!res.ok) {
      setExporting(false);
      showToast(res.error.message, 'error');
      return;
    }

    if (encryptExport) {
      try {
        const encryptedText = await encryptBackupText(res.data.jsonText, exportPassword);
        const encryptedBlob = new Blob([encryptedText], {
          type: 'application/json;charset=utf-8',
        });
        const encryptedFilename = res.data.filename.replace(/\.json$/i, '.enc.json');
        triggerBlobDownload(encryptedBlob, encryptedFilename);
        setExportPassword('');
        setExportPasswordConfirm('');
        showToast('Cadangan terenkripsi AES-256-GCM berhasil diunduh.');
      } catch (error) {
        showToast(
          error instanceof Error ? error.message : 'Gagal mengenkripsi file cadangan.',
          'error'
        );
      } finally {
        setExporting(false);
      }
      return;
    }

    setExporting(false);
    triggerBlobDownload(res.data.blob, res.data.filename);
    showToast('Cadangan JSON berhasil diunduh.');
  };

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setInspecting(true);
    setInspectError(null);
    setPreview(null);
    setPendingEncrypted(null);
    setUnlockPassword('');

    try {
      const rawText = await file.text();
      if (isEncryptedBackupEnvelope(rawText)) {
        setPendingEncrypted({ fileName: file.name, rawText });
        setInspecting(false);
        return;
      }
    } catch {
      // Fallback to inspectBackupFile error handling below
    }

    const res = await inspectBackupFile(file);
    setInspecting(false);

    if (!res.ok) {
      setInspectError(res.error.message);
      return;
    }

    setPreview(res.data);
  };

  const handleUnlockEncrypted = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingEncrypted) return;
    setUnlocking(true);
    setInspectError(null);

    try {
      const plainJson = await decryptBackupText(pendingEncrypted.rawText, unlockPassword);
      const safeName = pendingEncrypted.fileName.toLowerCase().endsWith('.json')
        ? pendingEncrypted.fileName
        : `${pendingEncrypted.fileName}.json`;
      const byteSize = new TextEncoder().encode(plainJson).length;
      const res = await inspectBackupContent(plainJson, { name: safeName, size: byteSize });
      if (!res.ok) {
        setInspectError(res.error.message);
      } else {
        setPreview(res.data);
        setPendingEncrypted(null);
        setUnlockPassword('');
        showToast('Cadangan terenkripsi berhasil dibuka dan diverifikasi.');
      }
    } catch (error) {
      setInspectError(
        error instanceof Error ? error.message : 'Kata sandi salah atau file rusak.'
      );
    } finally {
      setUnlocking(false);
    }
  };

  const executeMerge = async () => {
    if (!preview) return;
    setRestoring(true);
    const res = await applyRestore(preview.envelope, {
      mode: 'merge',
      conflictStrategy,
      overwriteSettings: false,
    });
    setRestoring(false);

    if (!res.ok) {
      showToast(res.error.message, 'error');
      return;
    }
    setPreview(null);
    showToast(
      `Pemulihan Merge selesai (${res.data.insertedOrUpdatedCounts.transactions} transaksi diproses, ${res.data.skippedCount} dilewati).`
    );
  };

  const executeReplace = async () => {
    if (!preview) return;
    setRestoring(true);
    const res = await applyRestore(preview.envelope, {
      mode: 'replace',
      confirmationText: 'TIMPA',
    });
    setRestoring(false);
    setReplaceDialogOpen(false);

    if (!res.ok) {
      showToast(res.error.message, 'error');
      return;
    }
    setPreview(null);
    showToast('Seluruh data berhasil dipulihkan dari Backup JSON.');
  };

  if (!bootstrapReady) {
    return <Card className="max-w-3xl mx-auto h-64 animate-pulse" />;
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Export Backup Card */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Ekspor Cadangan Data (Backup JSON)</CardTitle>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              Mengemas seluruh 9 tabel FinoraDB (termasuk Akun & Transfer) lengkap dengan verifikasi integritas SHA-256.
            </p>
          </div>
          <Badge tone="accent">Format v2</Badge>
        </CardHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 text-center">
            <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3">
              <p className="text-xs text-[var(--text-secondary)]">Akun</p>
              <p className="text-base font-bold tabular-nums mt-0.5">{localCounts?.acc ?? 0}</p>
            </div>
            <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3">
              <p className="text-xs text-[var(--text-secondary)]">Transaksi</p>
              <p className="text-base font-bold tabular-nums mt-0.5">{localCounts?.tx ?? 0}</p>
            </div>
            <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3">
              <p className="text-xs text-[var(--text-secondary)]">Transfer</p>
              <p className="text-base font-bold tabular-nums mt-0.5">{localCounts?.trf ?? 0}</p>
            </div>
            <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3">
              <p className="text-xs text-[var(--text-secondary)]">Kategori</p>
              <p className="text-base font-bold tabular-nums mt-0.5">{localCounts?.cat ?? 0}</p>
            </div>
            <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3">
              <p className="text-xs text-[var(--text-secondary)]">Anggaran</p>
              <p className="text-base font-bold tabular-nums mt-0.5">{localCounts?.bdg ?? 0}</p>
            </div>
            <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3">
              <p className="text-xs text-[var(--text-secondary)]">Target / Rutin</p>
              <p className="text-base font-bold tabular-nums mt-0.5">
                {localCounts?.goal ?? 0} / {localCounts?.rec ?? 0}
              </p>
            </div>
          </div>

          {/* Optional AES-256-GCM Encryption */}
          <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Lock className="w-4 h-4 text-[var(--accent-primary)] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    Enkripsi dengan Kata Sandi (AES-256-GCM)
                  </p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Kunci berkas `.enc.json` secara lokal sebelum diunduh agar isi transaksi tidak dapat dibaca tanpa kata sandi.
                  </p>
                </div>
              </div>
              <Switch
                aria-label="Enkripsi cadangan dengan kata sandi"
                checked={encryptExport}
                onCheckedChange={(checked) => {
                  setEncryptExport(checked);
                  if (!checked) {
                    setExportPassword('');
                    setExportPasswordConfirm('');
                  }
                }}
              />
            </div>

            {encryptExport ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[var(--border-subtle)]">
                <div>
                  <label
                    htmlFor="backup-enc-pass"
                    className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                  >
                    Kata Sandi Cadangan (min 6 karakter)
                  </label>
                  <Input
                    id="backup-enc-pass"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Masukkan kata sandi kuat"
                    value={exportPassword}
                    onChange={(e) => setExportPassword(e.target.value)}
                  />
                </div>
                <div>
                  <label
                    htmlFor="backup-enc-confirm"
                    className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                  >
                    Konfirmasi Kata Sandi
                  </label>
                  <Input
                    id="backup-enc-confirm"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Ulangi kata sandi"
                    value={exportPasswordConfirm}
                    onChange={(e) => setExportPasswordConfirm(e.target.value)}
                  />
                </div>
              </div>
            ) : null}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-[var(--text-secondary)]">
              Backup terakhir:{' '}
              <strong className="text-[var(--text-primary)]">
                {settings?.lastBackupAt
                  ? new Date(settings.lastBackupAt).toLocaleString('id-ID')
                  : 'Belum pernah'}
              </strong>
            </p>
            <Button disabled={exporting} onClick={() => void handleExport()}>
              {encryptExport ? <Lock className="w-4 h-4" /> : <Download className="w-4 h-4" />}
              {exporting
                ? 'Menyiapkan...'
                : encryptExport
                ? 'Unduh Backup Terenkripsi'
                : 'Unduh Backup JSON'}
            </Button>
          </div>
        </div>
      </Card>

      {/* Import / Restore Card */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Pulihkan Data (Restore JSON)</CardTitle>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              Unggah berkas .json (maks 25 MB) untuk melihat pratinjau sebelum memulihkan.
            </p>
          </div>
        </CardHeader>

        <div className="space-y-5">
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void handleFileSelected(e.dataTransfer.files[0]);
            }}
            className="rounded-2xl border-2 border-dashed border-[var(--border-control)] bg-[var(--bg-canvas)] p-6 text-center space-y-3"
          >
            <FileJson className="w-10 h-10 text-[var(--accent-primary)] mx-auto" aria-hidden="true" />
            <div>
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Pilih atau seret berkas backup Finora (.json) ke sini
              </p>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                Keutuhan data diverifikasi dengan SHA-256 dan validasi skema ketat sebelum diterapkan.
              </p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                void handleFileSelected(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <Button
              variant="secondary"
              disabled={inspecting}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="w-4 h-4" />
              {inspecting ? 'Memvalidasi Berkas...' : 'Pilih Berkas JSON'}
            </Button>
          </div>

          {pendingEncrypted ? (
            <form
              onSubmit={(e) => void handleUnlockEncrypted(e)}
              className="rounded-2xl bg-[var(--bg-canvas)] border border-emerald-500/40 p-5 space-y-3"
            >
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                  <KeyRound className="w-4 h-4" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    File Cadangan Terenkripsi Terdeteksi
                  </p>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Masukkan kata sandi untuk mendekripsi <strong className="text-[var(--text-primary)]">{pendingEncrypted.fileName}</strong> secara lokal sebelum pratinjau.
                  </p>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <Input
                  type="password"
                  autoComplete="current-password"
                  placeholder="Kata sandi cadangan..."
                  value={unlockPassword}
                  onChange={(e) => setUnlockPassword(e.target.value)}
                  className="flex-1"
                />
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setPendingEncrypted(null);
                      setUnlockPassword('');
                      setInspectError(null);
                    }}
                  >
                    Batal
                  </Button>
                  <Button type="submit" disabled={unlocking || !unlockPassword}>
                    <KeyRound className="w-4 h-4" />
                    {unlocking ? 'Membuka...' : 'Buka & Periksa'}
                  </Button>
                </div>
              </div>
            </form>
          ) : null}

          {inspectError ? (
            <div
              role="alert"
              className="rounded-xl bg-red-500/10 border border-red-500/30 p-4 flex items-start gap-3 text-sm text-[var(--status-danger-text)]"
            >
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-semibold">Berkas Backup Ditolak</p>
                <p className="text-xs mt-1">{inspectError}</p>
              </div>
            </div>
          ) : null}

          {preview ? (
            <div className="rounded-2xl bg-[var(--bg-canvas)] border border-emerald-500/40 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[var(--status-success)] font-semibold text-sm">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>Pratinjau Backup Valid & Checksum SHA-256 Terverifikasi</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {preview.migratedFromV1 ? (
                    <Badge tone="warning">Migrasi Otomatis v1 → v2</Badge>
                  ) : null}
                  <Badge tone="accent">Skema v{preview.dbSchemaVersion}</Badge>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                <div className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                  <span className="text-[var(--text-secondary)]">Akun / Transfer</span>
                  <p className="text-sm font-bold tabular-nums mt-0.5">
                    {preview.counts.accounts} / {preview.counts.accountTransfers}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                  <span className="text-[var(--text-secondary)]">Transaksi</span>
                  <p className="text-sm font-bold tabular-nums mt-0.5">
                    {preview.counts.transactions}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                  <span className="text-[var(--text-secondary)]">Kategori</span>
                  <p className="text-sm font-bold tabular-nums mt-0.5">
                    {preview.counts.categories}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                  <span className="text-[var(--text-secondary)]">Anggaran</span>
                  <p className="text-sm font-bold tabular-nums mt-0.5">
                    {preview.counts.budgets}
                  </p>
                </div>
                <div className="col-span-2 sm:col-span-1 p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                  <span className="text-[var(--text-secondary)]">Target / Berulang</span>
                  <p className="text-sm font-bold tabular-nums mt-0.5">
                    {preview.counts.financialGoals} / {preview.counts.recurringTransactions}
                  </p>
                </div>
              </div>

              <div className="text-xs text-[var(--text-secondary)] space-y-1">
                <p>
                  Diekspor pada:{' '}
                  <strong className="text-[var(--text-primary)]">
                    {new Date(preview.exportedAt).toLocaleString('id-ID')}
                  </strong>
                </p>
                {preview.transactionDateRange.minDate ? (
                  <p>
                    Rentang transaksi:{' '}
                    <strong className="text-[var(--text-primary)]">
                      {preview.transactionDateRange.minDate} s.d.{' '}
                      {preview.transactionDateRange.maxDate}
                    </strong>
                  </p>
                ) : null}
                <p>
                  Deteksi konflik (untuk Merge): {preview.conflicts.duplicateIdsCount} ID sama,{' '}
                  {preview.conflicts.budgetBusinessKeyConflicts} bentrok anggaran kategori+bulan.
                </p>
              </div>

              {/* Mode Selector */}
              <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  Pilih Metode Pemulihan:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] cursor-pointer">
                    <input
                      type="radio"
                      name="restore-mode"
                      checked={restoreMode === 'merge'}
                      onChange={() => setRestoreMode('merge')}
                      className="mt-1"
                    />
                    <div className="text-xs">
                      <p className="font-semibold text-[var(--text-primary)]">
                        Merge (Gabungkan Data)
                      </p>
                      <p className="text-[var(--text-secondary)] mt-0.5">
                        Mempertahankan data lokal dan menambahkan data baru dari backup.
                      </p>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] cursor-pointer">
                    <input
                      type="radio"
                      name="restore-mode"
                      checked={restoreMode === 'replace'}
                      onChange={() => setRestoreMode('replace')}
                      className="mt-1"
                    />
                    <div className="text-xs">
                      <p className="font-semibold text-[var(--status-danger-text)]">
                        Replace All (Timpa Semua)
                      </p>
                      <p className="text-[var(--text-secondary)] mt-0.5">
                        Menghapus seluruh data saat ini dan menggantinya dengan isi backup.
                      </p>
                    </div>
                  </label>
                </div>

                {restoreMode === 'merge' ? (
                  <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-secondary)]">
                    <span>Jika terjadi konflik ID/Anggaran:</span>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="merge-conflict"
                        checked={conflictStrategy === 'skip_existing'}
                        onChange={() => setConflictStrategy('skip_existing')}
                      />
                      Lewati (pertahankan data lokal)
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="merge-conflict"
                        checked={conflictStrategy === 'overwrite_existing'}
                        onChange={() => setConflictStrategy('overwrite_existing')}
                      />
                      Perbarui dengan data backup
                    </label>
                  </div>
                ) : null}

                <div className="flex justify-end gap-2 pt-2">
                  <Button variant="outline" onClick={() => setPreview(null)}>
                    Batalkan
                  </Button>
                  {restoreMode === 'merge' ? (
                    <Button disabled={restoring} onClick={() => void executeMerge()}>
                      {restoring ? 'Memulihkan...' : 'Terapkan Restore (Merge)'}
                    </Button>
                  ) : (
                    <Button
                      variant="destructive"
                      disabled={restoring}
                      onClick={() => setReplaceDialogOpen(true)}
                    >
                      Terapkan Restore (Replace All)
                    </Button>
                  )}
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </Card>

      {/* Privacy Notice & P2P Sync Shortcut */}
      <Card className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-[var(--accent-primary)] shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-xs text-[var(--text-secondary)]">
            <strong className="text-[var(--text-primary)]">Catatan Keamanan Berkas:</strong>{' '}
            Checksum SHA-256 memverifikasi keutuhan berkas dari kerusakan. Aktifkan enkripsi kata sandi <strong className="text-[var(--text-primary)]">AES-256-GCM</strong> jika ingin menyimpannya di cloud drive pribadi, atau gunakan{' '}
            <strong className="text-[var(--text-primary)]">Sync P2P</strong> untuk transfer langsung HP ↔ Laptop tanpa file.
          </p>
        </div>
        <Link
          href="/app/sync"
          className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface)] shrink-0 self-start sm:self-auto"
        >
          <RefreshCw className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
          Buka Sync P2P
        </Link>
      </Card>

      <TypedConfirmDialog
        open={replaceDialogOpen}
        onOpenChange={setReplaceDialogOpen}
        title="Timpa Seluruh Data Saat Ini?"
        description="Seluruh transaksi, anggaran, target, dan kategori lokal yang ada saat ini akan dihapus dan diganti penuh oleh isi file backup."
        requiredKeyword="TIMPA"
        confirmLabel="Timpa Sekarang"
        loading={restoring}
        onConfirm={executeReplace}
      />
    </div>
  );
}
