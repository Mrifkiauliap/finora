'use client';

import * as React from 'react';
import { Camera, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Dialog, DialogContent } from '@/components/ui/Dialog';

interface BarcodeDetectorResult {
  rawValue?: string;
}

interface BarcodeDetectorInstance {
  detect: (source: HTMLVideoElement) => Promise<BarcodeDetectorResult[]>;
}

interface BarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): BarcodeDetectorInstance;
}

function getBarcodeDetectorConstructor(): BarcodeDetectorConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor };
  return typeof win.BarcodeDetector === 'function' ? win.BarcodeDetector : null;
}

export function QrScannerModal({
  open,
  onOpenChange,
  title = 'Pindai QR Code Finora',
  onDetected,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  onDetected: (value: string) => void;
}) {
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [starting, setStarting] = React.useState(false);

  const stopStream = React.useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  React.useEffect(() => {
    if (!open) {
      stopStream();
      setErrorMsg(null);
      return;
    }

    let cancelled = false;
    let timerId: number | undefined;

    const startScanner = async () => {
      setErrorMsg(null);
      const DetectorCtor = getBarcodeDetectorConstructor();
      if (!DetectorCtor) {
        setErrorMsg(
          'Browser ini belum mendukung pemindai QR kamera langsung (BarcodeDetector API). Silakan gunakan tombol Salin / Tempel Kode sebagai gantinya.'
        );
        return;
      }
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setErrorMsg(
          'Akses kamera tidak tersedia di konteks ini (pastikan memakai HTTPS atau localhost).'
        );
        return;
      }

      setStarting(true);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });
        if (cancelled) {
          for (const t of stream.getTracks()) t.stop();
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setStarting(false);

        const detector = new DetectorCtor({ formats: ['qr_code'] });
        const scanTick = async () => {
          if (cancelled || !videoRef.current) return;
          try {
            if (videoRef.current.readyState >= 2) {
              const results = await detector.detect(videoRef.current);
              const hit = results.find((r) => Boolean(r.rawValue));
              if (hit?.rawValue) {
                stopStream();
                onDetected(hit.rawValue);
                onOpenChange(false);
                return;
              }
            }
          } catch {
            // Abaikan error frame individual
          }
          timerId = window.setTimeout(() => void scanTick(), 220);
        };

        timerId = window.setTimeout(() => void scanTick(), 250);
      } catch {
        setStarting(false);
        setErrorMsg(
          'Izin kamera ditolak atau perangkat tidak memiliki kamera aktif. Anda tetap bisa menyalin & menempel kode teks secara manual.'
        );
      }
    };

    void startScanner();

    return () => {
      cancelled = true;
      if (timerId !== undefined) window.clearTimeout(timerId);
      stopStream();
    };
  }, [open, onDetected, onOpenChange, stopStream]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={title}
        description="Arahkan kamera ke layar perangkat Finora lainnya."
      >
        <div className="space-y-4">
          {errorMsg ? (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-4 flex items-start gap-3 text-xs text-[var(--status-warning)]">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
              <p>{errorMsg}</p>
            </div>
          ) : (
            <div className="relative aspect-square max-h-72 w-full mx-auto overflow-hidden rounded-2xl bg-black border border-[var(--border-subtle)] flex items-center justify-center">
              <video
                ref={videoRef}
                muted
                playsInline
                className="w-full h-full object-cover"
              />
              {starting ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/60 text-white text-xs">
                  <Camera className="w-6 h-6 animate-pulse" />
                  <span>Membuka kamera...</span>
                </div>
              ) : (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-10 rounded-2xl border-2 border-emerald-400/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]"
                />
              )}
            </div>
          )}

          <div className="flex justify-end">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Tutup
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
