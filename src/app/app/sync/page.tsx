'use client';

import * as React from 'react';
import {
  CheckCircle2,
  ClipboardPaste,
  Copy,
  Download,
  QrCode,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  Wifi,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { TypedConfirmDialog } from '@/components/shared/TypedConfirmDialog';
import { QrCodeView } from '@/components/sync/QrCodeView';
import { QrScannerModal } from '@/components/sync/QrScannerModal';
import { LiveSyncPanel } from '@/components/sync/LiveSyncPanel';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader, CardTitle } from '@/components/ui/Card';
import { Textarea } from '@/components/ui/Input';
import { cn } from '@/lib/cn';
import {
  applyRestore,
  exportBackupJson,
  inspectBackupContent,
  type BackupPreview,
} from '@/services/backupService';
import {
  createP2PReceiverSession,
  createP2PSenderSession,
  type P2PConnectionState,
  type P2PReceiverSession,
  type P2PSenderSession,
} from '@/services/p2pSyncService';

type SyncChannel = 'live' | 'p2p';
type SyncMode = 'send' | 'receive';

const STATE_LABELS: Record<P2PConnectionState, { label: string; tone: BadgeTone }> = {
  waiting_peer: { label: 'Menunggu Perangkat Lawan', tone: 'neutral' },
  connecting: { label: 'Menghubungkan P2P...', tone: 'warning' },
  connected: { label: 'Tersambung E2E', tone: 'success' },
  transferring: { label: 'Mengirim Data...', tone: 'accent' },
  completed: { label: 'Transfer Selesai', tone: 'success' },
  failed: { label: 'Koneksi Gagal', tone: 'danger' },
  closed: { label: 'Sesi Ditutup', tone: 'neutral' },
};

