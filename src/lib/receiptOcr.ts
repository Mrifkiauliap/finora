import { reconstructSpatialReceiptLines, type OcrTextBox } from '@/domain/receiptParser';

const MAX_RECEIPT_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB
const ORT_WASM_PATHS = '/ocr/ort/';
const DET_MODEL_URL = '/ocr/models/PP-OCRv6_tiny_det.ort';
const REC_MODEL_URL = '/ocr/models/PP-OCRv6_tiny_rec.ort';
const DICT_URL = '/ocr/models/ppocrv6_tiny_dict.txt';

export interface ReceiptOcrProgress {
  stage: string;
  pct: number;
}

export interface ReceiptOcrOutput {
  rawText: string;
  spatialLines: string[];
  confidence: number;
  durationMs: number;
  engineLabel: string;
}

interface PaddleServiceLike {
  initialize: () => Promise<void>;
  isInitialized: () => boolean;
  recognize: (
    image: HTMLCanvasElement,
    options?: { flatten?: false }
  ) => Promise<{
    text: string;
    confidence: number;
    lines: Array<Array<{ text: string; box: number[][]; confidence: number }>>;
  }>;
  destroy: () => Promise<void>;
}

let cachedServicePromise: Promise<{ service: PaddleServiceLike; providerLabel: string }> | null =
  null;

function validateImageBlob(file: Blob): void {
  if (!file.type || !file.type.startsWith('image/')) {
    throw new Error('Berkas harus berupa gambar (JPG, PNG, atau WebP).');
  }
  if (file.size === 0) {
    throw new Error('Berkas gambar kosong atau rusak.');
  }
  if (file.size > MAX_RECEIPT_IMAGE_BYTES) {
    throw new Error('Ukuran gambar melebihi batas 15 MB.');
  }
}

