'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  CheckCircle2,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { MoneyText } from '@/components/shared/MoneyText';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader, CardTitle } from '@/components/ui/Card';
import { NativeSelect } from '@/components/ui/Input';
import { db } from '@/db/database';
import {
  autoDetectColumnMapping,
  parseCsvText,
  type CsvColumnMapping,
} from '@/domain/csvParser';
import { formatIndonesianDate } from '@/domain/dates';
import {
  buildCsvImportPreview,
  commitCsvImport,
  type ImportPreviewRow,
} from '@/services/importService';

const MAX_CSV_BYTES = 5 * 1024 * 1024;

export default function ImportCsvPage() {
  const router = useRouter();
  const { bootstrapReady, isMasked, showToast } = useAppContext();

  const [fileName, setFileName] = React.useState<string | null>(null);
  const [headers, setHeaders] = React.useState<string[]>([]);
  const [rows, setRows] = React.useState<string[][]>([]);
  const [mapping, setMapping] = React.useState<CsvColumnMapping>({
    dateCol: 0,
    amountCol: 1,
    typeCol: null,
    categoryCol: null,
    accountCol: null,
    noteCol: null,
    paymentMethodCol: null,
  });

  const [defaultAccountId, setDefaultAccountId] = React.useState('');
  const [defaultExpenseCategoryId, setDefaultExpenseCategoryId] = React.useState('');
  const [defaultIncomeCategoryId, setDefaultIncomeCategoryId] = React.useState('');
  const [skipDuplicates, setSkipDuplicates] = React.useState(true);

  const [previewItems, setPreviewItems] = React.useState<ImportPreviewRow[]>([]);
  const [previewStats, setPreviewStats] = React.useState<{
    validCount: number;
    duplicateCount: number;
    invalidCount: number;
  }>({ validCount: 0, duplicateCount: 0, invalidCount: 0 });
  const [fileError, setFileError] = React.useState<string | null>(null);
  const [importing, setImporting] = React.useState(false);

  const accounts = useLiveQuery(() => db.accounts.toArray(), [], []);
  const categories = useLiveQuery(() => db.categories.toArray(), [], []);

  const activeAccounts = React.useMemo(
    () =>
      accounts
        .filter((a) => !a.isArchived)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'id-ID')),
    [accounts]
  );

  const expenseCategories = React.useMemo(
    () =>
      categories
        .filter((c) => !c.isArchived && c.type === 'expense')
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [categories]
  );

  const incomeCategories = React.useMemo(
    () =>
      categories
        .filter((c) => !c.isArchived && c.type === 'income')
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [categories]
  );

  React.useEffect(() => {
    if (!defaultAccountId && activeAccounts.length > 0) {
      setDefaultAccountId(activeAccounts[0]!.id);
    }
  }, [activeAccounts, defaultAccountId]);

  React.useEffect(() => {
    if (!defaultExpenseCategoryId && expenseCategories.length > 0) {
      const other = expenseCategories.find((c) => c.id === 'cat-sys-exp-other');
      setDefaultExpenseCategoryId((other ?? expenseCategories[0])!.id);
    }
  }, [expenseCategories, defaultExpenseCategoryId]);

  React.useEffect(() => {
    if (!defaultIncomeCategoryId && incomeCategories.length > 0) {
      const other = incomeCategories.find((c) => c.id === 'cat-sys-inc-other');
      setDefaultIncomeCategoryId((other ?? incomeCategories[0])!.id);
    }
  }, [incomeCategories, defaultIncomeCategoryId]);

  React.useEffect(() => {
    if (!bootstrapReady || rows.length === 0 || !defaultAccountId) {
      setPreviewItems([]);
      setPreviewStats({ validCount: 0, duplicateCount: 0, invalidCount: 0 });
      return;
    }

    let cancelled = false;
    void buildCsvImportPreview({
      rows,
      mapping,
      defaultAccountId,
      defaultExpenseCategoryId,
      defaultIncomeCategoryId,
    }).then((res) => {
      if (cancelled) return;
      if (!res.ok) {
        setFileError(res.error.message);
        return;
      }
      setPreviewItems(res.data.items);
      setPreviewStats({
        validCount: res.data.validCount,
        duplicateCount: res.data.duplicateCount,
        invalidCount: res.data.invalidCount,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [
    bootstrapReady,
    rows,
    mapping,
    defaultAccountId,
    defaultExpenseCategoryId,
    defaultIncomeCategoryId,
  ]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setFileError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > MAX_CSV_BYTES) {
      setFileError('Ukuran file CSV melebihi batas 5 MB.');
      return;
    }

    const text = await file.text();
    const parsed = parseCsvText(text);
    if (parsed.headers.length < 2 || parsed.rows.length === 0) {
      setFileError('File CSV kosong atau tidak memiliki baris transaksi yang dapat dibaca.');
      return;
    }

    setFileName(file.name);
    setHeaders(parsed.headers);
    setRows(parsed.rows);
    setMapping(autoDetectColumnMapping(parsed.headers));
  };

  const readyToImportCount = skipDuplicates
    ? previewItems.filter((r) => r.valid && !r.isDuplicate).length
    : previewStats.validCount;

  const handleCommitImport = async () => {
    if (readyToImportCount === 0) return;
    setImporting(true);
    const res = await commitCsvImport(previewItems, { skipDuplicates });
    setImporting(false);

    if (!res.ok) {
      showToast(res.error.message, 'error');
      return;
    }

    showToast(
      res.data.skippedDuplicates > 0
        ? `${res.data.importedCount} transaksi berhasil diimpor (${res.data.skippedDuplicates} duplikat dilewati).`
        : `${res.data.importedCount} transaksi berhasil diimpor.`
    );
    router.push('/app/transactions');
  };

  if (!bootstrapReady) {
    return <Card className="max-w-4xl mx-auto h-72 animate-pulse" />;
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/app/transactions"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Transaksi
        </Link>
      </div>

      {/* Step 1: Upload CSV */}
      <Card className="p-5 space-y-4">
        <CardHeader className="mb-1">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <CardTitle>1. Pilih Berkas CSV Transaksi</CardTitle>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Mendukung format Ekspor CSV Finora maupun CSV mutasi/aplikasi keuangan lain (pemisah koma `,` atau titik koma `;`, tanggal `YYYY-MM-DD` atau `DD/MM/YYYY`).
              </p>
            </div>
          </div>
        </CardHeader>

        <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[var(--border-control)] hover:border-[var(--accent-primary)] bg-[var(--bg-canvas)] py-7 px-4 cursor-pointer transition-colors">
          <Upload className="w-6 h-6 text-[var(--accent-primary)]" />
          <span className="text-sm font-semibold text-[var(--text-primary)]">
            {fileName ? `Dipilih: ${fileName} (${rows.length} baris)` : 'Klik untuk memilih file .csv'}
          </span>
          <span className="text-xs text-[var(--text-secondary)]">Maksimal 5 MB • Diproses 100% lokal di browser</span>
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => void handleFileChange(e)}
            className="sr-only"
          />
        </label>

        {fileError ? (
          <div
            role="alert"
            className="rounded-xl bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-[var(--status-danger-text)]"
          >
            {fileError}
          </div>
        ) : null}
      </Card>

      {/* Step 2: Column Mapping */}
      {headers.length > 0 ? (
        <Card className="p-5 space-y-4">
          <CardHeader className="mb-1">
            <div>
              <CardTitle>2. Pemetaan Kolom &amp; Nilai Bawaan</CardTitle>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Kolom terdeteksi otomatis. Sesuaikan jika urutan atau nama kolom CSV Anda berbeda.
              </p>
            </div>
          </CardHeader>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label htmlFor="map-date" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Kolom Tanggal *
              </label>
              <NativeSelect
                id="map-date"
                value={String(mapping.dateCol)}
                onChange={(e) =>
                  setMapping((p) => ({ ...p, dateCol: Number(e.target.value) }))
                }
              >
                {headers.map((h, i) => (
                  <option key={`${h}-${i}`} value={i}>
                    {h || `Kolom ${i + 1}`}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div>
              <label htmlFor="map-amount" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Kolom Nominal *
              </label>
              <NativeSelect
                id="map-amount"
                value={String(mapping.amountCol)}
                onChange={(e) =>
                  setMapping((p) => ({ ...p, amountCol: Number(e.target.value) }))
                }
              >
                {headers.map((h, i) => (
                  <option key={`${h}-${i}`} value={i}>
                    {h || `Kolom ${i + 1}`}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div>
              <label htmlFor="map-type" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Kolom Tipe (Opsional)
              </label>
              <NativeSelect
                id="map-type"
                value={mapping.typeCol === null ? '' : String(mapping.typeCol)}
                onChange={(e) =>
                  setMapping((p) => ({
                    ...p,
                    typeCol: e.target.value === '' ? null : Number(e.target.value),
                  }))
                }
              >
                <option value="">Otomatis (tanda +/-)</option>
                {headers.map((h, i) => (
                  <option key={`${h}-${i}`} value={i}>
                    {h || `Kolom ${i + 1}`}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div>
              <label htmlFor="map-acc" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Kolom Akun (Opsional)
              </label>
              <NativeSelect
                id="map-acc"
                value={mapping.accountCol === null ? '' : String(mapping.accountCol)}
                onChange={(e) =>
                  setMapping((p) => ({
                    ...p,
                    accountCol: e.target.value === '' ? null : Number(e.target.value),
                  }))
                }
              >
                <option value="">Pakai akun bawaan</option>
                {headers.map((h, i) => (
                  <option key={`${h}-${i}`} value={i}>
                    {h || `Kolom ${i + 1}`}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div>
              <label htmlFor="map-cat" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Kolom Kategori (Opsional)
              </label>
              <NativeSelect
                id="map-cat"
                value={mapping.categoryCol === null ? '' : String(mapping.categoryCol)}
                onChange={(e) =>
                  setMapping((p) => ({
                    ...p,
                    categoryCol: e.target.value === '' ? null : Number(e.target.value),
                  }))
                }
              >
                <option value="">Pakai kategori bawaan</option>
                {headers.map((h, i) => (
                  <option key={`${h}-${i}`} value={i}>
                    {h || `Kolom ${i + 1}`}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div>
              <label htmlFor="map-note" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Kolom Catatan (Opsional)
              </label>
              <NativeSelect
                id="map-note"
                value={mapping.noteCol === null ? '' : String(mapping.noteCol)}
                onChange={(e) =>
                  setMapping((p) => ({
                    ...p,
                    noteCol: e.target.value === '' ? null : Number(e.target.value),
                  }))
                }
              >
                <option value="">Tanpa catatan</option>
                {headers.map((h, i) => (
                  <option key={`${h}-${i}`} value={i}>
                    {h || `Kolom ${i + 1}`}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>

          <div className="pt-3 border-t border-[var(--border-subtle)] grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="def-acc" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Akun Bawaan (Fallback)
              </label>
              <NativeSelect
                id="def-acc"
                value={defaultAccountId}
                onChange={(e) => setDefaultAccountId(e.target.value)}
              >
                {activeAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div>
              <label htmlFor="def-exp-cat" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Kategori Pengeluaran Bawaan
              </label>
              <NativeSelect
                id="def-exp-cat"
                value={defaultExpenseCategoryId}
                onChange={(e) => setDefaultExpenseCategoryId(e.target.value)}
              >
                {expenseCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div>
              <label htmlFor="def-inc-cat" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Kategori Pemasukan Bawaan
              </label>
              <NativeSelect
                id="def-inc-cat"
                value={defaultIncomeCategoryId}
                onChange={(e) => setDefaultIncomeCategoryId(e.target.value)}
              >
                {incomeCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>
        </Card>
      ) : null}

      {/* Step 3: Preview & Commit */}
      {previewItems.length > 0 ? (
        <Card className="p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle>3. Pratinjau Impor ({previewItems.length} baris)</CardTitle>
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <Badge tone="success">Valid: {previewStats.validCount}</Badge>
                {previewStats.duplicateCount > 0 ? (
                  <Badge tone="warning">
                    Potensi Duplikat: {previewStats.duplicateCount}
                  </Badge>
                ) : null}
                {previewStats.invalidCount > 0 ? (
                  <Badge tone="danger">Tidak Valid: {previewStats.invalidCount}</Badge>
                ) : null}
              </div>
            </div>

            <Button
              disabled={importing || readyToImportCount === 0}
              onClick={() => void handleCommitImport()}
            >
              <CheckCircle2 className="w-4 h-4" />
              {importing
                ? 'Mengimpor...'
                : `Impor ${readyToImportCount} Transaksi`}
            </Button>
          </div>

          {previewStats.duplicateCount > 0 ? (
            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={skipDuplicates}
                onChange={(e) => setSkipDuplicates(e.target.checked)}
              />
              <span>
                Lewati baris yang terdeteksi duplikat (tanggal, tipe, nominal, dan catatan sama dengan data yang sudah ada)
              </span>
            </label>
          ) : null}

          <div className="overflow-x-auto max-h-96 border border-[var(--border-subtle)] rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-[var(--bg-elevated)] border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                <tr>
                  <th className="py-2 px-3">Baris</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3">Tanggal</th>
                  <th className="py-2 px-3">Akun</th>
                  <th className="py-2 px-3">Kategori</th>
                  <th className="py-2 px-3">Catatan</th>
                  <th className="py-2 px-3 text-right">Nominal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {previewItems.slice(0, 60).map((item) => (
                  <tr key={item.rowNumber} className={!item.valid ? 'bg-red-500/5' : ''}>
                    <td className="py-2 px-3 tabular-nums text-[var(--text-muted)]">
                      #{item.rowNumber}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      {!item.valid ? (
                        <span className="text-[var(--status-danger-text)] font-semibold">
                          {item.error}
                        </span>
                      ) : item.isDuplicate ? (
                        <Badge tone="warning">Duplikat</Badge>
                      ) : (
                        <Badge tone="success">Siap</Badge>
                      )}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap tabular-nums">
                      {item.valid ? formatIndonesianDate(item.date) : item.date}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">{item.accountName}</td>
                    <td className="py-2 px-3 whitespace-nowrap">{item.categoryName}</td>
                    <td className="py-2 px-3 max-w-[180px] truncate text-[var(--text-secondary)]">
                      {item.note || '—'}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap text-right font-semibold">
                      {item.valid ? (
                        <MoneyText
                          amount={item.amount}
                          variant={item.type}
                          showSign
                          masked={isMasked}
                          size="sm"
                        />
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {previewItems.length > 60 ? (
            <p className="text-[11px] text-[var(--text-muted)]">
              Menampilkan 60 baris pertama dari {previewItems.length} baris. Seluruh baris valid tetap akan diimpor.
            </p>
          ) : null}
        </Card>
      ) : null}
    </div>
  );
}
