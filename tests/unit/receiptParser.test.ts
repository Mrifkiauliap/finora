import { describe, expect, it } from 'vitest';
import {
  parseIndonesianReceiptAmount,
  parseReceiptText,
  reconstructSpatialReceiptLines,
  type ReceiptAccountOption,
  type ReceiptCategoryOption,
} from '@/domain/receiptParser';

const MOCK_ACCOUNTS: ReceiptAccountOption[] = [
  { id: 'acc-cash', name: 'Tunai', provider: 'Kas Tunai', type: 'cash' },
  { id: 'acc-bsi', name: 'BSI', provider: 'Bank Syariah Indonesia', type: 'bank' },
  { id: 'acc-mandiri', name: 'Mandiri', provider: 'Bank Mandiri', type: 'bank' },
  { id: 'acc-gopay', name: 'GoPay', provider: 'GoPay', type: 'e_wallet' },
  { id: 'acc-jago', name: 'Bank Jago', provider: 'Bank Jago', type: 'bank' },
];

const MOCK_CATEGORIES: ReceiptCategoryOption[] = [
  { id: 'cat-sys-food', name: 'Makanan & Minuman', type: 'expense' },
  { id: 'cat-sys-shopping', name: 'Belanja', type: 'expense' },
  { id: 'cat-sys-bills', name: 'Tagihan & Utilitas', type: 'expense' },
  { id: 'cat-sys-transport', name: 'Transportasi', type: 'expense' },
  { id: 'cat-sys-health', name: 'Kesehatan', type: 'expense' },
  { id: 'cat-sys-salary', name: 'Gaji', type: 'income' },
];

describe('parseIndonesianReceiptAmount', () => {
  it('parses IDR currency strings with dots, commas, decimals, and OCR typos', () => {
    expect(parseIndonesianReceiptAmount('Rp 45.000')).toBe(45000);
    expect(parseIndonesianReceiptAmount('IDR 1.250.000,00')).toBe(1250000);
    expect(parseIndonesianReceiptAmount('Rp 5O.00O')).toBe(50000);
    expect(parseIndonesianReceiptAmount('15.500,-')).toBe(15500);
    expect(parseIndonesianReceiptAmount('2.500')).toBe(2500);
  });

  it('rejects phone numbers, long reference IDs, and values above MAX_IDR_AMOUNT', () => {
    expect(parseIndonesianReceiptAmount('0895346200506')).toBeNull();
    expect(parseIndonesianReceiptAmount('6281234567890')).toBeNull();
    expect(parseIndonesianReceiptAmount('20261222123456')).toBeNull();
    expect(parseIndonesianReceiptAmount('9.999.999.999.999')).toBeNull();
    expect(parseIndonesianReceiptAmount('0')).toBeNull();
  });
});

describe('reconstructSpatialReceiptLines', () => {
  it('merges 2-column thermal receipt boxes into single horizontal lines', () => {
    const lines = reconstructSpatialReceiptLines([
      { text: 'INDOMARET', box: [[20, 10], [180, 10], [180, 34], [20, 34]] },
      { text: 'Rp 12.000', box: [[280, 62], [380, 62], [380, 82], [280, 82]] },
      { text: 'INDOMIE GORENG', box: [[20, 60], [180, 60], [180, 80], [20, 80]] },
      { text: 'TOTAL', box: [[20, 110], [90, 110], [90, 132], [20, 132]] },
      { text: 'Rp 48.500', box: [[280, 112], [380, 112], [380, 134], [280, 134]] },
    ]);

    expect(lines).toEqual([
      'INDOMARET',
      'INDOMIE GORENG   Rp 12.000',
      'TOTAL   Rp 48.500',
    ]);
  });
});

