'use client';

import * as React from 'react';
import jsQR from 'jsqr';
import { AlertTriangle, Camera, ImagePlus, RefreshCw } from 'lucide-react';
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

async function openCameraStream(facingMode: 'environment' | 'user'): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: facingMode },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
      return navigator.mediaDevices
        .getUserMedia({
          video: { facingMode: { ideal: facingMode } },
          audio: false,
        })
        .catch(() =>
          navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          })
        );
    }
    throw err;
  }
}

function formatCameraErrorMessage(err: unknown): string {
  const name = err instanceof Error ? err.name : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Izin kamera ditolak oleh browser. Izinkan akses kamera di address bar, gunakan Pilih Foto QR, atau Salin/Tempel Kode.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'Kamera tidak ditemukan pada perangkat ini. Gunakan Pilih Foto QR atau Salin/Tempel Kode.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Kamera sedang digunakan oleh aplikasi lain. Tutup aplikasi tersebut, atau gunakan Pilih Foto QR / Salin Kode.';
  }
  return 'Gagal membuka kamera. Pastikan izin kamera aktif, atau gunakan Pilih Foto QR / Salin Kode.';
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
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const detectedRef = React.useRef(false);

  const onDetectedRef = React.useRef(onDetected);
  onDetectedRef.current = onDetected;
  const onOpenChangeRef = React.useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  const [facingMode, setFacingMode] = React.useState<'environment' | 'user'>('environment');
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [photoError, setPhotoError] = React.useState<string | null>(null);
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

  const emitDetectedOnce = React.useCallback(
    (value: string) => {
      if (detectedRef.current) return;
      detectedRef.current = true;
      stopStream();
      onDetectedRef.current(value);
      onOpenChangeRef.current(false);
    },
    [stopStream]
  );

  React.useEffect(() => {
    if (!open) {
      detectedRef.current = false;
      stopStream();
      setErrorMsg(null);
      setPhotoError(null);
      return;
    }

    detectedRef.current = false;
    let cancelled = false;
    let timerId: number | undefined;

    const startScanner = async () => {
      setErrorMsg(null);
      setPhotoError(null);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setErrorMsg(
          'Akses kamera tidak tersedia di konteks ini (pastikan HTTPS/localhost), atau gunakan Pilih Foto QR.'
        );
        return;
      }

      setStarting(true);
      try {
        const stream = await openCameraStream(facingMode);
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

          const maxDim = 1080;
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
          if (cancelled || detectedRef.current || !videoRef.current) return;
          try {
            const video = videoRef.current;
            if (video.readyState >= 2) {
              let detectedValue: string | null = null;

              if (nativeDetector) {
                try {
                  const results = await nativeDetector.detect(video);
                  detectedValue = results.find((r) => Boolean(r.rawValue))?.rawValue ?? null;
                } catch {
                  detectedValue = null;
                }
              }

              // Always fall back to jsQR if native detector misses dense WebRTC QR codes
              if (!detectedValue) {
                detectedValue = detectWithCanvas(video);
              }

              if (detectedValue) {
                emitDetectedOnce(detectedValue);
                return;
              }
            }
          } catch {
            // Abaikan error frame individual
          }
          timerId = window.setTimeout(() => void scanTick(), 150);
        };

        timerId = window.setTimeout(() => void scanTick(), 200);
      } catch (err) {
        if (!cancelled) {
          setStarting(false);
          setErrorMsg(formatCameraErrorMessage(err));
        }
      }
    };

    void startScanner();

    return () => {
      cancelled = true;
      if (timerId !== undefined) window.clearTimeout(timerId);
      stopStream();
    };
  }, [open, facingMode, emitDetectedOnce, stopStream]);

  const handlePhotoSelected = async (file: File | undefined) => {
    if (!file) return;
    setPhotoError(null);

    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Gagal memuat gambar QR.'));
        el.src = objectUrl;
      });

      const maxDim = 1200;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const targetW = Math.max(1, Math.round(img.width * scale));
      const targetH = Math.max(1, Math.round(img.height * scale));

      const canvas = canvasRef.current ?? document.createElement('canvas');
      canvasRef.current = canvas;
      canvas.width = targetW;
      canvas.height = targetH;

      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        setPhotoError('Browser tidak mendukung pembacaan gambar QR.');
        return;
      }

      ctx.drawImage(img, 0, 0, targetW, targetH);
      const imageData = ctx.getImageData(0, 0, targetW, targetH);
      const decoded = jsQR(imageData.data, targetW, targetH, {
        inversionAttempts: 'attemptBoth',
      });

      if (!decoded?.data) {
        setPhotoError(
          'QR tidak terbaca di foto ini. Pastikan foto jelas, tidak terpotong, atau gunakan Salin/Tempel Kode.'
        );
        return;
      }

      emitDetectedOnce(decoded.data);
    } catch {
      setPhotoError('Gagal membaca berkas gambar. Coba gambar lain atau salin kode teks.');
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={title}
        description="Arahkan kamera ke layar perangkat Finora lain, atau pilih foto QR dari galeri."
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
                  className="pointer-events-none absolute inset-8 sm:inset-10 rounded-2xl border-2 border-emerald-400/85 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]"
                />
              )}
            </div>
          )}

          {photoError ? (
            <div
              role="alert"
              className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 text-xs text-[var(--status-danger-text)]"
            >
              {photoError}
            </div>
          ) : null}

          <p className="text-[11px] text-[var(--text-secondary)] text-center">
            Tips: Jaga jarak 15–25 cm, pastikan QR terang, atau ketuk{' '}
            <strong className="text-[var(--text-primary)]">Perbesar QR</strong> di perangkat lawan.
          </p>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              void handlePhotoSelected(e.target.files?.[0]);
              e.target.value = '';
            }}
          />

          <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2">
            {!errorMsg ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="w-full sm:w-auto"
                onClick={() =>
                  setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
                }
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Ganti Kamera
              </Button>
            ) : null}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="w-full sm:w-auto"
              onClick={() => fileInputRef.current?.click()}
            >
              <ImagePlus className="w-3.5 h-3.5" />
              Pilih Foto QR
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="col-span-2 sm:col-span-1 w-full sm:w-auto"
              onClick={() => onOpenChange(false)}
            >
              Tutup
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
