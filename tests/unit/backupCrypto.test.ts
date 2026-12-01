import { describe, expect, it } from 'vitest';
import {
  decryptBackupText,
  encryptBackupText,
  isEncryptedBackupEnvelope,
} from '@/lib/backupCrypto';

describe('backupCrypto (AES-256-GCM + PBKDF2)', () => {
  it('encrypts and decrypts a backup JSON payload round-trip', async () => {
    const sampleJson = JSON.stringify({
      appName: 'Finora',
      backupFormatVersion: 2,
      payload: { note: 'Rahasia keuangan lokal' },
    });

    const encrypted = await encryptBackupText(sampleJson, 'sandiKuat123');
    expect(isEncryptedBackupEnvelope(encrypted)).toBe(true);

    const parsed = JSON.parse(encrypted) as Record<string, unknown>;
    expect(parsed.algorithm).toBe('AES-256-GCM');
    expect(parsed.kdf).toBe('PBKDF2-SHA256');
    expect(encrypted).not.toContain('Rahasia keuangan lokal');

    const decrypted = await decryptBackupText(encrypted, 'sandiKuat123');
    expect(decrypted).toBe(sampleJson);
  });

  it('rejects decryption when the passphrase is wrong', async () => {
    const encrypted = await encryptBackupText('{"test":1}', 'kataSandiBenar');
    await expect(decryptBackupText(encrypted, 'kataSandiSalah')).rejects.toThrow(
      /Kata sandi salah/i
    );
  });

  it('rejects encryption when passphrase is shorter than 6 characters', async () => {
    await expect(encryptBackupText('{"test":1}', '12345')).rejects.toThrow(/minimal 6/i);
  });

  it('detects plain JSON or invalid text as non-encrypted envelope', () => {
    expect(
      isEncryptedBackupEnvelope(
        JSON.stringify({ appName: 'Finora', backupFormatVersion: 2, payload: {} })
      )
    ).toBe(false);
    expect(isEncryptedBackupEnvelope('not-json')).toBe(false);
  });
});
