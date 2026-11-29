import { describe, expect, it } from 'vitest';
import {
  autoDetectColumnMapping,
  detectCsvDelimiter,
  parseCsvText,
  parseFlexibleDate,
  parseFlexibleIdrAmount,
  parseTransactionTypeCell,
} from '@/domain/csvParser';

describe('csvParser domain helpers', () => {
  it('detects comma vs semicolon delimiters and parses RFC-4180 CSV with BOM', () => {
    const csv =
      '\uFEFF"Tanggal";"Tipe";"Akun";"Kategori";"Catatan";"Nominal (IDR)"\r\n' +
      '"2026-11-29";"Pengeluaran";"BSI";"Makanan & Minuman";"Kopi, ""Susu""";"25.000"\r\n';

    expect(detectCsvDelimiter(csv)).toBe(';');
    const parsed = parseCsvText(csv);
    expect(parsed.delimiter).toBe(';');
    expect(parsed.headers).toEqual([
      'Tanggal',
      'Tipe',
      'Akun',
      'Kategori',
      'Catatan',
      'Nominal (IDR)',
    ]);
    expect(parsed.rows[0]).toEqual([
      '2026-11-29',
      'Pengeluaran',
      'BSI',
      'Makanan & Minuman',
      'Kopi, "Susu"',
      '25.000',
    ]);

    const mapping = autoDetectColumnMapping(parsed.headers);
    expect(mapping.dateCol).toBe(0);
    expect(mapping.typeCol).toBe(1);
    expect(mapping.accountCol).toBe(2);
    expect(mapping.categoryCol).toBe(3);
    expect(mapping.noteCol).toBe(4);
    expect(mapping.amountCol).toBe(5);
  });

  it('parses flexible Indonesian and ISO dates, IDR amounts, and transaction types', () => {
    expect(parseFlexibleDate('2026-11-29')).toBe('2026-11-29');
    expect(parseFlexibleDate('29/11/2026')).toBe('2026-11-29');
    expect(parseFlexibleDate('29-11-2026')).toBe('2026-11-29');
    expect(parseFlexibleDate('31/02/2026')).toBeNull();

    expect(parseFlexibleIdrAmount('Rp 150.000')).toEqual({
      amount: 150_000,
      isNegative: false,
    });
    expect(parseFlexibleIdrAmount('-25.000,00')).toEqual({
      amount: 25_000,
      isNegative: true,
    });
    expect(parseFlexibleIdrAmount('0')).toBeNull();

    expect(parseTransactionTypeCell('Pemasukan', false)).toBe('income');
    expect(parseTransactionTypeCell('Pengeluaran', false)).toBe('expense');
    expect(parseTransactionTypeCell('', true)).toBe('expense');
  });
});
