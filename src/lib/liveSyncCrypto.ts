import {
  isEncryptedChunkEnvelope,
  isEncryptedEnvelope,
  normalizeRoomCode,
  type EncryptedChunkEnvelope,
  type EncryptedEnvelope,
  type LiveSyncWireMessage,
} from '@/domain/liveSyncProtocol';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

const PBKDF2_ITERATIONS = 100_000;
const TOPIC_SALT = new TextEncoder().encode('finora-live-v3-topic-salt-2026');
const AES_KEY_SALT = new TextEncoder().encode('finora-live-v3-aes256-salt-2026');

async function derivePbkdf2Bits(secret: string, salt: Uint8Array<ArrayBuffer>): Promise<ArrayBuffer> {
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  return globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    256
  );
}

/**
 * Derives an opaque deterministic pub/sub topic from the room code via PBKDF2 (100k iterations).
 * The raw room code is never sent to the relay server.
 */
export async function deriveRoomTopic(roomCode: string): Promise<string> {
  const normalized = normalizeRoomCode(roomCode);
  if (!normalized) {
    throw new Error('Kode sesi tidak valid.');
  }
  const bits = await derivePbkdf2Bits(normalized, TOPIC_SALT);
  return `finora/live/v3/${bytesToHex(new Uint8Array(bits)).slice(0, 32)}`;
}

/**
 * Derives an AES-256-GCM key via PBKDF2-HMAC-SHA256 (100k iterations) to encrypt every payload end-to-end.
 */
export async function deriveRoomAesKey(roomCode: string): Promise<CryptoKey> {
  const normalized = normalizeRoomCode(roomCode);
  if (!normalized) {
    throw new Error('Kode sesi tidak valid.');
  }
  const keyBits = await derivePbkdf2Bits(normalized, AES_KEY_SALT);
  return globalThis.crypto.subtle.importKey(
    'raw',
    keyBits,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptWireMessage(
  message: LiveSyncWireMessage,
  key: CryptoKey
): Promise<EncryptedEnvelope> {
  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(iv);
  const plaintext = new TextEncoder().encode(JSON.stringify(message));
  const cipherBuffer = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    plaintext
  );
  return {
    v: 1,
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(cipherBuffer)),
  };
}

export async function decryptWireMessage(
  raw: unknown,
  key: CryptoKey
): Promise<LiveSyncWireMessage | null> {
  if (!isEncryptedEnvelope(raw)) return null;
  try {
    const iv = base64ToBytes(raw.iv);
    const ct = base64ToBytes(raw.ct);
    const plainBuffer = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      ct
    );
    const text = new TextDecoder().decode(plainBuffer);
    const parsed = JSON.parse(text) as LiveSyncWireMessage;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.type !== 'string') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function encryptWireToFrames(
  message: LiveSyncWireMessage,
  key: CryptoKey,
  maxChunkChars = 24_000
): Promise<string[]> {
  const envelope = await encryptWireMessage(message, key);
  if (envelope.ct.length <= maxChunkChars) {
    return [JSON.stringify(envelope)];
  }

  const tid = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const total = Math.ceil(envelope.ct.length / maxChunkChars);
  const frames: string[] = [];
  for (let i = 0; i < total; i++) {
    const chunk: EncryptedChunkEnvelope = {
      v: 2,
      tid,
      iv: envelope.iv,
      i,
      n: total,
      d: envelope.ct.slice(i * maxChunkChars, (i + 1) * maxChunkChars),
    };
    frames.push(JSON.stringify(chunk));
  }
  return frames;
}

interface PendingTransfer {
  iv: string;
  total: number;
  parts: Array<string | undefined>;
  receivedCount: number;
  createdAt: number;
}

export class EncryptedFrameReassembler {
  private pending = new Map<string, PendingTransfer>();

  public async ingest(rawText: string, key: CryptoKey): Promise<LiveSyncWireMessage | null> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return null;
    }

    if (isEncryptedEnvelope(parsed)) {
      return decryptWireMessage(parsed, key);
    }

    if (!isEncryptedChunkEnvelope(parsed)) {
      return null;
    }

    this.pruneExpired();

    let entry = this.pending.get(parsed.tid);
    if (!entry) {
      entry = {
        iv: parsed.iv,
        total: parsed.n,
        parts: new Array<string | undefined>(parsed.n),
        receivedCount: 0,
        createdAt: Date.now(),
      };
      this.pending.set(parsed.tid, entry);
    }

    if (entry.parts[parsed.i] === undefined) {
      entry.parts[parsed.i] = parsed.d;
      entry.receivedCount += 1;
    }

    if (entry.receivedCount < entry.total) {
      return null;
    }

    this.pending.delete(parsed.tid);
    const fullCiphertext = entry.parts.join('');
    return decryptWireMessage({ v: 1, iv: entry.iv, ct: fullCiphertext }, key);
  }

  public clear() {
    this.pending.clear();
  }

  private pruneExpired() {
    const now = Date.now();
    for (const [tid, entry] of this.pending.entries()) {
      if (now - entry.createdAt > 30_000) {
        this.pending.delete(tid);
      }
    }
  }
}
