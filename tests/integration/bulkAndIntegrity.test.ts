import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { FinoraDatabase } from '@/db/database';
import { initializeApp } from '@/services/bootstrapService';
import {
  repairDataIntegrity,
  runDataIntegrityCheck,
} from '@/services/integrityService';
import { clearTransactionsOnly } from '@/services/settingsService';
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

  it('clearTransactionsOnly deletes transactions without removing bills, debts, categories, budgets, goals, or accounts', async () => {
    const db = createTestDb();
    await initializeApp('2026-12-02', db, { seedDemoOnFirstRun: false });

    const txRes = await createTransaction(
      {
        type: 'expense',
        amount: 55_000,
        categoryId: 'cat-sys-food',
        accountId: 'acc-sys-cash',
        date: '2026-12-02',
        note: 'Makan malam',
        paymentMethod: 'cash',
      },
      db
    );
    expect(txRes.ok).toBe(true);
    if (!txRes.ok) return;

    await db.accountTransfers.add({
      id: 'tr-keep-1',
      fromAccountId: 'acc-sys-bank',
      toAccountId: 'acc-sys-cash',
      amount: 100_000,
      adminFee: 0,
      date: '2026-12-02',
      note: 'Tarik tunai',
      createdAt: '2026-12-02T00:00:00.000Z',
      updatedAt: '2026-12-02T00:00:00.000Z',
    });

    await db.recurringTransactions.add({
      id: 'rec-keep-1',
      type: 'expense',
      amount: 350_000,
      categoryId: 'cat-sys-bills',
      accountId: 'acc-sys-bank',
      paymentMethod: 'bank_transfer',
      note: 'Internet bulanan',
      frequency: 'monthly',
      interval: 1,
      anchorDay: 1,
      startDate: '2026-12-01',
      endDate: null,
      nextRunDate: '2027-01-01',
      isActive: true,
      lastGeneratedDate: '2026-12-01',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    });

    await db.debts.add({
      id: 'debt-keep-1',
      personName: 'Rina',
      direction: 'payable',
      totalAmount: 200_000,
      paidAmount: 55_000,
      dueDate: '2026-12-20',
      status: 'open',
      note: 'Patungan',
      createdAt: '2026-12-02T00:00:00.000Z',
      updatedAt: '2026-12-02T00:00:00.000Z',
    });
    await db.debtPayments.add({
      id: 'dp-keep-1',
      debtId: 'debt-keep-1',
      amount: 55_000,
      date: '2026-12-02',
      accountId: 'acc-sys-cash',
      transactionId: txRes.data.id,
      note: 'Cicilan 1',
      createdAt: '2026-12-02T00:00:00.000Z',
    });

    await db.budgets.add({
      id: 'bdg-keep-1',
      categoryId: 'cat-sys-food',
      month: '2026-12',
      limitAmount: 1_500_000,
      warningThresholdPct: 80,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    });

    await db.financialGoals.add({
      id: 'goal-keep-1',
      name: 'Dana Darurat',
      targetAmount: 5_000_000,
      currentAmount: 500_000,
      deadline: null,
      status: 'active',
      icon: 'target',
      color: '#10B981',
      note: '',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    });
    await db.goalContributions.add({
      id: 'gc-keep-1',
      goalId: 'goal-keep-1',
      amount: 500_000,
      date: '2026-12-01',
      note: 'Awal',
      createdAt: '2026-12-01T00:00:00.000Z',
    });

    const accountsBefore = await db.accounts.count();
    const categoriesBefore = await db.categories.count();

    // Reject wrong keyword
    const wrongRes = await clearTransactionsOnly('HAPUS', { includeTransfers: false }, db);
    expect(wrongRes.ok).toBe(false);
    expect(await db.transactions.count()).toBe(1);

    // Clear transactions only (keep transfers)
    const clearRes = await clearTransactionsOnly(
      'HAPUS TRANSAKSI',
      { includeTransfers: false },
      db
    );
    expect(clearRes.ok).toBe(true);
    if (clearRes.ok) {
      expect(clearRes.data.deletedTransactions).toBe(1);
      expect(clearRes.data.deletedTransfers).toBe(0);
    }

    expect(await db.transactions.count()).toBe(0);
    expect(await db.accountTransfers.count()).toBe(1);
    expect(await db.accounts.count()).toBe(accountsBefore);
    expect(await db.categories.count()).toBe(categoriesBefore);
    expect(await db.recurringTransactions.count()).toBe(1);
    expect(await db.debts.count()).toBe(1);
    expect(await db.debtPayments.count()).toBe(1);
    expect(await db.budgets.count()).toBe(1);
    expect(await db.financialGoals.count()).toBe(1);
    expect(await db.goalContributions.count()).toBe(1);

    // Debt payment keeps history intact with transactionId cleanly detached
    const dp = await db.debtPayments.get('dp-keep-1');
    expect(dp?.transactionId).toBeNull();

    // Optional includeTransfers clears transfers as well
    const clearWithTrRes = await clearTransactionsOnly(
      'HAPUS TRANSAKSI',
      { includeTransfers: true },
      db
    );
    expect(clearWithTrRes.ok).toBe(true);
    if (clearWithTrRes.ok) {
      expect(clearWithTrRes.data.deletedTransfers).toBe(1);
    }
    expect(await db.accountTransfers.count()).toBe(0);

    const integrityAfter = await runDataIntegrityCheck(db);
    expect(integrityAfter.ok).toBe(true);
    if (integrityAfter.ok) {
      expect(integrityAfter.data.issues).toHaveLength(0);
    }
  });
});