export default function SyncPage() {
  const { bootstrapReady, showToast } = useAppContext();
  const [syncChannel, setSyncChannel] = React.useState<SyncChannel>('live');
  const [mode, setMode] = React.useState<SyncMode>('send');

  // Sender state
  const senderSessionRef = React.useRef<P2PSenderSession | null>(null);
  const [senderBusy, setSenderBusy] = React.useState(false);
  const [offerCode, setOfferCode] = React.useState('');
  const [answerInput, setAnswerInput] = React.useState('');
  const [senderState, setSenderState] = React.useState<P2PConnectionState>('closed');
  const [senderProgress, setSenderProgress] = React.useState<{
    sent: number;
    total: number;
  } | null>(null);
  const [senderError, setSenderError] = React.useState<string | null>(null);

  // Receiver state
  const receiverSessionRef = React.useRef<P2PReceiverSession | null>(null);
  const [receiverBusy, setReceiverBusy] = React.useState(false);
  const [offerInput, setOfferInput] = React.useState('');
  const [answerCode, setAnswerCode] = React.useState('');
  const [receiverState, setReceiverState] = React.useState<P2PConnectionState>('closed');
  const [receiverProgress, setReceiverProgress] = React.useState<{
    received: number;
    total: number;
  } | null>(null);
  const [receiverError, setReceiverError] = React.useState<string | null>(null);
  const [receivedPreview, setReceivedPreview] = React.useState<BackupPreview | null>(null);

  // Restore options on receiver
  const [restoreMode, setRestoreMode] = React.useState<'merge' | 'replace'>('merge');
  const [conflictStrategy, setConflictStrategy] = React.useState<
    'skip_existing' | 'overwrite_existing'
  >('skip_existing');
  const [replaceDialogOpen, setReplaceDialogOpen] = React.useState(false);
  const [restoring, setRestoring] = React.useState(false);

  // QR scanner modal
  const [scannerTarget, setScannerTarget] = React.useState<'answer' | 'offer' | null>(null);

  const resetSender = React.useCallback(() => {
    senderSessionRef.current?.close();
    senderSessionRef.current = null;
    setOfferCode('');
    setAnswerInput('');
    setSenderState('closed');
    setSenderProgress(null);
    setSenderError(null);
  }, []);

  const resetReceiver = React.useCallback(() => {
    receiverSessionRef.current?.close();
    receiverSessionRef.current = null;
    setOfferInput('');
    setAnswerCode('');
    setReceiverState('closed');
    setReceiverProgress(null);
    setReceiverError(null);
    setReceivedPreview(null);
  }, []);

  React.useEffect(() => {
    return () => {
      senderSessionRef.current?.close();
      receiverSessionRef.current?.close();
    };
  }, []);

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label} disalin ke clipboard.`);
    } catch {
      showToast('Gagal menyalin otomatis. Pilih teks lalu salin manual.', 'info');
    }
  };

  const handlePasteTo = async (setter: (v: string) => void) => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) {
        setter(clip.trim());
        showToast('Kode ditempel dari clipboard.', 'info');
      }
    } catch {
      showToast('Gunakan Ctrl+V / tempel manual pada kolom kode.', 'info');
    }
  };

  const handleStartSender = async () => {
    resetSender();
    setSenderBusy(true);
    setSenderError(null);
    const res = await createP2PSenderSession({
      onStateChange: (st) => setSenderState(st),
    });
    setSenderBusy(false);

    if (!res.ok) {
      setSenderError(res.error);
      return;
    }

    senderSessionRef.current = res.session;
    setOfferCode(res.session.offerCode);
    setSenderState('waiting_peer');
  };

  const handleConnectAndSend = async (explicitAnswer?: string) => {
    const session = senderSessionRef.current;
    const answerToUse = (explicitAnswer ?? answerInput).trim();
    if (!session || !answerToUse) return;
    setSenderError(null);
    setSenderBusy(true);

    const connRes = await session.acceptAnswerAndWaitOpen(answerToUse);
    if (!connRes.ok) {
      setSenderBusy(false);
      setSenderError(connRes.error);
      return;
    }

    const exported = await exportBackupJson();
    if (!exported.ok) {
      setSenderBusy(false);
      setSenderError(exported.error.message);
      return;
    }

    setSenderProgress({ sent: 0, total: exported.data.jsonText.length });
    const sendRes = await session.sendJsonText(
      exported.data.jsonText,
      exported.data.filename,
      (sent, total) => setSenderProgress({ sent, total })
    );
    setSenderBusy(false);

    if (!sendRes.ok) {
      setSenderError(sendRes.error);
      return;
    }

    showToast('Seluruh data keuangan berhasil dikirim langsung ke perangkat tujuan!');
  };

  const handleStartReceiver = async (explicitOffer?: string) => {
    const codeToUse = (explicitOffer ?? offerInput).trim();
    if (!codeToUse) {
      setReceiverError('Tempel atau pindai Kode Offer dari perangkat pengirim terlebih dahulu.');
      return;
    }

    receiverSessionRef.current?.close();
    receiverSessionRef.current = null;
    setAnswerCode('');
    setReceivedPreview(null);
    setReceiverProgress(null);
    setReceiverError(null);
    setReceiverBusy(true);

    const res = await createP2PReceiverSession(codeToUse, {
      onStateChange: (st) => setReceiverState(st),
      onProgress: (received, total) => setReceiverProgress({ received, total }),
      onError: (msg) => setReceiverError(msg),
      onComplete: ({ jsonText, filename }) => {
        void (async () => {
          const inspected = await inspectBackupContent(jsonText, {
            name: filename.endsWith('.json') ? filename : `${filename}.json`,
            size: jsonText.length,
          });
          if (!inspected.ok) {
            setReceiverError(inspected.error.message);
            return;
          }
          setReceivedPreview(inspected.data);
          showToast('Data diterima & checksum SHA-256 terverifikasi!');
        })();
      },
    });

    setReceiverBusy(false);
    if (!res.ok) {
      setReceiverError(res.error);
      return;
    }

    receiverSessionRef.current = res.session;
    setAnswerCode(res.session.answerCode);
    setReceiverState('waiting_peer');
  };

  const executeMerge = async () => {
    if (!receivedPreview) return;
    setRestoring(true);
    const res = await applyRestore(receivedPreview.envelope, {
      mode: 'merge',
      conflictStrategy,
      overwriteSettings: false,
    });
    setRestoring(false);

    if (!res.ok) {
      showToast(res.error.message, 'error');
      return;
    }
    showToast(
      `Sinkronisasi selesai (${res.data.insertedOrUpdatedCounts.transactions} transaksi & ${res.data.insertedOrUpdatedCounts.accounts} akun diproses).`
    );
    resetReceiver();
  };

  const executeReplace = async () => {
    if (!receivedPreview) return;
    setRestoring(true);
    const res = await applyRestore(receivedPreview.envelope, {
      mode: 'replace',
      confirmationText: 'TIMPA',
    });
    setRestoring(false);
    setReplaceDialogOpen(false);

    if (!res.ok) {
      showToast(res.error.message, 'error');
      return;
    }
    showToast('Data perangkat ini berhasil disinkronkan penuh dari perangkat pengirim!');
    resetReceiver();
  };

  if (!bootstrapReady) {
    return <Card className="max-w-3xl mx-auto h-64 animate-pulse" />;
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Sync Method Switcher */}
      <div
        role="tablist"
        aria-label="Pilih metode sinkronisasi"
        className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={syncChannel === 'live'}
          onClick={() => setSyncChannel('live')}
          className={cn(
            'rounded-2xl border p-4 text-left transition-[border-color,background-color,transform] duration-150 active:scale-[0.99] cursor-pointer',
            syncChannel === 'live'
              ? 'border-[var(--accent-primary)] bg-[var(--brand-subtle)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={cn(
                'text-sm font-bold',
                syncChannel === 'live' ? 'text-[var(--accent-primary)]' : 'text-[var(--text-primary)]'
              )}
            >
              Live Sync Otomatis (1-Klik / Kode Sesi)
            </span>
            <Badge tone={syncChannel === 'live' ? 'accent' : 'neutral'}>Real-Time</Badge>
          </div>
          <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
            Nyalakan langsung di HP atau laptop tanpa terminal agar perubahan langsung tersinkron dua arah.
          </p>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={syncChannel === 'p2p'}
          onClick={() => setSyncChannel('p2p')}
          className={cn(
            'rounded-2xl border p-4 text-left transition-[border-color,background-color,transform] duration-150 active:scale-[0.99] cursor-pointer',
            syncChannel === 'p2p'
              ? 'border-[var(--accent-primary)] bg-[var(--brand-subtle)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={cn(
                'text-sm font-bold',
                syncChannel === 'p2p' ? 'text-[var(--accent-primary)]' : 'text-[var(--text-primary)]'
              )}
            >
              Transfer Manual Offline (QR 2 Arah)
            </span>
            <Badge tone={syncChannel === 'p2p' ? 'accent' : 'neutral'}>Offline</Badge>
          </div>
          <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
            Kirim seluruh snapshot data sekali jalan antar perangkat tanpa server perantara sama sekali.
          </p>
        </button>
      </div>

      {syncChannel === 'live' ? (
        <LiveSyncPanel />
      ) : (
        <>
      {/* Privacy & How-To Banner */}
      <Card className="p-4 sm:p-5 flex items-start gap-3.5">
        <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-[var(--accent-primary)] flex items-center justify-center shrink-0">
          <Wifi className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Sync Langsung HP ↔ Laptop (P2P WebRTC)
            </h2>
            <Badge tone="accent">0 Cloud • E2E Encrypted</Badge>
          </div>
          <p className="ui-desc text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
            Kirim data keuangan langsung dari browser HP ke browser laptop (atau sebaliknya) tanpa file download dan tanpa server cloud. Pastikan kedua perangkat sedang membuka halaman Sync ini.
          </p>
        </div>
      </Card>

      {/* Mode Switcher */}
      <div className="grid grid-cols-2 gap-1.5 sm:gap-2 p-1 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
        <button
          type="button"
          onClick={() => setMode('send')}
          className={cn(
            'h-11 px-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 sm:gap-2 whitespace-nowrap transition-colors cursor-pointer',
            mode === 'send'
              ? 'bg-[var(--accent-primary)] text-[var(--accent-foreground)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          )}
        >
          <Send className="w-4 h-4 shrink-0" />
          <span>Kirim Data</span>
        </button>
        <button
          type="button"
          onClick={() => setMode('receive')}
          className={cn(
            'h-11 px-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 sm:gap-2 whitespace-nowrap transition-colors cursor-pointer',
            mode === 'receive'
              ? 'bg-[var(--accent-primary)] text-[var(--accent-foreground)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          )}
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>Terima Data</span>
        </button>
      </div>

      {/* SENDER FLOW */}
      {mode === 'send' ? (
        <Card className="space-y-5">
          <CardHeader>
            <div>
              <CardTitle>Mode Pengirim</CardTitle>
              <p className="ui-desc text-xs text-[var(--text-secondary)] mt-1">
                Buat QR Offer di sini, pindai dari perangkat penerima, lalu masukkan balasan Answer untuk mengirim data.
              </p>
            </div>
            {offerCode ? (
              <Badge tone={STATE_LABELS[senderState].tone}>
                {STATE_LABELS[senderState].label}
              </Badge>
            ) : null}
          </CardHeader>

          {senderError ? (
            <div
              role="alert"
              className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-xs sm:text-sm text-[var(--status-danger-text)]"
            >
              {senderError}
            </div>
          ) : null}

          {!offerCode ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-control)] bg-[var(--bg-canvas)] p-6 text-center space-y-3">
              <Smartphone className="w-10 h-10 text-[var(--accent-primary)] mx-auto" />
              <div>
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  Siap mengirim seluruh akun, transaksi, anggaran & target Anda
                </p>
                <p className="text-xs text-[var(--text-secondary)] mt-1">
                  Klik tombol di bawah untuk membuat kode pairing sementara.
                </p>
              </div>
              <Button
                disabled={senderBusy}
                onClick={() => void handleStartSender()}
                className="w-full sm:w-auto"
              >
                <QrCode className="w-4 h-4" />
                {senderBusy ? 'Menyiapkan Koneksi...' : 'Buat Sesi & QR Pengirim'}
              </Button>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Step 1: Show Offer QR & Code */}
              <div className="rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-[var(--accent-primary)]">
                    Langkah 1: Pindai atau Salin ke Tujuan
                  </span>
                  <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
                    <Button
                      size="sm"
                      variant="secondary"
                      className="w-full sm:w-auto"
                      onClick={() => void handleCopy(offerCode, 'Kode Offer')}
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Salin Kode
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="w-full sm:w-auto"
                      onClick={resetSender}
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Ulang
                    </Button>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-4">
                  <QrCodeView value={offerCode} label="QR Offer Sinkronisasi Finora" />
                  <div className="flex-1 w-full space-y-2">
                    <p className="text-xs text-[var(--text-secondary)]">
                      Di laptop/perangkat tujuan, buka menu <strong>Sync HP ↔ Laptop</strong> → tab{' '}
                      <strong>Terima Data</strong> → pindai QR ini atau tempel kode di bawah:
                    </p>
                    <Textarea
                      readOnly
                      rows={4}
                      value={offerCode}
                      aria-label="Kode Offer P2P"
                      className="text-xs font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* Step 2: Accept Answer */}
              <div className="rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-4 sm:p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-[var(--accent-primary)]">
                    Langkah 2: Pindai / Tempel Balasan
                  </span>
                  <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
                    <Button
                      size="sm"
                      variant="secondary"
                      className="w-full sm:w-auto"
                      onClick={() => setScannerTarget('answer')}
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      Scan QR Balasan
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="w-full sm:w-auto"
                      onClick={() => void handlePasteTo(setAnswerInput)}
                    >
                      <ClipboardPaste className="w-3.5 h-3.5" />
                      Tempel
                    </Button>
                  </div>
                </div>

                <Textarea
                  rows={3}
                  value={answerInput}
                  onChange={(e) => setAnswerInput(e.target.value)}
                  placeholder="Tempel kode balasan FNR1:... dari perangkat penerima di sini"
                  aria-label="Kolom Kode Answer"
                  className="text-xs font-mono"
                />

                {senderProgress ? (
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs text-[var(--text-secondary)] tabular-nums">
                      <span>Progres pengiriman</span>
                      <span>
                        {Math.min(
                          100,
                          Math.round(
                            (senderProgress.sent / Math.max(1, senderProgress.total)) * 100
                          )
                        )}
                        %
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[var(--bg-surface)] overflow-hidden">
                      <div
                        className="h-full bg-[var(--accent-primary)] transition-all"
                        style={{
                          width: `${Math.min(100, Math.round((senderProgress.sent / Math.max(1, senderProgress.total)) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                ) : null}

                <div className="flex justify-end">
                  <Button
                    className="w-full sm:w-auto"
                    disabled={
                      senderBusy ||
                      !answerInput.trim() ||
                      senderState === 'completed'
                    }
                    onClick={() => void handleConnectAndSend()}
                  >
                    <Send className="w-4 h-4" />
                    {senderState === 'completed'
                      ? 'Data Terkirim'
                      : senderBusy
                        ? 'Menghubungkan & Mengirim...'
                        : 'Hubungkan & Kirim Data'}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </Card>
      ) : (
        /* RECEIVER FLOW */
        <Card className="space-y-5">
          <CardHeader>
            <div>
              <CardTitle>Mode Penerima</CardTitle>
              <p className="ui-desc text-xs text-[var(--text-secondary)] mt-1">
                Masukkan Kode Offer dari pengirim untuk membuat QR Balasan, lalu tunggu data masuk otomatis.
              </p>
            </div>
            {answerCode ? (
              <Badge tone={STATE_LABELS[receiverState].tone}>
                {STATE_LABELS[receiverState].label}
              </Badge>
            ) : null}
          </CardHeader>

          {receiverError ? (
            <div
              role="alert"
              className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-xs sm:text-sm text-[var(--status-danger-text)]"
            >
              {receiverError}
            </div>
          ) : null}

          {!answerCode ? (
            <div className="rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-4 sm:p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--accent-primary)]">
                  Langkah 1: Pindai / Tempel Kode Offer
                </span>
                <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
                  <Button
                    size="sm"
                    variant="secondary"
                    className="w-full sm:w-auto"
                    onClick={() => setScannerTarget('offer')}
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    Scan QR Pengirim
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="w-full sm:w-auto"
                    onClick={() => void handlePasteTo(setOfferInput)}
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" />
                    Tempel
                  </Button>
                </div>
              </div>

              <Textarea
                rows={4}
                value={offerInput}
                onChange={(e) => setOfferInput(e.target.value)}
                placeholder="Tempel kode FNR1:... dari perangkat pengirim di sini"
                aria-label="Kolom Kode Offer"
                className="text-xs font-mono"
              />

              <div className="flex justify-end">
                <Button
                  className="w-full sm:w-auto"
                  disabled={receiverBusy || !offerInput.trim()}
                  onClick={() => void handleStartReceiver()}
                >
                  <QrCode className="w-4 h-4" />
                  {receiverBusy ? 'Membuat Balasan...' : 'Buat Kode Balasan (Answer)'}
                </Button>
              </div>
            </div>
          ) : !receivedPreview ? (
            <div className="rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--accent-primary)]">
                  Langkah 2: Tunjukkan QR Balasan ke Pengirim
                </span>
                <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
                  <Button
                    size="sm"
                    variant="secondary"
                    className="w-full sm:w-auto"
                    onClick={() => void handleCopy(answerCode, 'Kode Balasan')}
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Salin Kode
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="w-full sm:w-auto"
                    onClick={resetReceiver}
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Ulang
                  </Button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-4">
                <QrCodeView value={answerCode} label="QR Balasan Sinkronisasi Finora" />
                <div className="flex-1 w-full space-y-3">
                  <p className="text-xs text-[var(--text-secondary)]">
                    Pindai QR ini dari HP (atau salin teks di bawah ke HP), lalu klik{' '}
                    <strong>Hubungkan & Kirim Data</strong> di HP.
                  </p>
                  <Textarea
                    readOnly
                    rows={4}
                    value={answerCode}
                    aria-label="Kode Answer P2P"
                    className="text-xs font-mono"
                  />
                  {receiverProgress ? (
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs text-[var(--text-secondary)] tabular-nums">
                        <span>Menerima data...</span>
                        <span>
                          {Math.min(
                            100,
                            Math.round(
                              (receiverProgress.received / Math.max(1, receiverProgress.total)) *
                                100
                            )
                          )}
                          %
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[var(--bg-surface)] overflow-hidden">
                        <div
                          className="h-full bg-[var(--accent-primary)] transition-all"
                          style={{
                            width: `${Math.min(100, Math.round((receiverProgress.received / Math.max(1, receiverProgress.total)) * 100))}%`,
                          }}
                        />
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          ) : (
            /* Step 3: Preview & Apply Restore */
            <div className="rounded-2xl bg-[var(--bg-canvas)] border border-emerald-500/40 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[var(--status-success)] font-semibold text-sm">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>Data Diterima & Checksum SHA-256 Terverifikasi</span>
                </div>
                <Badge tone="accent">Skema v{receivedPreview.dbSchemaVersion}</Badge>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                <div className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                  <span className="text-[var(--text-secondary)]">Akun / Transfer</span>
                  <p className="text-sm font-bold tabular-nums mt-0.5">
                    {receivedPreview.counts.accounts} /{' '}
                    {receivedPreview.counts.accountTransfers}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                  <span className="text-[var(--text-secondary)]">Transaksi</span>
                  <p className="text-sm font-bold tabular-nums mt-0.5">
                    {receivedPreview.counts.transactions}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                  <span className="text-[var(--text-secondary)]">Kategori</span>
                  <p className="text-sm font-bold tabular-nums mt-0.5">
                    {receivedPreview.counts.categories}
                  </p>
                </div>
                <div className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                  <span className="text-[var(--text-secondary)]">Anggaran</span>
                  <p className="text-sm font-bold tabular-nums mt-0.5">
                    {receivedPreview.counts.budgets}
                  </p>
                </div>
                <div className="col-span-2 sm:col-span-1 p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                  <span className="text-[var(--text-secondary)]">Target / Rutin</span>
                  <p className="text-sm font-bold tabular-nums mt-0.5">
                    {receivedPreview.counts.financialGoals} /{' '}
                    {receivedPreview.counts.recurringTransactions}
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  Pilih Cara Penerapan Data:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] cursor-pointer">
                    <input
                      type="radio"
                      name="sync-restore-mode"
                      checked={restoreMode === 'merge'}
                      onChange={() => setRestoreMode('merge')}
                      className="mt-1"
                    />
                    <div className="text-xs">
                      <p className="font-semibold text-[var(--text-primary)]">
                        Merge (Gabungkan Data)
                      </p>
                      <p className="text-[var(--text-secondary)] mt-0.5">
                        Menambahkan data baru dan memperbarui catatan yang ada.
                      </p>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] cursor-pointer">
                    <input
                      type="radio"
                      name="sync-restore-mode"
                      checked={restoreMode === 'replace'}
                      onChange={() => setRestoreMode('replace')}
                      className="mt-1"
                    />
                    <div className="text-xs">
                      <p className="font-semibold text-[var(--status-danger-text)]">
                        Replace All (Samakan Penuh)
                      </p>
                      <p className="text-[var(--text-secondary)] mt-0.5">
                        Menimpa seluruh data perangkat ini agar persis sama dengan pengirim.
                      </p>
                    </div>
                  </label>
                </div>

                {restoreMode === 'merge' ? (
                  <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-secondary)]">
                    <span>Jika ada ID sama:</span>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="sync-merge-conflict"
                        checked={conflictStrategy === 'overwrite_existing'}
                        onChange={() => setConflictStrategy('overwrite_existing')}
                      />
                      Perbarui dengan data terbaru dari pengirim
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="sync-merge-conflict"
                        checked={conflictStrategy === 'skip_existing'}
                        onChange={() => setConflictStrategy('skip_existing')}
                      />
                      Lewati (pertahankan data lokal)
                    </label>
                  </div>
                ) : null}

                <div className="grid grid-cols-1 sm:flex sm:justify-end gap-2 pt-2">
                  <Button variant="outline" className="w-full sm:w-auto" onClick={resetReceiver}>
                    Batalkan
                  </Button>
                  {restoreMode === 'merge' ? (
                    <Button
                      className="w-full sm:w-auto"
                      disabled={restoring}
                      onClick={() => void executeMerge()}
                    >
                      {restoring ? 'Menyinkronkan...' : 'Terapkan Sinkronisasi (Merge)'}
                    </Button>
                  ) : (
                    <Button
                      variant="destructive"
                      className="w-full sm:w-auto"
                      disabled={restoring}
                      onClick={() => setReplaceDialogOpen(true)}
                    >
                      Samakan Penuh (Replace All)
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* Security Note */}
      <Card className="p-4 flex items-start gap-3">
        <ShieldCheck
          className="w-5 h-5 text-[var(--accent-primary)] shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <p className="text-xs text-[var(--text-secondary)]">
          <strong className="text-[var(--text-primary)]">Privasi P2P:</strong> Data dikirim langsung antar browser menggunakan WebRTC DataChannel yang dienkripsi DTLS. Jika kamera tidak mendukung scan QR otomatis di browser Anda, tombol{' '}
          <strong>Salin Kode</strong> dan <strong>Tempel</strong> selalu tersedia.
        </p>
      </Card>

      <QrScannerModal
        open={scannerTarget !== null}
        onOpenChange={(open) => !open && setScannerTarget(null)}
        title={
          scannerTarget === 'offer'
            ? 'Pindai QR Pengirim (Offer)'
            : 'Pindai QR Balasan (Answer)'
        }
        onDetected={(rawValue) => {
          const cleaned = rawValue.trim();
          if (scannerTarget === 'answer') {
            setAnswerInput(cleaned);
            showToast('QR Balasan terbaca! Menghubungkan & mengirim data...');
            void handleConnectAndSend(cleaned);
          } else if (scannerTarget === 'offer') {
            setOfferInput(cleaned);
            void handleStartReceiver(cleaned);
          }
        }}
      />

      <TypedConfirmDialog
        open={replaceDialogOpen}
        onOpenChange={setReplaceDialogOpen}
        title="Samakan Penuh Data Perangkat Ini?"
        description="Seluruh data lokal pada perangkat ini akan diganti penuh oleh data yang baru diterima dari perangkat pengirim."
        requiredKeyword="TIMPA"
        confirmLabel="Samakan Sekarang"
        loading={restoring}
        onConfirm={executeReplace}
      />
        </>
      )}
    </div>
  );
}