describe('parseReceiptText — Indonesian receipts & screenshots', () => {
  it('parses an Indomaret 2-column thermal receipt accurately', () => {
    const text = [
      'INDOMARET POINT',
      'Jl. Jend. Sudirman No. 12',
      '22/12/2026  13:05 WIB',
      'INDOMIE GORENG 2x   7.000',
      'TEH PUCUK HARUM   4.000',
      'HARGA JUAL   11.000',
      'DISKON   1.000',
      'TOTAL   10.000',
      'TUNAI   20.000',
      'KEMBALI   10.000',
      'ANDA HEMAT   1.000',
    ].join('\n');

    const res = parseReceiptText(text, {
      accounts: MOCK_ACCOUNTS,
      categories: MOCK_CATEGORIES,
    });

    expect(res.type).toBe('expense');
    expect(res.amount).toBe(10000);
    expect(res.adminFee).toBeNull();
    expect(res.date).toBe('2026-12-22');
    expect(res.suggestedPaymentMethod).toBe('cash');
    expect(res.suggestedAccountId).toBe('acc-cash');
    expect(res.suggestedCategoryId).toBe('cat-sys-shopping');
    expect(res.merchant).toContain('INDOMARET');
    expect(res.detectedItems.length).toBeGreaterThanOrEqual(1);
  });

  it('handles stacked mobile banking BI-FAST screenshot without double-counting admin fee', () => {
    const text = [
      'Transaksi Berhasil',
      'BSI Mobile',
      '22 Des 2026 14.22 WIB',
      'Penerima',
      'Budi Santoso',
      'Nominal Transfer',
      'Rp 100.000',
      'Biaya Admin',
      'Rp 2.500',
      'Total Transaksi',
      'Rp 102.500',
    ].join('\n');

    const res = parseReceiptText(text, {
      accounts: MOCK_ACCOUNTS,
      categories: MOCK_CATEGORIES,
    });

    expect(res.type).toBe('expense');
    expect(res.amount).toBe(100000);
    expect(res.adminFee).toBe(2500);
    expect(res.date).toBe('2026-12-22');
    expect(res.merchant).toBe('Budi Santoso');
    expect(res.suggestedPaymentMethod).toBe('bank_transfer');
    expect(res.suggestedAccountId).toBe('acc-bsi');
  });

  it('handles GoPay QRIS dark screenshot, ignores NMID and WIB dot time', () => {
    const text = [
      'GoPay',
      'Pembayaran QRIS Berhasil',
      'NMID: ID1024338899001',
      'Merchant:',
      'Warkop Kopi Kenangan',
      '22 Des 2026 • 13.15 WIB',
      'Total Pembayaran',
      'Rp 38.500',
    ].join('\n');

    const res = parseReceiptText(text, {
      accounts: MOCK_ACCOUNTS,
      categories: MOCK_CATEGORIES,
    });

    expect(res.type).toBe('expense');
    expect(res.amount).toBe(38500);
    expect(res.adminFee).toBeNull();
    expect(res.date).toBe('2026-12-22');
    expect(res.merchant).toBe('Warkop Kopi Kenangan');
    expect(res.suggestedPaymentMethod).toBe('e_wallet');
    expect(res.suggestedAccountId).toBe('acc-gopay');
    expect(res.suggestedCategoryId).toBe('cat-sys-food');
  });

  it('prevents double-counting service fee on marketplace all-in total', () => {
    const text = [
      'Shopee',
      'Rincian Pembayaran',
      'Subtotal Produk   Rp 55.000',
      'Ongkos Kirim   Rp 8.000',
      'Biaya Layanan   Rp 1.000',
      'Total Pembayaran   Rp 64.000',
      '15/12/2026',
    ].join('\n');

    const res = parseReceiptText(text, {
      accounts: MOCK_ACCOUNTS,
      categories: MOCK_CATEGORIES,
    });

    expect(res.amount).toBe(64000);
    expect(res.adminFee).toBeNull();
    expect(res.suggestedCategoryId).toBe('cat-sys-shopping');
  });

  it('classifies PLN electricity token receipt into Tagihan & Utilitas', () => {
    const text = [
      'Pembelian Token PLN Berhasil',
      'ID Pelanggan: 541234567890',
      'Stroom/Token: 1234-5678-9012-3456-7890',
      'Nominal   Rp 100.000',
      'Biaya Admin   Rp 2.500',
      'Total Tagihan   Rp 102.500',
      '10 Nov 2026',
    ].join('\n');

    const res = parseReceiptText(text, {
      accounts: MOCK_ACCOUNTS,
      categories: MOCK_CATEGORIES,
    });

    expect(res.amount).toBe(100000);
    expect(res.adminFee).toBe(2500);
    expect(res.date).toBe('2026-11-10');
    expect(res.suggestedCategoryId).toBe('cat-sys-bills');
  });

  it('detects incoming transfer as income and rejects invalid calendar dates', () => {
    const text = [
      'Transfer Masuk',
      'Bank Jago',
      'Gaji Bulanan',
      '31/02/2026',
      'Nominal   Rp 5.500.000',
    ].join('\n');

    const res = parseReceiptText(text, {
      accounts: MOCK_ACCOUNTS,
      categories: MOCK_CATEGORIES,
    });

    expect(res.type).toBe('income');
    expect(res.amount).toBe(5500000);
    expect(res.adminFee).toBeNull();
    expect(res.date).toBeNull();
    expect(res.suggestedAccountId).toBe('acc-jago');
    expect(res.suggestedCategoryId).toBe('cat-sys-salary');
  });
});
