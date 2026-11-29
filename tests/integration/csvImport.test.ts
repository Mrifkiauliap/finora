import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { FinoraDatabase } from '@/db/database';
import { autoDetectColumnMapping, parseCsvText } from '@/domain/csvParser';
import { initializeApp } from '@/services/bootstrapService';
import { buildCsvImportPreview, commitCsvImport } from '@/services/importService';
import { queryTransactions } from '@/services/transactionService';

describe('CSV Import Integration (fake-indexeddb)', () => {
  const databases: FinoraDatabase[] = [];

  function createTestDb() {
    const db = new FinoraDatabase(`finora_csv_import_${Math.random().toString(36).slice(2)}`);
    databases.push(db);
    return db;
  }

  afterEach(async () => {
    while (databases.length > 0) {
      const db = databases.pop()!;
      db.close();
      await db.delete();
    }
  });

  it('previews, imports valid CSV rows atomically, and flags duplicates on re-import', async () => {
    const db = createTestDb();
    await initializeApp('2026-11-29', db, { seedDemoOnFirstRun: false });

    const csv =
      '\uFEFF"Tanggal","Tipe","Akun","Kategori","Metode Pembayaran","Catatan","Nominal (IDR)"\r\n' +
      '"2026-11-28","Pengeluaran","Tunai","Makanan & Minuman","Tunai","Bakso siang","25000"\r\n' +
      '"29/11/2026","Pemasukan","Rekening Bank","Gaji","Transfer Bank","Gaji Nov","5000000"\r\n' +
      '"tanggal-rusak","Pengeluaran","Tunai","Makanan & Minuman","Tunai","Invalid","10000"\r\n';

    const parsed = parseCsvText(csv);
    const mapping = autoDetectColumnMapping(parsed.headers);

    const preview1 = await buildCsvImportPreview(
      {
        rows: parsed.rows,
        mapping,
        defaultAccountId: 'acc-sys-cash',
        defaultExpenseCategoryId: 'cat-sys-exp-other',
        defaultIncomeCategoryId: 'cat-sys-inc-other',
      },
      db
    );
    expect(preview1.ok).toBe(true);
    if (!preview1.ok) return;
    expect(preview1.data.validCount).toBe(2);
    expect(preview1.data.invalidCount).toBe(1);
    expect(preview1.data.duplicateCount).toBe(0);

    const commit1 = await commitCsvImport(preview1.data.items, { skipDuplicates: true }, db);
    expect(commit1.ok).toBe(true);
    if (!commit1.ok) return;
    expect(commit1.data.importedCount).toBe(2);

    const txRes = await queryTransactions({}, db);
    expect(txRes.ok).toBe(true);
    if (!txRes.ok) return;
    expect(txRes.data.totalCount).toBe(2);

    // Re-run preview on same CSV -> the 2 valid rows should now be flagged as duplicates
    const preview2 = await buildCsvImportPreview(
      {
        rows: parsed.rows,
        mapping,
        defaultAccountId: 'acc-sys-cash',
        defaultExpenseCategoryId: 'cat-sys-exp-other',
        defaultIncomeCategoryId: 'cat-sys-inc-other',
      },
      db
    );
    expect(preview2.ok).toBe(true);
    if (!preview2.ok) return;
    expect(preview2.data.duplicateCount).toBe(2);
  });
});
