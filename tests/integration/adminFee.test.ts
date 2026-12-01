import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { FinoraDatabase } from '@/db/database';
import { listAccounts } from '@/services/accountService';
import { initializeApp } from '@/services/bootstrapService';
import { createExpenseWithOptionalAdminFee } from '@/services/transactionService';

describe('Expense Transfer with Optional Admin Fee (fake-indexeddb)', () => {
  const databases: FinoraDatabase[] = [];

  function createTestDb() {
    const db = new FinoraDatabase(`finora_admin_fee_${Math.random().toString(36).slice(2)}`);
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

  it('creates both the main expense and a separate Tagihan & Utilitas admin fee transaction atomically', async () => {
    const db = createTestDb();
    await initializeApp('2026-12-02', db, { seedDemoOnFirstRun: false });

    const res = await createExpenseWithOptionalAdminFee(
      {
        type: 'expense',
        amount: 100_000,
        categoryId: 'cat-sys-shopping',
        accountId: 'acc-sys-bank',
        date: '2026-12-02',
        note: 'Beli barang',
        paymentMethod: 'bank_transfer',
        adminFee: 2_500,
      },
      db
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.data.transaction.amount).toBe(100_000);
    expect(res.data.adminFeeTransaction).not.toBeNull();
    expect(res.data.adminFeeTransaction?.amount).toBe(2_500);
    expect(res.data.adminFeeTransaction?.categoryId).toBe('cat-sys-bills');
    expect(res.data.adminFeeTransaction?.note).toBe('Biaya admin transfer (Beli barang)');

    const accountsRes = await listAccounts({ includeArchived: true }, db);
    expect(accountsRes.ok).toBe(true);
    if (!accountsRes.ok) return;
    const bank = accountsRes.data.find((a) => a.id === 'acc-sys-bank');
    expect(bank?.currentBalance).toBe(-102_500);
  });

  it('creates only the main transaction when adminFee is 0', async () => {
    const db = createTestDb();
    await initializeApp('2026-12-02', db, { seedDemoOnFirstRun: false });

    const res = await createExpenseWithOptionalAdminFee(
      {
        type: 'expense',
        amount: 50_000,
        categoryId: 'cat-sys-food',
        accountId: 'acc-sys-bank',
        date: '2026-12-02',
        note: 'BI-FAST gratis',
        paymentMethod: 'bank_transfer',
        adminFee: 0,
      },
      db
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.adminFeeTransaction).toBeNull();
  });
});