async function decodeImageSource(
  file: Blob
): Promise<{ source: CanvasImageSource; width: number; height: number; cleanup: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement if imageOrientation option isn't supported
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal membaca gambar struk.'));
      el.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

/**
 * Draws the receipt image onto an RGB canvas with optional quarter-turn rotation
 * and gentle contrast stretching for washed-out thermal receipts.
 * Note: dark-mode screenshots are intentionally NOT inverted because PP-OCRv6
 * reads light-on-dark text natively with higher accuracy.
 */
export async function prepareReceiptCanvas(
  file: Blob,
  rotationDeg: 0 | 90 | 180 | 270 = 0
): Promise<HTMLCanvasElement> {
  const { source, width, height, cleanup } = await decodeImageSource(file);
  try {
    const isRotatedQuarter = rotationDeg === 90 || rotationDeg === 270;
    const baseW = isRotatedQuarter ? height : width;
    const baseH = isRotatedQuarter ? width : height;
    const longest = Math.max(baseW, baseH);

    let scale = 1;
    if (longest > 1600) {
      scale = 1600 / longest;
    } else if (longest < 640 && longest > 0) {
      scale = Math.min(960 / longest, 2.5);
    }

    const targetW = Math.max(1, Math.round(baseW * scale));
    const targetH = Math.max(1, Math.round(baseH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Browser tidak mendukung pemrosesan Canvas.');
    }

    ctx.save();
    ctx.translate(targetW / 2, targetH / 2);
    ctx.rotate((rotationDeg * Math.PI) / 180);
    const drawW = Math.round(width * scale);
    const drawH = Math.round(height * scale);
    ctx.drawImage(source, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();

    // Apply gentle contrast stretch only on low-contrast washed-out thermal photos
    const imageData = ctx.getImageData(0, 0, targetW, targetH);
    const pixels = imageData.data;
    const stride = Math.max(4, Math.floor(pixels.length / 4 / 8000) * 4);

    let sum = 0;
    let sumSq = 0;
    let count = 0;
    for (let i = 0; i < pixels.length; i += stride) {
      const lum = 0.299 * (pixels[i] ?? 0) + 0.587 * (pixels[i + 1] ?? 0) + 0.114 * (pixels[i + 2] ?? 0);
      sum += lum;
      sumSq += lum * lum;
      count += 1;
    }

    if (count > 0) {
      const mean = sum / count;
      const variance = Math.max(0, sumSq / count - mean * mean);
      const stdDev = Math.sqrt(variance);
      // Only enhance light, faded thermal paper (avoid altering dark-mode screenshots)
      if (mean > 155 && stdDev > 8 && stdDev < 46) {
        const gain = Math.min(1.55, 58 / stdDev);
        for (let i = 0; i < pixels.length; i += 4) {
          pixels[i] = clampByte((pixels[i]! - mean) * gain + mean);
          pixels[i + 1] = clampByte((pixels[i + 1]! - mean) * gain + mean);
          pixels[i + 2] = clampByte((pixels[i + 2]! - mean) * gain + mean);
        }
        ctx.putImageData(imageData, 0, 0);
      }
    }

    return canvas;
  } finally {
    cleanup();
  }
}

function clampByte(value: number): number {
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

async function fetchLocalArrayBuffer(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url, { referrerPolicy: 'no-referrer' });
  if (!res.ok) {
    throw new Error(`Gagal memuat aset OCR lokal (${url}, HTTP ${res.status}).`);
  }
  return res.arrayBuffer();
}

async function getOrInitPaddleService(
  onProgress?: (p: ReceiptOcrProgress) => void
): Promise<{ service: PaddleServiceLike; providerLabel: string }> {
  if (cachedServicePromise) {
    return cachedServicePromise;
  }

  cachedServicePromise = (async () => {
    onProgress?.({ stage: 'Memuat mesin PaddleOCR lokal...', pct: 15 });

    const [ort, paddleMod] = await Promise.all([
      import('onnxruntime-web'),
      import('ppu-paddle-ocr/web'),
    ]);

    // Always force self-hosted same-origin WASM assets (zero external CDN requests)
    ort.env.wasm.wasmPaths = ORT_WASM_PATHS;
    ort.env.wasm.simd = true;
    ort.env.wasm.numThreads =
      typeof window !== 'undefined' && window.crossOriginIsolated ? 2 : 1;

    const hasWebGpu = await paddleMod.isWebGpuAvailable().catch(() => false);
    const executionProviders: string[] = hasWebGpu ? ['webgpu', 'wasm'] : ['wasm'];
    const providerLabel = hasWebGpu ? 'PP-OCRv6 (WebGPU)' : 'PP-OCRv6 (WASM)';

    onProgress?.({ stage: 'Memuat model PP-OCRv6 lokal (~6 MB)...', pct: 35 });

    const [detBuffer, recBuffer, dictBuffer] = await Promise.all([
      fetchLocalArrayBuffer(DET_MODEL_URL),
      fetchLocalArrayBuffer(REC_MODEL_URL),
      fetchLocalArrayBuffer(DICT_URL),
    ]);

    onProgress?.({ stage: 'Menginisialisasi sesi OCR...', pct: 55 });

    const service = new paddleMod.PaddleOcrService({
      model: {
        detection: detBuffer,
        recognition: recBuffer,
        charactersDictionary: dictBuffer,
      },
      processing: {
        engine: 'canvas-native',
      },
      recognition: {
        strategy: 'per-line',
        minimumConfidence: 0.4,
        charactersDictionary: [],
      },
      session: {
        executionProviders,
      },
    }) as unknown as PaddleServiceLike;

    await service.initialize();
    return { service, providerLabel };
  })();

  try {
    return await cachedServicePromise;
  } catch (err) {
    cachedServicePromise = null;
    throw err;
  }
}

export async function recognizeReceiptImage(
  file: Blob,
  options?: {
    rotationDeg?: 0 | 90 | 180 | 270;
    onProgress?: (p: ReceiptOcrProgress) => void;
  }
): Promise<ReceiptOcrOutput> {
  validateImageBlob(file);
  const start = performance.now();
  const onProgress = options?.onProgress;

  onProgress?.({ stage: 'Menyiapkan gambar struk...', pct: 8 });
  const canvas = await prepareReceiptCanvas(file, options?.rotationDeg ?? 0);

  const { service, providerLabel } = await getOrInitPaddleService(onProgress);

  onProgress?.({ stage: 'Mendeteksi & membaca teks struk...', pct: 75 });
  const result = await service.recognize(canvas);

  const boxes: OcrTextBox[] = [];
  for (const row of result.lines ?? []) {
    for (const item of row) {
      if (item.text.trim()) {
        boxes.push({
          text: item.text,
          confidence: item.confidence,
          box: item.box,
        });
      }
    }
  }

  const spatialLines = reconstructSpatialReceiptLines(boxes);
  const rawText =
    spatialLines.length > 0 ? spatialLines.join('\n') : (result.text ?? '').trim();

  onProgress?.({ stage: 'Menganalisis data transaksi...', pct: 95 });

  return {
    rawText,
    spatialLines,
    confidence: Number.isFinite(result.confidence) ? result.confidence : 0,
    durationMs: Math.round(performance.now() - start),
    engineLabel: providerLabel,
  };
}
