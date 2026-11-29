import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { FinoraDatabase } from '@/db/database';
import { initializeApp } from '@/services/bootstrapService';
import {
  listAccounts,
  reconcileAccountBalance,
} from '@/services/accountService';

describe('Account Reconciliation Integration (fake-indexeddb)', () => {
  const databases: FinoraDatabase[] = [];

  function createTestDb() {
    const db = new FinoraDatabase(`finora_reconcile_${Math.random().toString(36).slice(2)}`);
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

  it('creates an income or expense adjustment transaction matching real balance diff and treats 0 diff as no-op', async () => {
    const db = createTestDb();
    await initializeApp('2026-11-29', db, { seedDemoOnFirstRun: false });

    // 1. Reconcile acc-sys-cash (balance 0) -> actual 150.000 (surplus income +150.000)
    const upRes = await reconcileAccountBalance(
      {
        accountId: 'acc-sys-cash',
        actualBalance: 150_000,
        date: '2026-11-29',
        note: 'Uang tunai terselip',
      },
      db
    );
    expect(upRes.ok).toBe(true);
    if (!upRes.ok) return;
    expect(upRes.data.adjusted).toBe(true);
    expect(upRes.data.diff).toBe(150_000);
    expect(upRes.data.transaction?.type).toBe('income');
    expect(upRes.data.transaction?.amount).toBe(150_000);

    // 2. Reconcile same balance -> no-op
    const noopRes = await reconcileAccountBalance(
      {
        accountId: 'acc-sys-cash',
        actualBalance: 150_000,
        date: '2026-11-29',
      },
      db
    );
    expect(noopRes.ok).toBe(true);
    if (!noopRes.ok) return;
    expect(noopRes.data.adjusted).toBe(false);
    expect(noopRes.data.diff).toBe(0);
    expect(noopRes.data.transaction).toBeNull();

    // 3. Reconcile down to 120.000 -> expense adjustment 30.000
    const downRes = await reconcileAccountBalance(
      {
        accountId: 'acc-sys-cash',
        actualBalance: 120_000,
        date: '2026-11-29',
      },
      db
    );
    expect(downRes.ok).toBe(true);
    if (!downRes.ok) return;
    expect(downRes.data.adjusted).toBe(true);
    expect(downRes.data.diff).toBe(-30_000);
    expect(downRes.data.transaction?.type).toBe('expense');
    expect(downRes.data.transaction?.amount).toBe(30_000);

    const accountsRes = await listAccounts({ includeArchived: true }, db);
    expect(accountsRes.ok).toBe(true);
    if (!accountsRes.ok) return;
    const cashAcc = accountsRes.data.find((a) => a.id === 'acc-sys-cash');
    expect(cashAcc?.currentBalance).toBe(120_000);
  });
});
