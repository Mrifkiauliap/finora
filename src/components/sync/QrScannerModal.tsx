'use client';

import * as React from 'react';
import jsQR from 'jsqr';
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

async function openCameraStream(): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false,
    });
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
      return navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false,
      });
    }
    throw err;
  }
}

function formatCameraErrorMessage(err: unknown): string {
  const name = err instanceof Error ? err.name : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Izin kamera ditolak oleh browser. Izinkan akses kamera pada pengaturan situs di address bar, atau gunakan Salin / Tempel Kode.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'Kamera tidak ditemukan pada perangkat ini. Anda tetap bisa menyalin & menempel kode teks secara manual.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Kamera sedang digunakan oleh aplikasi lain. Tutup aplikasi tersebut atau gunakan Salin / Tempel Kode.';
  }
  return 'Gagal membuka kamera. Pastikan izin kamera aktif, atau gunakan Salin / Tempel Kode.';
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
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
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
        const stream = await openCameraStream();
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

        const DetectorCtor = getBarcodeDetectorConstructor();
        const nativeDetector = DetectorCtor
          ? new DetectorCtor({ formats: ['qr_code'] })
          : null;

        if (!canvasRef.current) {
          canvasRef.current = document.createElement('canvas');
        }

        const detectWithCanvas = (video: HTMLVideoElement): string | null => {
          const width = video.videoWidth;
          const height = video.videoHeight;
          if (!width || !height || !canvasRef.current) return null;

          const maxDim = 720;
          const scale = Math.min(1, maxDim / Math.max(width, height));
          const targetW = Math.max(1, Math.round(width * scale));
          const targetH = Math.max(1, Math.round(height * scale));

          const canvas = canvasRef.current;
          if (canvas.width !== targetW) canvas.width = targetW;
          if (canvas.height !== targetH) canvas.height = targetH;

          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) return null;

          ctx.drawImage(video, 0, 0, targetW, targetH);
          const imageData = ctx.getImageData(0, 0, targetW, targetH);
          const decoded = jsQR(imageData.data, targetW, targetH, {
            inversionAttempts: 'attemptBoth',
          });
          return decoded?.data ?? null;
        };

        const scanTick = async () => {
          if (cancelled || !videoRef.current) return;
          try {
            const video = videoRef.current;
            if (video.readyState >= 2) {
              let detectedValue: string | null = null;

              if (nativeDetector) {
                const results = await nativeDetector.detect(video);
                detectedValue = results.find((r) => Boolean(r.rawValue))?.rawValue ?? null;
              } else {
                detectedValue = detectWithCanvas(video);
              }

              if (detectedValue) {
                stopStream();
                onDetected(detectedValue);
                onOpenChange(false);
                return;
              }
            }
          } catch {
            // Abaikan error frame individual
          }
          timerId = window.setTimeout(() => void scanTick(), 180);
        };

        timerId = window.setTimeout(() => void scanTick(), 220);
      } catch (err) {
        setStarting(false);
        setErrorMsg(formatCameraErrorMessage(err));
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
