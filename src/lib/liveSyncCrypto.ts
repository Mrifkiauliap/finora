import {
  isEncryptedEnvelope,
  normalizeRoomCode,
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

async function sha256Bytes(text: string): Promise<Uint8Array<ArrayBuffer>> {
  const encoded = new TextEncoder().encode(text);
  const hashBuffer = await globalThis.crypto.subtle.digest('SHA-256', encoded);
  return new Uint8Array(hashBuffer);
}

/**
 * Derives an opaque deterministic PeerJS host ID from the room code.
 * The raw room code is never sent to the signaling server.
 */
export async function deriveHostPeerId(roomCode: string): Promise<string> {
  const normalized = normalizeRoomCode(roomCode);
  if (!normalized) {
    throw new Error('Kode sesi tidak valid.');
  }
  const digest = await sha256Bytes(`finora-live-peer-v1:${normalized}`);
  return `finora-h-${bytesToHex(digest).slice(0, 24)}`;
}

/**
 * Derives an AES-256-GCM key used to encrypt every WebRTC DataChannel payload end-to-end.
 */
export async function deriveRoomAesKey(roomCode: string): Promise<CryptoKey> {
  const normalized = normalizeRoomCode(roomCode);
  if (!normalized) {
    throw new Error('Kode sesi tidak valid.');
  }
  const keyBytes = await sha256Bytes(`finora-live-e2e-v1:${normalized}`);
  return globalThis.crypto.subtle.importKey(
    'raw',
    keyBytes,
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
