export interface P2PSignalData {
  type: 'offer' | 'answer';
  sdp: string;
}

export const P2P_CHUNK_SIZE = 16_000;

export type P2PWireMessage =
  | { kind: 'META'; totalChunks: number; totalBytes: number; filename: string }
  | { kind: 'CHUNK'; index: number; data: string }
  | { kind: 'END'; totalChunks: number };

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(encoded: string): Uint8Array<ArrayBuffer> {
  const padded = encoded
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(encoded.length / 4) * 4, '=');
  const binary = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function compressDeflateRaw(
  input: Uint8Array<ArrayBuffer>
): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new CompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  const writePromise = writer.write(input).then(() => writer.close());
  const readBufferPromise = new Response(stream.readable).arrayBuffer();
  const [, buffer] = await Promise.all([writePromise, readBufferPromise]);
  return new Uint8Array(buffer);
}

async function decompressDeflateRaw(
  input: Uint8Array<ArrayBuffer>
): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new DecompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  const writePromise = writer.write(input).then(() => writer.close());
  const readBufferPromise = new Response(stream.readable).arrayBuffer();
  const [, buffer] = await Promise.all([writePromise, readBufferPromise]);
  return new Uint8Array(buffer);
}

function toArrayBufferUint8(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(new ArrayBuffer(bytes.byteLength));
  copy.set(bytes);
  return copy;
}

/**
 * Mengodekan SDP Offer/Answer WebRTC menjadi kode singkat berprefiks FNR1: (terkompresi)
 * atau FNR0: (fallback tanpa CompressionStream) untuk QR Code atau copy-paste.
 */
export async function encodeSignalPayload(data: P2PSignalData): Promise<string> {
  const compactJson = JSON.stringify({
    t: data.type === 'offer' ? 'o' : 'a',
    s: data.sdp,
  });
  const rawBytes = toArrayBufferUint8(new TextEncoder().encode(compactJson));

  if (typeof CompressionStream !== 'undefined') {
    try {
      const compressed = await compressDeflateRaw(rawBytes);
      return `FNR1:${toBase64Url(compressed)}`;
    } catch {
      // Fallback ke FNR0 jika CompressionStream('deflate-raw') tidak didukung browser
    }
  }

  return `FNR0:${toBase64Url(rawBytes)}`;
}

/**
 * Mendekode kode Offer/Answer (FNR1: / FNR0:) kembali menjadi SDP WebRTC tervalidasi.
 */
export async function decodeSignalPayload(
  rawCode: string
): Promise<{ ok: true; data: P2PSignalData } | { ok: false; error: string }> {
  const code = rawCode.trim();
  if (!code) {
    return { ok: false, error: 'Kode koneksi tidak boleh kosong.' };
  }

  let jsonText = '';
  try {
    if (code.startsWith('FNR1:')) {
      if (typeof DecompressionStream === 'undefined') {
        return {
          ok: false,
          error: 'Browser ini tidak mendukung dekompresi kode FNR1.',
        };
      }
      const compressed = fromBase64Url(code.slice(5));
      const decompressed = await decompressDeflateRaw(compressed);
      jsonText = new TextDecoder().decode(decompressed);
    } else if (code.startsWith('FNR0:')) {
      const rawBytes = fromBase64Url(code.slice(5));
      jsonText = new TextDecoder().decode(rawBytes);
    } else {
      return {
        ok: false,
        error: 'Format kode sinkronisasi Finora tidak dikenali (harus berawalan FNR1: atau FNR0:).',
      };
    }
  } catch {
    return {
      ok: false,
      error: 'Kode koneksi rusak atau terpotong. Pastikan seluruh kode tersalin dengan lengkap.',
    };
  }

  try {
    const parsed: unknown = JSON.parse(jsonText);
    if (typeof parsed !== 'object' || parsed === null) {
      return { ok: false, error: 'Struktur kode koneksi tidak valid.' };
    }
    const rec = parsed as Record<string, unknown>;
    if ((rec.t !== 'o' && rec.t !== 'a') || typeof rec.s !== 'string' || !rec.s.includes('v=0')) {
      return { ok: false, error: 'Data SDP WebRTC di dalam kode tidak valid.' };
    }
    return {
      ok: true,
      data: {
        type: rec.t === 'o' ? 'offer' : 'answer',
        sdp: rec.s,
      },
    };
  } catch {
    return { ok: false, error: 'Isi kode koneksi bukan format JSON yang valid.' };
  }
}

export function splitTextIntoChunks(
  text: string,
  chunkSize: number = P2P_CHUNK_SIZE
): string[] {
  if (chunkSize <= 0) {
    throw new Error('chunkSize harus lebih dari 0.');
  }
  if (text.length === 0) return [''];
  const chunks: string[] = [];
  for (let i = 0; i < text.length; i += chunkSize) {
    chunks.push(text.slice(i, i + chunkSize));
  }
  return chunks;
}
