import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { FinoraDatabase } from '@/db/database';
import {
  applyRestore,
  exportBackupJson,
  inspectBackupContent,
} from '@/services/backupService';
import { initializeApp } from '@/services/bootstrapService';
import {
  createDebt,
  deleteDebt,
  listDebtPayments,
  listDebts,
  recordDebtPayment,
} from '@/services/debtService';
import { listAccounts } from '@/services/accountService';

describe('Debt & Receivable Integration (FinoraDB v3)', () => {
  const databases: FinoraDatabase[] = [];

  function createTestDb() {
    const db = new FinoraDatabase(`finora_debts_${Math.random().toString(36).slice(2)}`);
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

  it('tracks debt installments, settles automatically, syncs to account balance, and round-trips through backup/restore', async () => {
    const db = createTestDb();
    await initializeApp('2026-11-29', db, { seedDemoOnFirstRun: false });

    const created = await createDebt(
      {
        personName: 'Budi',
        direction: 'payable',
        totalAmount: 500_000,
        dueDate: '2026-11-25',
        note: 'Pinjaman darurat',
      },
      db
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const list1 = await listDebts('2026-11-29', db);
    expect(list1.ok).toBe(true);
    if (!list1.ok) return;
    expect(list1.data.summary.totalPayableRemaining).toBe(500_000);
    expect(list1.data.summary.overdueCount).toBe(1);

    // Partial payment synced to acc-sys-cash (creates expense transaction 200.000)
    const pay1 = await recordDebtPayment(
      {
        debtId: created.data.id,
        amount: 200_000,
        date: '2026-11-29',
        syncToAccount: true,
        accountId: 'acc-sys-cash',
        note: 'Cicilan 1',
      },
      db
    );
    expect(pay1.ok).toBe(true);
    if (!pay1.ok) return;
    expect(pay1.data.debt.status).toBe('open');
    expect(pay1.data.debt.paidAmount).toBe(200_000);
    expect(pay1.data.transaction?.type).toBe('expense');

    const accAfter1 = await listAccounts({}, db);
    expect(accAfter1.ok).toBe(true);
    if (!accAfter1.ok) return;
    expect(accAfter1.data.find((a) => a.id === 'acc-sys-cash')?.currentBalance).toBe(-200_000);

    // Export backup and restore into a fresh v3 DB
    const exp = await exportBackupJson(db);
    expect(exp.ok).toBe(true);
    if (!exp.ok) return;

    const db2 = createTestDb();
    await initializeApp('2026-11-29', db2, { seedDemoOnFirstRun: false });
    const inspected = await inspectBackupContent(
      exp.data.jsonText,
      { name: exp.data.filename, size: exp.data.jsonText.length },
      db2
    );
    expect(inspected.ok).toBe(true);
    if (!inspected.ok) return;

    const restored = await applyRestore(
      inspected.data.envelope,
      { mode: 'replace', confirmationText: 'TIMPA' },
      db2
    );
    expect(restored.ok).toBe(true);

    const paymentsInDb2 = await listDebtPayments(created.data.id, db2);
    expect(paymentsInDb2.ok).toBe(true);
    if (!paymentsInDb2.ok) return;
    expect(paymentsInDb2.data).toHaveLength(1);

    // Final payment settles debt
    const pay2 = await recordDebtPayment(
      {
        debtId: created.data.id,
        amount: 300_000,
        date: '2026-11-29',
        syncToAccount: false,
        accountId: null,
        note: 'Pelunasan',
      },
      db
    );
    expect(pay2.ok).toBe(true);
    if (!pay2.ok) return;
    expect(pay2.data.debt.status).toBe('settled');

    const del = await deleteDebt(created.data.id, db);
    expect(del.ok).toBe(true);
    const paymentsAfterDel = await listDebtPayments(created.data.id, db);
    expect(paymentsAfterDel.ok && paymentsAfterDel.data.length === 0).toBe(true);
  });
});
