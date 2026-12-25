'use client';

import * as React from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  ImagePlus,
  Loader2,
  RotateCw,
  ScanLine,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { AccountRecord, CategoryRecord } from '@/db/types';
import { PAYMENT_METHOD_LABELS } from '@/domain/constants';
import { formatIndonesianDate } from '@/domain/dates';
import { formatIdr } from '@/domain/money';
import { parseReceiptText, type ParsedReceiptResult } from '@/domain/receiptParser';
import { recognizeReceiptImage, type ReceiptOcrProgress } from '@/lib/receiptOcr';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';

interface ReceiptScannerPanelProps {
  accounts: readonly AccountRecord[];
  categories: readonly CategoryRecord[];
  currentAmount: number | null;
  defaultExpanded?: boolean;
  onParsed: (result: ParsedReceiptResult, meta: { confidence: number; engineLabel: string }) => void;
  onSelectAmount: (amount: number) => void;
  onSelectNote: (note: string) => void;
}

export function ReceiptScannerPanel({
  accounts,
  categories,
  currentAmount,
  defaultExpanded = false,
  onParsed,
  onSelectAmount,
  onSelectNote,
}: ReceiptScannerPanelProps) {
  const [expanded, setExpanded] = React.useState(defaultExpanded);
  const [dragging, setDragging] = React.useState(false);
  const [scanning, setScanning] = React.useState(false);
  const [progress, setProgress] = React.useState<ReceiptOcrProgress | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [sourceFile, setSourceFile] = React.useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [rotationDeg, setRotationDeg] = React.useState<0 | 90 | 180 | 270>(0);
  const [lastResult, setLastResult] = React.useState<{
    parsed: ParsedReceiptResult;
    confidence: number;
    durationMs: number;
    engineLabel: string;
  } | null>(null);
  const [showRawText, setShowRawText] = React.useState(false);

  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const cameraInputRef = React.useRef<HTMLInputElement>(null);
  const previewUrlRef = React.useRef<string | null>(null);

  const accountsRef = React.useRef(accounts);
  const categoriesRef = React.useRef(categories);
  const onParsedRef = React.useRef(onParsed);
  accountsRef.current = accounts;
  categoriesRef.current = categories;
  onParsedRef.current = onParsed;

  const setManagedPreview = React.useCallback((file: Blob | null) => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    if (file) {
      const nextUrl = URL.createObjectURL(file);
      previewUrlRef.current = nextUrl;
      setPreviewUrl(nextUrl);
    } else {
      setPreviewUrl(null);
    }
  }, []);

  React.useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, []);

  const runScan = React.useCallback(
    async (file: Blob, nextRotation: 0 | 90 | 180 | 270) => {
      setExpanded(true);
      setError(null);
      setScanning(true);
      setSourceFile(file);
      setRotationDeg(nextRotation);
      setManagedPreview(file);
      setProgress({ stage: 'Menyiapkan gambar struk...', pct: 5 });

      try {
        const ocrOut = await recognizeReceiptImage(file, {
          rotationDeg: nextRotation,
          onProgress: (p) => setProgress(p),
        });

        if (!ocrOut.rawText.trim()) {
          setError(
            'Teks tidak terdeteksi. Coba foto lebih terang/dekat, atau putar gambar jika miring.'
          );
          setLastResult(null);
          return;
        }

        const parsed = parseReceiptText(ocrOut.rawText, {
          accounts: accountsRef.current,
          categories: categoriesRef.current,
        });

        setLastResult({
          parsed,
          confidence: ocrOut.confidence,
          durationMs: ocrOut.durationMs,
          engineLabel: ocrOut.engineLabel,
        });

        onParsedRef.current(parsed, {
          confidence: ocrOut.confidence,
          engineLabel: ocrOut.engineLabel,
        });
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Gagal memindai struk. Pastikan berkas gambar valid.';
        setError(message);
      } finally {
        setScanning(false);
        setProgress(null);
      }
    },
    [setManagedPreview]
  );

  // Allow Ctrl+V screenshot paste anywhere on the Create Transaction page
  React.useEffect(() => {
    const handleWindowPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            void runScan(blob, 0);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', handleWindowPaste);
    return () => window.removeEventListener('paste', handleWindowPaste);
  }, [runScan]);

  const handleClipboardButton = async () => {
    setError(null);
    if (!navigator.clipboard || typeof navigator.clipboard.read !== 'function') {
      setError('Browser belum mendukung baca gambar otomatis. Tekan Ctrl+V langsung di halaman ini.');
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'));
        if (imgType) {
          const blob = await item.getType(imgType);
          void runScan(blob, 0);
          return;
        }
      }
      setError('Tidak ada gambar di clipboard. Salin screenshot terlebih dahulu.');
    } catch {
      setError('Akses clipboard ditolak. Coba tekan Ctrl+V langsung di halaman ini.');
    }
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      void runScan(file, 0);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void runScan(file, 0);
    }
  };

  const handleRotateAndRescan = () => {
    if (!sourceFile || scanning) return;
    const nextRot = ((rotationDeg + 90) % 360) as 0 | 90 | 180 | 270;
    void runScan(sourceFile, nextRot);
  };

  const handleClear = () => {
    setSourceFile(null);
    setRotationDeg(0);
    setLastResult(null);
    setError(null);
    setShowRawText(false);
    setManagedPreview(null);
  };

  const matchedAccountName = React.useMemo(() => {
    const id = lastResult?.parsed.suggestedAccountId;
    return id ? accounts.find((a) => a.id === id)?.name ?? null : null;
  }, [lastResult, accounts]);

  const matchedCategoryName = React.useMemo(() => {
    const id = lastResult?.parsed.suggestedCategoryId;
    return id ? categories.find((c) => c.id === id)?.name ?? null : null;
  }, [lastResult, categories]);

  const itemsNoteSuggestion = React.useMemo(() => {
    const p = lastResult?.parsed;
    if (!p || p.detectedItems.length === 0) return null;
    const itemsStr = p.detectedItems.slice(0, 3).join(', ');
    if (p.merchant) {
      return `${p.merchant} (${itemsStr})`.slice(0, 500);
    }
    return itemsStr.slice(0, 500);
  }, [lastResult]);

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!dragging) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={cn(
        'rounded-xl border transition-[border-color,background-color] duration-150 overflow-hidden',
        dragging
          ? 'border-dashed border-[var(--accent-primary)] bg-[var(--brand-subtle)]'
          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]'
      )}
    >
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
        className="w-full min-h-[52px] flex items-center justify-between gap-3 px-3.5 py-2.5 text-left cursor-pointer hover:bg-[var(--bg-elevated)]/60 active:bg-[var(--bg-elevated)] transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[var(--brand-subtle)] border border-[var(--brand-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
            <ScanLine className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
              Scan Struk / Screenshot (Otomatis Isi)
            </div>
            <div className="text-[11px] text-[var(--text-secondary)] truncate">
              Upload, foto, atau tekan Ctrl+V. 100% lokal di perangkat.
            </div>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-[var(--text-secondary)] shrink-0" aria-hidden="true" />
        ) : (
          <ChevronDown className="w-4 h-4 text-[var(--text-secondary)] shrink-0" aria-hidden="true" />
        )}
      </button>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFilePick}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleFilePick}
      />

      {expanded ? (
        <div className="px-3.5 pb-3.5 pt-3 border-t border-[var(--border-subtle)] space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={scanning}
              onClick={() => fileInputRef.current?.click()}
            >
              <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
              Pilih Gambar / SS
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={scanning}
              onClick={() => cameraInputRef.current?.click()}
            >
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              Foto Struk
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={scanning}
              onClick={() => void handleClipboardButton()}
            >
              <ClipboardPaste className="w-3.5 h-3.5" aria-hidden="true" />
              Tempel (Ctrl+V)
            </Button>
          </div>

          <div className="flex items-start gap-1.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
            <ShieldCheck
              className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>
              Diproses 100% lokal dengan PaddleOCR (PP-OCRv6). Gambar tidak pernah diunggah ke
              server atau disimpan ke database.
            </span>
          </div>

          {scanning && progress ? (
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                  <Loader2
                    className="w-3.5 h-3.5 animate-spin text-[var(--accent-primary)]"
                    aria-hidden="true"
                  />
                  {progress.stage}
                </span>
                <span className="tabular-nums text-[var(--text-secondary)]">{progress.pct}%</span>
              </div>
              <div
                role="progressbar"
                aria-label="Progres pemindaian OCR"
                aria-valuenow={Math.min(100, Math.max(5, progress.pct))}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-1.5 w-full rounded-full bg-[var(--bg-canvas)] overflow-hidden"
              >
                <div
                  className="h-full bg-[var(--accent-primary)] transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(5, progress.pct))}%` }}
                />
              </div>
            </div>
          ) : null}

          {error ? (
            <div
              role="alert"
              className="rounded-lg bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-[var(--status-danger-text)]"
            >
              {error}
            </div>
          ) : null}

          {previewUrl && !scanning ? (
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-3">
              <div className="flex items-start gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt="Pratinjau struk"
                  width={64}
                  height={80}
                  className="w-16 h-20 object-cover rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] shrink-0"
                  style={{ transform: `rotate(${rotationDeg}deg)` }}
                />
                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      {lastResult
                        ? `Terbaca • ${Math.round(lastResult.confidence * 100)}% yakin`
                        : 'Pratinjau Gambar'}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleRotateAndRescan}
                        className="inline-flex items-center gap-1 min-h-8 sm:min-h-7 px-2.5 py-1 rounded-md text-[11px] font-medium border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] active:scale-95 transition-colors cursor-pointer"
                        title="Putar 90° & pindai ulang"
                      >
                        <RotateCw className="w-3 h-3" aria-hidden="true" />
                        Putar
                      </button>
                      <button
                        type="button"
                        onClick={handleClear}
                        className="inline-flex items-center gap-1 min-h-8 sm:min-h-7 px-2.5 py-1 rounded-md text-[11px] font-medium border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--status-danger-text)] hover:bg-red-500/10 active:scale-95 transition-colors cursor-pointer"
                        title="Hapus pratinjau"
                      >
                        <X className="w-3 h-3" aria-hidden="true" />
                        Hapus
                      </button>
                    </div>
                  </div>

                  {lastResult ? (
                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      <span className="px-2 py-0.5 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-secondary)] tabular-nums">
                        {lastResult.engineLabel} • {(lastResult.durationMs / 1000).toFixed(1)} dtk
                      </span>
                      {lastResult.parsed.date ? (
                        <span className="px-2 py-0.5 rounded-full bg-[var(--brand-subtle)] border border-[var(--brand-soft)] text-[var(--accent-primary)] font-medium">
                          {formatIndonesianDate(lastResult.parsed.date)}
                        </span>
                      ) : null}
                      {matchedAccountName ? (
                        <span className="px-2 py-0.5 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]">
                          {matchedAccountName}
                        </span>
                      ) : lastResult.parsed.suggestedPaymentMethod ? (
                        <span className="px-2 py-0.5 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]">
                          {PAYMENT_METHOD_LABELS[lastResult.parsed.suggestedPaymentMethod]}
                        </span>
                      ) : null}
                      {matchedCategoryName ? (
                        <span className="px-2 py-0.5 rounded-full bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]">
                          {matchedCategoryName}
                        </span>
                      ) : null}
                      {lastResult.parsed.adminFee ? (
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/12 border border-amber-500/25 text-[var(--status-warning-text)] font-medium tabular-nums">
                          Admin {formatIdr(lastResult.parsed.adminFee)}
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </div>

              {lastResult && lastResult.parsed.amountCandidates.length > 0 ? (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-[var(--text-secondary)]">
                    Kandidat nominal terdeteksi (klik untuk ganti cepat):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {lastResult.parsed.amountCandidates.map((cand) => {
                      const active = currentAmount === cand.amount;
                      return (
                        <button
                          key={`${cand.amount}-${cand.label}`}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onSelectAmount(cand.amount)}
                          className={cn(
                            'min-h-9 sm:min-h-7 px-2.5 py-1 rounded-full text-[11px] tabular-nums border transition-colors active:scale-95 cursor-pointer',
                            active
                              ? 'bg-[var(--accent-primary)] text-[var(--accent-foreground)] border-[var(--accent-primary)] font-semibold'
                              : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--accent-primary)]'
                          )}
                        >
                          {formatIdr(cand.amount)}{' '}
                          <span className={active ? 'opacity-85' : 'text-[var(--text-secondary)]'}>
                            ({cand.label})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {itemsNoteSuggestion ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-[var(--text-secondary)]">Catatan cepat:</span>
                  {lastResult?.parsed.suggestedNote ? (
                    <button
                      type="button"
                      onClick={() => onSelectNote(lastResult.parsed.suggestedNote)}
                      className="min-h-8 sm:min-h-7 px-2.5 py-0.5 rounded-full text-[11px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:border-[var(--accent-primary)] active:scale-95 transition-colors cursor-pointer truncate max-w-[200px]"
                    >
                      Ringkas
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => onSelectNote(itemsNoteSuggestion)}
                    className="min-h-8 sm:min-h-7 px-2.5 py-0.5 rounded-full text-[11px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:border-[var(--accent-primary)] active:scale-95 transition-colors cursor-pointer truncate max-w-full"
                  >
                    + Rincian item ({lastResult?.parsed.detectedItems.length})
                  </button>
                </div>
              ) : null}

              {lastResult ? (
                <div>
                  <button
                    type="button"
                    aria-expanded={showRawText}
                    onClick={() => setShowRawText((v) => !v)}
                    className="min-h-8 inline-flex items-center text-[11px] font-semibold text-[var(--accent-primary)] hover:underline cursor-pointer"
                  >
                    {showRawText ? 'Sembunyikan teks hasil OCR' : 'Lihat teks hasil OCR'}
                  </button>
                  {showRawText ? (
                    <pre className="mt-1.5 max-h-36 overflow-auto rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-2.5 text-[11px] text-[var(--text-secondary)] whitespace-pre-wrap font-mono">
                      {lastResult.parsed.rawText}
                    </pre>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
