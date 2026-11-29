import { describe, expect, it } from 'vitest';
import {
  generatePinSalt,
  hashPin,
  isValidPinFormat,
  verifyPin,
} from '@/lib/pinCrypto';

describe('pinCrypto helpers', () => {
  it('validates 4 to 6 numeric digit PINs only', () => {
    expect(isValidPinFormat('1234')).toBe(true);
    expect(isValidPinFormat('12345')).toBe(true);
    expect(isValidPinFormat('098765')).toBe(true);

    expect(isValidPinFormat('123')).toBe(false);
    expect(isValidPinFormat('1234567')).toBe(false);
    expect(isValidPinFormat('12ab')).toBe(false);
    expect(isValidPinFormat('')).toBe(false);
  });

  it('generates 32-char hex salts and verifies hashed PINs accurately', async () => {
    const salt = generatePinSalt();
    expect(salt).toMatch(/^[a-f0-9]{32}$/);

    const digest = await hashPin('2580', salt);
    expect(digest).toMatch(/^[a-f0-9]{64}$/);

    expect(await verifyPin('2580', salt, digest)).toBe(true);
    expect(await verifyPin('2581', salt, digest)).toBe(false);
    expect(await verifyPin('258', salt, digest)).toBe(false);
    expect(await verifyPin('2580', `${salt}0`, digest)).toBe(false);
  });
});
