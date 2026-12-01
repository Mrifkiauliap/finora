const PBKDF2_ITERATIONS = 210_000;
const SALT_BYTE_LENGTH = 16;
const IV_BYTE_LENGTH = 12;
const MIN_PASSPHRASE_LENGTH = 6;

export interface EncryptedBackupEnvelope {
  appName: 'Finora';
  encrypted: true;
  version: 1;
  algorithm: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
  exportedAt: string;
}

function getSubtleCrypto(): SubtleCrypto {
  if (typeof globalThis.crypto === 'undefined' || !globalThis.crypto.subtle) {
    throw new Error('Enkripsi Web Crypto API membutuhkan konteks aman (HTTPS atau localhost).');
  }
  return globalThis.crypto.subtle;
}

function uint8ToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToUint8(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(base64, 'base64'));
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number,
  usage: KeyUsage[]
): Promise<CryptoKey> {
  const subtle = getSubtleCrypto();
  const encoder = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    usage
  );
}

export function isEncryptedBackupEnvelope(rawText: string): boolean {
  try {
    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    return (
      typeof parsed === 'object' &&
      parsed !== null &&
      parsed.appName === 'Finora' &&
      parsed.encrypted === true &&
      parsed.algorithm === 'AES-256-GCM' &&
      typeof parsed.salt === 'string' &&
      parsed.salt.length > 0 &&
      typeof parsed.iv === 'string' &&
      parsed.iv.length > 0 &&
      typeof parsed.ciphertext === 'string' &&
      parsed.ciphertext.length > 0
    );
  } catch {
    return false;
  }
}

export async function encryptBackupText(plainJson: string, passphrase: string): Promise<string> {
  if (passphrase.trim().length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(`Kata sandi cadangan minimal ${MIN_PASSPHRASE_LENGTH} karakter.`);
  }

  const subtle = getSubtleCrypto();
  const salt = new Uint8Array(SALT_BYTE_LENGTH);
  const iv = new Uint8Array(IV_BYTE_LENGTH);
  globalThis.crypto.getRandomValues(salt);
  globalThis.crypto.getRandomValues(iv);

  const key = await deriveAesKey(passphrase, salt, PBKDF2_ITERATIONS, ['encrypt']);
  const encoded = new TextEncoder().encode(plainJson);
  const encryptedBuffer = await subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    encoded
  );

  const envelope: EncryptedBackupEnvelope = {
    appName: 'Finora',
    encrypted: true,
    version: 1,
    algorithm: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    salt: uint8ToBase64(salt),
    iv: uint8ToBase64(iv),
    ciphertext: uint8ToBase64(new Uint8Array(encryptedBuffer)),
    exportedAt: new Date().toISOString(),
  };

  return JSON.stringify(envelope, null, 2);
}

export async function decryptBackupText(rawText: string, passphrase: string): Promise<string> {
  if (!passphrase) {
    throw new Error('Masukkan kata sandi untuk membuka cadangan terenkripsi.');
  }

  let parsed: Partial<EncryptedBackupEnvelope>;
  try {
    parsed = JSON.parse(rawText) as Partial<EncryptedBackupEnvelope>;
  } catch {
    throw new Error('Berkas cadangan terenkripsi bukan JSON yang valid.');
  }

  if (
    parsed.appName !== 'Finora' ||
    parsed.encrypted !== true ||
    parsed.algorithm !== 'AES-256-GCM' ||
    typeof parsed.salt !== 'string' ||
    typeof parsed.iv !== 'string' ||
    typeof parsed.ciphertext !== 'string'
  ) {
    throw new Error('Format cadangan terenkripsi Finora tidak dikenali.');
  }

  const iterations =
    typeof parsed.iterations === 'number' && Number.isFinite(parsed.iterations) && parsed.iterations >= 10_000
      ? parsed.iterations
      : PBKDF2_ITERATIONS;

  try {
    const subtle = getSubtleCrypto();
    const salt = base64ToUint8(parsed.salt);
    const iv = base64ToUint8(parsed.iv);
    const ciphertext = base64ToUint8(parsed.ciphertext);

    const key = await deriveAesKey(passphrase, salt, iterations, ['decrypt']);
    const decryptedBuffer = await subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      key,
      toArrayBuffer(ciphertext)
    );

    return new TextDecoder().decode(decryptedBuffer);
  } catch {
    throw new Error('Kata sandi salah atau file cadangan terenkripsi rusak.');
  }
}
