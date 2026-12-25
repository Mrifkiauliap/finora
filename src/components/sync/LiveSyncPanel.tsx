'use client';

import * as React from 'react';
import {
  CheckCircle2,
  Copy,
  KeyRound,
  Laptop,
  Link2,
  Power,
  QrCode,
  Radio,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  UploadCloud,
  Users,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { QrCodeView } from '@/components/sync/QrCodeView';
import { QrScannerModal } from '@/components/sync/QrScannerModal';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import {
  buildRoomPairingUri,
  isValidRoomCode,
  parseRoomPairingInput,
  type LiveSyncRole,
  type LiveSyncStatus,
} from '@/domain/liveSyncProtocol';
import { cn } from '@/lib/cn';
import { liveSyncManager } from '@/services/liveSyncService';

const STATUS_META: Record<LiveSyncStatus, { label: string; tone: BadgeTone }> = {
  off: { label: 'Nonaktif', tone: 'neutral' },
  starting: { label: 'Mengaktifkan Host...', tone: 'warning' },
  hosting: { label: 'Host Aktif', tone: 'success' },
  connecting: { label: 'Menyambungkan...', tone: 'warning' },
  waiting_host: { label: 'Menunggu Host...', tone: 'warning' },
  connected: { label: 'Tersambung Otomatis', tone: 'success' },
  syncing: { label: 'Menyinkronkan...', tone: 'accent' },
  reconnecting: { label: 'Menyambung Ulang...', tone: 'warning' },
  error: { label: 'Koneksi Bermasalah', tone: 'danger' },
};

export function LiveSyncPanel() {
  const { liveSync, showToast } = useAppContext();

  const [selectedRole, setSelectedRole] = React.useState<LiveSyncRole>(
    liveSync.config.enabled ? liveSync.config.role : 'host'
  );
  const [joinCodeInput, setJoinCodeInput] = React.useState(
    liveSync.config.role === 'client' ? liveSync.config.roomCode : ''
  );
  const [deviceName, setDeviceName] = React.useState(
    liveSync.config.deviceName || 'Perangkat Finora'
  );
  const [scannerOpen, setScannerOpen] = React.useState(false);
  const [pushingSnapshot, setPushingSnapshot] = React.useState(false);

  React.useEffect(() => {
    if (liveSync.config.enabled) {
      setSelectedRole(liveSync.config.role);
    }
  }, [liveSync.config.enabled, liveSync.config.role]);

  React.useEffect(() => {
    if (liveSync.config.deviceName && !deviceName) {
      setDeviceName(liveSync.config.deviceName);
    }
  }, [liveSync.config.deviceName, deviceName]);

  const statusMeta = STATUS_META[liveSync.status];
  const isActive = liveSync.config.enabled;
  const isHostActive = isActive && liveSync.config.role === 'host';
  const isClientActive = isActive && liveSync.config.role === 'client';
  const canPushSnapshot =
    (isHostActive && liveSync.peerCount > 0) ||
    (isClientActive && (liveSync.status === 'connected' || liveSync.status === 'syncing'));

  const hostRoomCode = liveSync.config.roomCode;
  const hostPairingUri = buildRoomPairingUri(hostRoomCode, liveSync.config.relayIndex);

  const handleStartHost = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    void liveSyncManager.startHost({
      roomCode: hostRoomCode,
      deviceName,
    });
    showToast('Mode Host diaktifkan. Pindai QR atau masukkan kode di perangkat lain.');
  };

  const handleJoinHost = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseRoomPairingInput(joinCodeInput);
    if (!parsed || !isValidRoomCode(parsed.roomCode)) {
      showToast('Masukkan kode sesi 16 karakter yang valid (contoh: K7M9-P4X2-W8R3-H5T6).', 'error');
      return;
    }
    setJoinCodeInput(parsed.roomCode);
    void liveSyncManager.joinHost({
      roomCode: parsed.roomCode,
      deviceName,
      relayIndex: parsed.relayIndex,
    });
    showToast(`Menyambungkan ke Host ${parsed.roomCode}...`, 'info');
  };

  const handleStop = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    liveSyncManager.stop();
    showToast('Live Sync dimatikan. Semua data tetap aman tersimpan di perangkat ini.', 'info');
  };

  const handleRegenerateCode = () => {
    const nextCode = liveSyncManager.regenerateRoomCode();
    showToast(`Kode sesi baru dibuat: ${nextCode}`);
  };

  const handleQrDetected = (raw: string) => {
    setScannerOpen(false);
    const parsed = parseRoomPairingInput(raw);
    if (!parsed || !isValidRoomCode(parsed.roomCode)) {
      showToast('QR Code tidak berisi kode sesi Live Sync Finora yang valid.', 'error');
      return;
    }
    setSelectedRole('client');
    setJoinCodeInput(parsed.roomCode);
    void liveSyncManager.joinHost({
      roomCode: parsed.roomCode,
      deviceName,
      relayIndex: parsed.relayIndex,
    });
    showToast(`QR terbaca. Menyambungkan ke Host ${parsed.roomCode}...`);
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label} disalin.`);
    } catch {
      showToast('Gagal menyalin otomatis. Salin secara manual.', 'info');
    }
  };

  const handlePushSnapshot = async () => {
    setPushingSnapshot(true);
    const ok = await liveSyncManager.pushFullSnapshot();
    setPushingSnapshot(false);
    if (ok) {
      showToast('Snapshot penuh berhasil disinkronkan ke perangkat terhubung.');
    } else {
      showToast('Belum ada perangkat terhubung untuk menerima snapshot.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      {/* Live Status & Master Switch Card */}
      <Card className="p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={cn(
                'w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 transition-colors',
                isActive
                  ? 'bg-[var(--brand-subtle)] border-[var(--brand-soft)] text-[var(--accent-primary)]'
                  : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
              )}
            >
              <Radio className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  Live Sync Otomatis (Terenkripsi E2E)
                </h2>
                <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
              </div>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                Nyalakan langsung dari HP atau laptop tanpa terminal. Data keuangan tetap 100% lokal di IndexedDB dan mengalir terenkripsi P2P.
              </p>
            </div>
          </div>

          {isActive ? (
            <Button
              key="master-stop-btn"
              type="button"
              variant="destructive"
              onClick={handleStop}
              className="shrink-0 w-full sm:w-auto"
            >
              <Power className="w-4 h-4" aria-hidden="true" />
              Matikan Live Sync
            </Button>
          ) : null}
        </div>

        <dl className="mt-4 pt-3.5 border-t border-[var(--border-subtle)] grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <dt className="text-[var(--text-secondary)]">Peran Saat Ini</dt>
            <dd className="font-semibold text-[var(--text-primary)] mt-0.5">
              {!isActive
                ? 'Belum aktif'
                : liveSync.config.role === 'host'
                ? 'Host (Utama)'
                : 'Client (Gabung)'}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--text-secondary)]">Perangkat Tersambung</dt>
            <dd className="font-semibold tabular-nums text-[var(--text-primary)] mt-0.5">
              {liveSync.peerCount} perangkat
            </dd>
          </div>
          <div>
            <dt className="text-[var(--text-secondary)]">Antrean Offline</dt>
            <dd className="font-semibold tabular-nums text-[var(--text-primary)] mt-0.5">
              {liveSync.pendingOutboxCount} perubahan
            </dd>
          </div>
          <div>
            <dt className="text-[var(--text-secondary)]">Sinkron Terakhir</dt>
            <dd className="font-semibold tabular-nums text-[var(--text-primary)] mt-0.5 truncate">
              {liveSync.config.lastSyncedAt
                ? new Date(liveSync.config.lastSyncedAt).toLocaleTimeString('id-ID', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })
                : 'Belum pernah'}
            </dd>
          </div>
        </dl>

        {liveSync.connectedPeers.length > 0 ? (
          <div className="mt-3.5 pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
              <Users className="w-3.5 h-3.5" aria-hidden="true" />
              Terhubung dengan:
            </span>
            {liveSync.connectedPeers.map((peer) => (
              <Badge key={peer.deviceId} tone="success">
                {peer.deviceName}
              </Badge>
            ))}
          </div>
        ) : null}

        {liveSync.lastError ? (
          <div
            role="alert"
            className="mt-4 rounded-xl bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-[var(--status-danger-text)]"
          >
            {liveSync.lastError}
          </div>
        ) : null}

        {canPushSnapshot || (isActive && liveSync.pendingOutboxCount > 0) ? (
          <div className="mt-4 pt-3.5 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row flex-wrap gap-2">
            {canPushSnapshot ? (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={pushingSnapshot}
                onClick={() => void handlePushSnapshot()}
              >
                <UploadCloud className="w-3.5 h-3.5" aria-hidden="true" />
                {pushingSnapshot ? 'Menyinkronkan...' : 'Kirim Snapshot Penuh'}
              </Button>
            ) : null}
            {isActive && liveSync.pendingOutboxCount > 0 ? (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => void liveSyncManager.flushOutbox()}
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Kirim Antrean ({liveSync.pendingOutboxCount})
              </Button>
            ) : null}
          </div>
        ) : null}
      </Card>

      {/* Role Switcher (Host vs Join) */}
      <div
        role="tablist"
        aria-label="Pilih peran perangkat untuk Live Sync"
        className="grid grid-cols-2 gap-2.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={selectedRole === 'host'}
          onClick={() => setSelectedRole('host')}
          className={cn(
            'rounded-2xl border p-3.5 sm:p-4 text-left transition-[border-color,background-color] duration-150 cursor-pointer min-h-[44px]',
            selectedRole === 'host'
              ? 'border-[var(--accent-primary)] bg-[var(--brand-subtle)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
          )}
        >
          <div className="flex items-center gap-2">
            <Laptop
              className={cn(
                'w-4 h-4 shrink-0',
                selectedRole === 'host'
                  ? 'text-[var(--accent-primary)]'
                  : 'text-[var(--text-secondary)]'
              )}
              aria-hidden="true"
            />
            <span
              className={cn(
                'text-xs sm:text-sm font-bold',
                selectedRole === 'host'
                  ? 'text-[var(--accent-primary)]'
                  : 'text-[var(--text-primary)]'
              )}
            >
              Jadi Host (Utama)
            </span>
          </div>
          <p className="text-[11px] sm:text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
            Aktifkan di perangkat utama (laptop atau HP) untuk membagikan Kode Sesi & QR.
          </p>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={selectedRole === 'client'}
          onClick={() => setSelectedRole('client')}
          className={cn(
            'rounded-2xl border p-3.5 sm:p-4 text-left transition-[border-color,background-color] duration-150 cursor-pointer min-h-[44px]',
            selectedRole === 'client'
              ? 'border-[var(--accent-primary)] bg-[var(--brand-subtle)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
          )}
        >
          <div className="flex items-center gap-2">
            <Smartphone
              className={cn(
                'w-4 h-4 shrink-0',
                selectedRole === 'client'
                  ? 'text-[var(--accent-primary)]'
                  : 'text-[var(--text-secondary)]'
              )}
              aria-hidden="true"
            />
            <span
              className={cn(
                'text-xs sm:text-sm font-bold',
                selectedRole === 'client'
                  ? 'text-[var(--accent-primary)]'
                  : 'text-[var(--text-primary)]'
              )}
            >
              Gabung ke Host
            </span>
          </div>
          <p className="text-[11px] sm:text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
            Pindai QR 1 kali atau masukkan Kode Sesi Host agar tersinkron otomatis.
          </p>
        </button>
      </div>

      {selectedRole === 'host' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Host Controls */}
          <Card className="lg:col-span-7 space-y-5">
            <CardHeader className="mb-0">
              <div className="flex items-center gap-2">
                <Power className="w-4 h-4 text-[var(--accent-primary)]" aria-hidden="true" />
                <CardTitle>Jalankan Host di Perangkat Ini</CardTitle>
              </div>
            </CardHeader>

            <div className="space-y-1.5">
              <label
                htmlFor="host-device-name"
                className="block text-xs font-medium text-[var(--text-primary)]"
              >
                Nama Perangkat Ini
              </label>
              <Input
                id="host-device-name"
                value={deviceName}
                onChange={(e) => {
                  setDeviceName(e.target.value);
                  liveSyncManager.updateDeviceName(e.target.value);
                }}
                placeholder="Misal: Laptop Kerja / HP Utama"
              />
            </div>

            <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text-secondary)]">
                  Kode Sesi Host Anda (16 Karakter · 80-bit)
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => void handleCopy(hostRoomCode, 'Kode sesi')}
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    Salin
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={handleRegenerateCode}
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    Acak Baru
                  </Button>
                </div>
              </div>
              <div className="text-lg sm:text-xl font-mono font-bold tracking-[0.12em] text-[var(--text-primary)] text-center py-2 select-all break-all">
                {hostRoomCode}
              </div>
              <p className="text-[11px] text-[var(--text-secondary)] text-center leading-relaxed">
                Kunci enkripsi diturunkan dengan PBKDF2 100.000 iterasi &amp; AES-256-GCM. Jangan bagikan kode ini ke orang lain.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              {!isHostActive ? (
                <Button
                  key="start-host-btn"
                  type="button"
                  onClick={handleStartHost}
                  className="w-full sm:w-auto"
                >
                  <Power className="w-4 h-4" aria-hidden="true" />
                  Jalankan Live Sync (Jadi Host)
                </Button>
              ) : (
                <Button
                  key="stop-host-btn"
                  type="button"
                  variant="outline"
                  onClick={handleStop}
                  className="w-full sm:w-auto"
                >
                  <Power className="w-4 h-4" aria-hidden="true" />
                  Matikan Host
                </Button>
              )}
            </div>
          </Card>

          {/* Host Pairing QR & Security Note */}
          <div className="lg:col-span-5 space-y-5">
            <Card className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  QR Pairing 1x Scan
                </h3>
                <Badge tone={isHostActive ? 'success' : 'neutral'}>
                  {isHostActive ? 'Siap Dipindai' : 'Aktifkan Host Dulu'}
                </Badge>
              </div>
              <div className="flex justify-center">
                <QrCodeView
                  value={hostPairingUri}
                  label={`QR Live Sync Finora (${hostRoomCode})`}
                />
              </div>
              <ul className="space-y-1.5 text-xs text-[var(--text-secondary)] leading-relaxed pt-1">
                <li className="flex items-start gap-2">
                  <CheckCircle2
                    className="w-3.5 h-3.5 text-[var(--status-success)] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>Stabil lintas HP 4G dan Laptop Wi-Fi tanpa kendala firewall/NAT atau perintah terminal.</span>
                </li>
                <li className="flex items-start gap-2">
                  <ShieldCheck
                    className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>Saluran relay sementara (tanpa penyimpanan) hanya meneruskan teks terenkripsi AES-256-GCM dan tidak pernah melihat isi transaksi Anda.</span>
                </li>
              </ul>
            </Card>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Client Join Form */}
          <Card className="lg:col-span-7 space-y-5">
            <CardHeader className="mb-0">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[var(--accent-primary)]" aria-hidden="true" />
                <CardTitle>Gabung ke Host Live Sync</CardTitle>
              </div>
            </CardHeader>

            <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Cara Tercepat: Pindai QR Host
                </p>
                <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                  Cukup pindai 1 kali dari kamera HP/Laptop tanpa perlu mengetik 16 karakter kode sesi.
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setScannerOpen(true)}
                className="shrink-0 w-full sm:w-auto"
              >
                <QrCode className="w-4 h-4" aria-hidden="true" />
                Pindai QR Host
              </Button>
            </div>

            <form onSubmit={handleJoinHost} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="join-room-code"
                    className="block text-xs font-medium text-[var(--text-primary)]"
                  >
                    Kode Sesi Host
                  </label>
                  <Input
                    id="join-room-code"
                    value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                    placeholder="Contoh: K7M9-P4X2-W8R3-H5T6"
                    className="font-mono uppercase tracking-wider"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="client-device-name"
                    className="block text-xs font-medium text-[var(--text-primary)]"
                  >
                    Nama Perangkat Ini
                  </label>
                  <Input
                    id="client-device-name"
                    value={deviceName}
                    onChange={(e) => {
                      setDeviceName(e.target.value);
                      liveSyncManager.updateDeviceName(e.target.value);
                    }}
                    placeholder="Misal: HP Android / iPhone"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5 pt-1">
                {!isClientActive ? (
                  <Button
                    key="join-host-btn"
                    type="submit"
                    className="w-full sm:w-auto"
                  >
                    <Link2 className="w-4 h-4" aria-hidden="true" />
                    Gabung & Sinkronkan
                  </Button>
                ) : (
                  <>
                    <Button
                      key="stop-client-btn"
                      type="button"
                      variant="outline"
                      onClick={handleStop}
                      className="w-full sm:w-auto"
                    >
                      <Power className="w-4 h-4" aria-hidden="true" />
                      Matikan Live Sync
                    </Button>
                    {liveSync.status === 'error' || liveSync.status === 'reconnecting' ? (
                      <Button
                        key="retry-join-btn"
                        type="submit"
                        className="w-full sm:w-auto"
                      >
                        <RefreshCw className="w-4 h-4" aria-hidden="true" />
                        Coba Sambungkan Sekarang
                      </Button>
                    ) : null}
                  </>
                )}
              </div>
            </form>
          </Card>

          {/* How It Works & Offline Resilience */}
          <Card className="lg:col-span-5 space-y-3.5">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Cara Kerja Sinkronisasi Otomatis
            </h3>
            <ul className="space-y-2.5 text-xs text-[var(--text-secondary)] leading-relaxed">
              <li className="flex items-start gap-2">
                <CheckCircle2
                  className="w-4 h-4 text-[var(--status-success)] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>Begitu tersambung, data lama kedua perangkat digabung aman tanpa menimpa catatan baru.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2
                  className="w-4 h-4 text-[var(--status-success)] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>Setiap tambah, ubah, atau hapus transaksi langsung mengalir dua arah secara real-time.</span>
              </li>
              <li className="flex items-start gap-2">
                <ShieldCheck
                  className="w-4 h-4 text-[var(--accent-primary)] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>Jika layar HP mati atau Host sedang ditutup, transaksi baru masuk ke Antrean Offline dan otomatis menyusul saat tersambung kembali.</span>
              </li>
            </ul>
          </Card>
        </div>
      )}

      <QrScannerModal
        open={scannerOpen}
        onOpenChange={setScannerOpen}
        title="Pindai QR Host Live Sync"
        onDetected={handleQrDetected}
      />
    </div>
  );
}
