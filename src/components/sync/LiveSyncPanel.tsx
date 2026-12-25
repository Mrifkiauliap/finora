'use client';

import * as React from 'react';
import {
  CheckCircle2,
  Copy,
  Link2,
  Plug,
  QrCode,
  Radio,
  RefreshCw,
  Server,
  ShieldCheck,
  Terminal,
  Unplug,
  UploadCloud,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { QrCodeView } from '@/components/sync/QrCodeView';
import { QrScannerModal } from '@/components/sync/QrScannerModal';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import {
  parsePairingUri,
  type LiveSyncStatus,
} from '@/domain/liveSyncProtocol';
import { liveSyncManager } from '@/services/liveSyncService';

const STATUS_META: Record<LiveSyncStatus, { label: string; tone: BadgeTone }> = {
  disconnected: { label: 'Belum Terhubung', tone: 'neutral' },
  connecting: { label: 'Menghubungkan...', tone: 'warning' },
  connected: { label: 'Tersambung Otomatis', tone: 'success' },
  syncing: { label: 'Menyinkronkan...', tone: 'accent' },
  error: { label: 'Koneksi Bermasalah', tone: 'danger' },
};

export function LiveSyncPanel() {
  const { liveSync, showToast } = useAppContext();

  const [serverUrl, setServerUrl] = React.useState(liveSync.config.serverUrl || '');
  const [token, setToken] = React.useState(liveSync.config.token || '');
  const [deviceName, setDeviceName] = React.useState(
    liveSync.config.deviceName || 'Perangkat Finora'
  );
  const [pairingInput, setPairingInput] = React.useState('');
  const [scannerOpen, setScannerOpen] = React.useState(false);
  const [pushingSnapshot, setPushingSnapshot] = React.useState(false);

  React.useEffect(() => {
    if (liveSync.config.serverUrl && !serverUrl) {
      setServerUrl(liveSync.config.serverUrl);
    }
    if (liveSync.config.token && !token) {
      setToken(liveSync.config.token);
    }
    if (liveSync.config.deviceName && !deviceName) {
      setDeviceName(liveSync.config.deviceName);
    }
  }, [
    liveSync.config.serverUrl,
    liveSync.config.token,
    liveSync.config.deviceName,
    serverUrl,
    token,
    deviceName,
  ]);

  const statusMeta = STATUS_META[liveSync.status];
  const isConnected = liveSync.status === 'connected' || liveSync.status === 'syncing';

  const currentPairingUri =
    serverUrl.trim() && token.trim()
      ? `finora-sync://${serverUrl.trim()}?token=${token.trim()}`
      : '';

  const handleApplyPairingString = (raw: string, autoConnect = false) => {
    const parsed = parsePairingUri(raw);
    if (!parsed) {
      showToast('Format Pairing URI tidak valid. Contoh: finora-sync://ws://192.168.1.10:4567?token=...', 'error');
      return;
    }
    setServerUrl(parsed.serverUrl);
    setToken(parsed.token);
    setPairingInput('');
    showToast('Alamat server & token pairing berhasil diisi.');
    if (autoConnect) {
      liveSyncManager.connect({
        serverUrl: parsed.serverUrl,
        token: parsed.token,
        deviceName,
      });
    }
  };

  const handleConnect = (e: React.FormEvent) => {
    e.preventDefault();
    liveSyncManager.connect({
      serverUrl,
      token,
      deviceName,
    });
  };

  const handleDisconnect = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    liveSyncManager.disconnect();
    showToast('Live Sync diputuskan. Perubahan tetap tersimpan lokal di browser.', 'info');
  };

  const handlePushSnapshot = async () => {
    setPushingSnapshot(true);
    const ok = await liveSyncManager.pushFullSnapshot();
    setPushingSnapshot(false);
    if (ok) {
      showToast('Snapshot penuh lokal dikirim ke mini server & perangkat lain.');
    } else {
      showToast('Gagal mengirim snapshot. Pastikan WebSocket tersambung.', 'error');
    }
  };

  const handleCopyCommand = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label} disalin.`);
    } catch {
      showToast('Gagal menyalin otomatis.', 'info');
    }
  };

  return (
    <div className="space-y-5">
      {/* Live Status Strip */}
      <Card className="p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--brand-subtle)] border border-[var(--brand-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              <Radio className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  Live Sync WebSocket (Mini Server Lokal)
                </h2>
                <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
              </div>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                Catat di laptop saat mini server lokal aktif, dan data otomatis tersinkron ke HP secara real-time tanpa cloud.
              </p>
            </div>
          </div>
        </div>

        <dl className="mt-4 pt-3.5 border-t border-[var(--border-subtle)] grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <dt className="text-[var(--text-secondary)]">Perangkat Aktif</dt>
            <dd className="font-semibold tabular-nums text-[var(--text-primary)] mt-0.5">
              {liveSync.peerCount} terhubung
            </dd>
          </div>
          <div>
            <dt className="text-[var(--text-secondary)]">Revisi Server</dt>
            <dd className="font-semibold tabular-nums text-[var(--text-primary)] mt-0.5">
              #{liveSync.config.lastServerSeq}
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

        {liveSync.lastError ? (
          <div
            role="alert"
            className="mt-4 rounded-xl bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-[var(--status-danger-text)]"
          >
            {liveSync.lastError}
          </div>
        ) : null}
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Connection Form */}
        <Card className="lg:col-span-7 space-y-5">
          <CardHeader className="mb-0">
            <div className="flex items-center gap-2">
              <Server className="w-4 h-4 text-[var(--accent-primary)]" aria-hidden="true" />
              <CardTitle>Hubungkan ke Mini Server Lokal</CardTitle>
            </div>
          </CardHeader>

          {/* Quick Pairing URI / QR Scan */}
          <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="live-pairing-uri"
                className="text-xs font-semibold text-[var(--text-primary)]"
              >
                Tempel Pairing URI atau Pindai QR
              </label>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setScannerOpen(true)}
              >
                <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                Pindai QR
              </Button>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                id="live-pairing-uri"
                value={pairingInput}
                onChange={(e) => setPairingInput(e.target.value)}
                placeholder="finora-sync://ws://192.168.1.10:4567?token=..."
                className="font-mono text-xs"
              />
              <Button
                type="button"
                variant="outline"
                disabled={!pairingInput.trim()}
                onClick={() => handleApplyPairingString(pairingInput, false)}
                className="shrink-0"
              >
                <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                Isi Otomatis
              </Button>
            </div>
          </div>

          <form onSubmit={handleConnect} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="live-ws-url"
                className="block text-xs font-medium text-[var(--text-primary)]"
              >
                Alamat WebSocket Server (LAN / Tailscale)
              </label>
              <Input
                id="live-ws-url"
                value={serverUrl}
                onChange={(e) => setServerUrl(e.target.value)}
                placeholder="ws://192.168.1.10:4567"
                className="font-mono text-xs sm:text-sm"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="live-ws-token"
                  className="block text-xs font-medium text-[var(--text-primary)]"
                >
                  Pairing Token
                </label>
                <Input
                  id="live-ws-token"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="Token dari terminal server"
                  className="font-mono text-xs sm:text-sm"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="live-device-name"
                  className="block text-xs font-medium text-[var(--text-primary)]"
                >
                  Nama Perangkat Ini
                </label>
                <Input
                  id="live-device-name"
                  value={deviceName}
                  onChange={(e) => setDeviceName(e.target.value)}
                  placeholder="Laptop Utama / HP"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5 pt-1">
              {!liveSync.config.enabled ? (
                <Button key="live-connect-btn" type="submit">
                  <Plug className="w-4 h-4" aria-hidden="true" />
                  Hubungkan Live Sync
                </Button>
              ) : (
                <>
                  <Button
                    key="live-disconnect-btn"
                    type="button"
                    variant="outline"
                    onClick={handleDisconnect}
                  >
                    <Unplug className="w-4 h-4" aria-hidden="true" />
                    Putuskan Koneksi
                  </Button>
                  {liveSync.status === 'error' || liveSync.status === 'disconnected' ? (
                    <Button key="live-reconnect-btn" type="submit">
                      <Plug className="w-4 h-4" aria-hidden="true" />
                      Coba Hubungkan Ulang
                    </Button>
                  ) : null}
                </>
              )}

              {isConnected ? (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={pushingSnapshot}
                  onClick={() => void handlePushSnapshot()}
                >
                  <UploadCloud className="w-4 h-4" aria-hidden="true" />
                  {pushingSnapshot ? 'Mengirim...' : 'Kirim Snapshot Penuh'}
                </Button>
              ) : null}

              {isConnected && liveSync.pendingOutboxCount > 0 ? (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => liveSyncManager.flushOutbox()}
                >
                  <RefreshCw className="w-4 h-4" aria-hidden="true" />
                  Kirim Antrean ({liveSync.pendingOutboxCount})
                </Button>
              ) : null}
            </div>
          </form>
        </Card>

        {/* Companion Mini Server Instructions & Pairing QR */}
        <div className="lg:col-span-5 space-y-5">
          <Card className="space-y-3.5">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[var(--accent-primary)]" aria-hidden="true" />
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                Jalankan Mini Server di Laptop / PC
              </h3>
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Mini server berjalan murni di perangkat lokal Anda (tanpa cloud) dan menyimpan antrean delta secara lokal di folder <code className="font-mono text-[var(--text-primary)]">.finora-sync-data</code>.
            </p>
            <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3 flex items-center justify-between gap-2">
              <code className="text-xs font-mono text-[var(--text-primary)] truncate">
                npm run sync-server
              </code>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-label="Salin perintah npm run sync-server"
                onClick={() => void handleCopyCommand('npm run sync-server', 'Perintah server')}
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              </Button>
            </div>
            <ul className="space-y-1.5 text-xs text-[var(--text-secondary)] leading-relaxed">
              <li className="flex items-start gap-2">
                <CheckCircle2
                  className="w-3.5 h-3.5 text-[var(--status-success)] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>Pastikan laptop dan HP terhubung di Wi-Fi atau Tailscale yang sama.</span>
              </li>
              <li className="flex items-start gap-2">
                <ShieldCheck
                  className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>Jika server dimatikan, transaksi baru tetap tersimpan di IndexedDB dan otomatis menyusul saat tersambung kembali.</span>
              </li>
            </ul>
          </Card>

          {currentPairingUri ? (
            <Card className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  QR Pairing untuk HP
                </h3>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => void handleCopyCommand(currentPairingUri, 'Pairing URI')}
                >
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  Salin URI
                </Button>
              </div>
              <QrCodeView value={currentPairingUri} label="Pindai dari /app/sync di HP" />
            </Card>
          ) : null}
        </div>
      </div>

      <QrScannerModal
        open={scannerOpen}
        onOpenChange={setScannerOpen}
        title="Pindai QR Pairing Live Sync"
        onDetected={(raw) => {
          setScannerOpen(false);
          handleApplyPairingString(raw, true);
        }}
      />
    </div>
  );
}
