import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { FinoraDatabase } from '@/db/database';
import { initializeApp } from '@/services/bootstrapService';
import {
  repairDataIntegrity,
  runDataIntegrityCheck,
} from '@/services/integrityService';
import {
  bulkDeleteTransactions,
  bulkUpdateTransactionsAccount,
  bulkUpdateTransactionsCategory,
  createTransaction,
} from '@/services/transactionService';

describe('Bulk Transaction Actions & Data Integrity Service (fake-indexeddb)', () => {
  const databases: FinoraDatabase[] = [];

  function createTestDb() {
    const db = new FinoraDatabase(`finora_v14_${Math.random().toString(36).slice(2)}`);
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

  it('bulk updates account/category and rejects mixed-type category change', async () => {
    const db = createTestDb();
    await initializeApp('2026-12-02', db, { seedDemoOnFirstRun: false });

    const exp1 = await createTransaction(
      {
        type: 'expense',
        amount: 25_000,
        categoryId: 'cat-sys-food',
        accountId: 'acc-sys-cash',
        date: '2026-12-02',
        note: 'Makan siang',
        paymentMethod: 'cash',
      },
      db
    );
    const exp2 = await createTransaction(
      {
        type: 'expense',
        amount: 40_000,
        categoryId: 'cat-sys-food',
        accountId: 'acc-sys-cash',
        date: '2026-12-02',
        note: 'Kopi',
        paymentMethod: 'cash',
      },
      db
    );
    const inc1 = await createTransaction(
      {
        type: 'income',
        amount: 500_000,
        categoryId: 'cat-sys-salary',
        accountId: 'acc-sys-bank',
        date: '2026-12-02',
        note: 'Bonus kecil',
        paymentMethod: 'bank_transfer',
      },
      db
    );

    expect(exp1.ok && exp2.ok && inc1.ok).toBe(true);
    if (!exp1.ok || !exp2.ok || !inc1.ok) return;

    const moveAccRes = await bulkUpdateTransactionsAccount(
      [exp1.data.id, exp2.data.id],
      'acc-sys-bank',
      db
    );
    expect(moveAccRes.ok).toBe(true);
    if (moveAccRes.ok) {
      expect(moveAccRes.data.updatedCount).toBe(2);
    }

    const mixedCatRes = await bulkUpdateTransactionsCategory(
      [exp1.data.id, inc1.data.id],
      'cat-sys-bills',
      db
    );
    expect(mixedCatRes.ok).toBe(false);

    const sameTypeCatRes = await bulkUpdateTransactionsCategory(
      [exp1.data.id, exp2.data.id],
      'cat-sys-bills',
      db
    );
    expect(sameTypeCatRes.ok).toBe(true);

    const refreshedExp1 = await db.transactions.get(exp1.data.id);
    expect(refreshedExp1?.accountId).toBe('acc-sys-bank');
    expect(refreshedExp1?.categoryId).toBe('cat-sys-bills');

    const delRes = await bulkDeleteTransactions([exp1.data.id, exp2.data.id], db);
    expect(delRes.ok).toBe(true);
    if (delRes.ok) {
      expect(delRes.data.deletedCount).toBe(2);
    }
    expect(await db.transactions.count()).toBe(1);
  });

  it('detects and repairs orphaned references, goal sums, and debt statuses', async () => {
    const db = createTestDb();
    await initializeApp('2026-12-02', db, { seedDemoOnFirstRun: false });

    await db.transactions.add({
      id: 'tx-orphan-1',
      type: 'expense',
      amount: 15_000,
      categoryId: 'cat-missing-id',
      accountId: 'acc-missing-id',
      date: '2026-12-02',
      note: 'Transaksi yatim',
      paymentMethod: 'cash',
      recurringRuleId: null,
      recurringOccurrenceDate: null,
      createdAt: '2026-12-02T00:00:00.000Z',
      updatedAt: '2026-12-02T00:00:00.000Z',
    });

    await db.financialGoals.add({
      id: 'goal-mismatch-1',
      name: 'Dana Darurat',
      targetAmount: 1_000_000,
      currentAmount: 999_999,
      deadline: null,
      status: 'active',
      icon: 'target',
      color: '#10B981',
      note: '',
      createdAt: '2026-12-02T00:00:00.000Z',
      updatedAt: '2026-12-02T00:00:00.000Z',
    });
    await db.goalContributions.add({
      id: 'gc-1',
      goalId: 'goal-mismatch-1',
      amount: 250_000,
      date: '2026-12-02',
      note: 'Setoran 1',
      createdAt: '2026-12-02T00:00:00.000Z',
    });

    await db.debts.add({
      id: 'debt-mismatch-1',
      personName: 'Budi',
      direction: 'payable',
      totalAmount: 500_000,
      paidAmount: 0,
      dueDate: null,
      status: 'open',
      note: '',
      createdAt: '2026-12-02T00:00:00.000Z',
      updatedAt: '2026-12-02T00:00:00.000Z',
    });
    await db.debtPayments.add({
      id: 'dp-1',
      debtId: 'debt-mismatch-1',
      amount: 500_000,
      date: '2026-12-02',
      accountId: null,
      transactionId: null,
      note: 'Lunas',
      createdAt: '2026-12-02T00:00:00.000Z',
    });

    const checkBefore = await runDataIntegrityCheck(db);
    expect(checkBefore.ok).toBe(true);
    if (!checkBefore.ok) return;
    expect(checkBefore.data.issues.length).toBeGreaterThanOrEqual(4);
    expect(checkBefore.data.fixableCount).toBe(checkBefore.data.issues.length);

    const repairRes = await repairDataIntegrity(db);
    expect(repairRes.ok).toBe(true);
    if (repairRes.ok) {
      expect(repairRes.data.repairedCount).toBeGreaterThanOrEqual(3);
    }

    const checkAfter = await runDataIntegrityCheck(db);
    expect(checkAfter.ok).toBe(true);
    if (!checkAfter.ok) return;
    expect(checkAfter.data.issues).toHaveLength(0);

    const fixedTx = await db.transactions.get('tx-orphan-1');
    expect(fixedTx?.accountId).toBe('acc-sys-cash');
    expect(fixedTx?.categoryId).toBe('cat-sys-other-expense');

    const fixedGoal = await db.financialGoals.get('goal-mismatch-1');
    expect(fixedGoal?.currentAmount).toBe(250_000);

    const fixedDebt = await db.debts.get('debt-mismatch-1');
    expect(fixedDebt?.paidAmount).toBe(500_000);
    expect(fixedDebt?.status).toBe('settled');
  });
});
