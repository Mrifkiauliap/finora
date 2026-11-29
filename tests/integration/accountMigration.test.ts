import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { FinoraDatabase } from '@/db/database';
import { buildDefaultAppSettings, buildSystemCategories } from '@/db/seed';
import type { BackupPayloadV1 } from '@/db/types';
import { canonicalStringify, computeSha256Hex } from '@/domain/canonicalJson';
import {
  createAccount,
  createAccountTransfer,
  deleteAccountWithStrategy,
  listAccounts,
  setAccountArchived,
} from '@/services/accountService';
import { applyRestore, inspectBackupContent } from '@/services/backupService';
import { initializeApp } from '@/services/bootstrapService';
import { createTransaction } from '@/services/transactionService';

const createdDbNames: string[] = [];

afterEach(async () => {
  while (createdDbNames.length > 0) {
    const name = createdDbNames.pop();
    if (name) {
      await Dexie.delete(name);
    }
  }
});

describe('Multi-Account Migration & Operations (FinoraDB v1 -> v2)', () => {
  it('upgrades existing v1 IndexedDB to v2 and maps legacy transactions/recurring by paymentMethod', async () => {
    const dbName = `FinoraUpgradeV1ToV2_${Date.now()}`;
    createdDbNames.push(dbName);
    const nowIso = '2026-11-01T00:00:00.000Z';

    const v1Db = new Dexie(dbName);
    v1Db.version(1).stores({
      transactions:
        'id, type, categoryId, date, [type+date], [categoryId+date], recurringRuleId, [recurringRuleId+recurringOccurrenceDate], createdAt',
      categories:
        'id, type, name, isSystem, isArchived, sortOrder, [type+isArchived]',
      budgets: 'id, categoryId, month, &[categoryId+month]',
      financialGoals: 'id, status, deadline, createdAt',
      goalContributions: 'id, goalId, date, [goalId+date], createdAt',
      recurringTransactions:
        'id, type, categoryId, isActive, nextRunDate, [isActive+nextRunDate]',
      appSettings: 'id',
    });

    await v1Db.open();
    await v1Db.table('appSettings').put({
      ...buildDefaultAppSettings(nowIso),
      schemaMetaVersion: 1,
    });
    await v1Db.table('categories').bulkPut(buildSystemCategories(nowIso));
    await v1Db.table('transactions').bulkAdd([
      {
        id: '00000000-0000-4000-8000-000000000001',
        type: 'income',
        amount: 7_000_000,
        categoryId: 'cat-sys-salary',
        date: '2026-11-01',
        note: 'Gaji lama',
        paymentMethod: 'bank_transfer',
        recurringRuleId: null,
        recurringOccurrenceDate: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: '00000000-0000-4000-8000-000000000002',
        type: 'expense',
        amount: 150_000,
        categoryId: 'cat-sys-food',
        date: '2026-11-02',
        note: 'Jajan QRIS',
        paymentMethod: 'e_wallet',
        recurringRuleId: null,
        recurringOccurrenceDate: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: '00000000-0000-4000-8000-000000000003',
        type: 'expense',
        amount: 500_000,
        categoryId: 'cat-sys-shopping',
        date: '2026-11-03',
        note: 'Cicilan KK',
        paymentMethod: 'credit_card',
        recurringRuleId: null,
        recurringOccurrenceDate: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ]);
    await v1Db.table('recurringTransactions').add({
      id: '00000000-0000-4000-8000-000000000099',
      type: 'expense',
      amount: 300_000,
      categoryId: 'cat-sys-bills',
      note: 'Internet lama',
      paymentMethod: 'cash',
      frequency: 'monthly',
      interval: 1,
      anchorDay: 5,
      startDate: '2026-11-05',
      endDate: null,
      nextRunDate: '2026-12-05',
      lastGeneratedDate: '2026-11-05',
      isActive: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    v1Db.close();

    // Open with v2 FinoraDatabase
    const v2Db = new FinoraDatabase(dbName);
    await v2Db.open();

    const tx1 = await v2Db.transactions.get('00000000-0000-4000-8000-000000000001');
    const tx2 = await v2Db.transactions.get('00000000-0000-4000-8000-000000000002');
    const tx3 = await v2Db.transactions.get('00000000-0000-4000-8000-000000000003');
    const rec = await v2Db.recurringTransactions.get('00000000-0000-4000-8000-000000000099');
    const settings = await v2Db.appSettings.get('default');

    expect(tx1?.accountId).toBe('acc-sys-bank');
    expect(tx2?.accountId).toBe('acc-sys-ewallet');
    expect(tx3?.accountId).toBe('acc-sys-credit');
    expect(rec?.accountId).toBe('acc-sys-cash');
    expect(settings?.schemaMetaVersion).toBe(2);

    const accList = await listAccounts({ includeArchived: true }, v2Db);
    expect(accList.ok).toBe(true);
    if (accList.ok) {
      const bank = accList.data.find((a) => a.id === 'acc-sys-bank');
      const ewallet = accList.data.find((a) => a.id === 'acc-sys-ewallet');
      const credit = accList.data.find((a) => a.id === 'acc-sys-credit');
      expect(bank?.currentBalance).toBe(7_000_000);
      expect(ewallet?.currentBalance).toBe(-150_000);
      expect(credit?.currentBalance).toBe(-500_000);
    }

    v2Db.close();
  });

  it('migrates legacy Backup JSON v1 payload cleanly during inspect & restore', async () => {
    const dbName = `FinoraBackupV1Migrate_${Date.now()}`;
    createdDbNames.push(dbName);
    const nowIso = '2026-11-10T00:00:00.000Z';

    const testDb = new FinoraDatabase(dbName);
    await initializeApp('2026-11-27', testDb);

    const v1Payload: BackupPayloadV1 = {
      transactions: [
        {
          id: '00000000-0000-4000-8000-000000000101',
          type: 'income',
          amount: 4_000_000,
          categoryId: 'cat-sys-salary',
          date: '2026-11-10',
          note: 'Transfer masuk v1',
          paymentMethod: 'bank_transfer',
          recurringRuleId: null,
          recurringOccurrenceDate: null,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      ],
      categories: buildSystemCategories(nowIso),
      budgets: [],
      financialGoals: [],
      goalContributions: [],
      recurringTransactions: [],
      appSettings: [
        {
          ...buildDefaultAppSettings(nowIso),
          schemaMetaVersion: 1,
        },
      ],
    };

    const sha256 = await computeSha256Hex(canonicalStringify(v1Payload));
    const v1EnvelopeText = JSON.stringify({
      appName: 'Finora',
      backupFormatVersion: 1,
      dbSchemaVersion: 1,
      exportedAt: nowIso,
      checksum: { algorithm: 'SHA-256', value: sha256 },
      payload: v1Payload,
    });

    const inspectRes = await inspectBackupContent(
      v1EnvelopeText,
      { name: 'finora-v1.json', size: v1EnvelopeText.length },
      testDb
    );
    expect(inspectRes.ok).toBe(true);
    if (!inspectRes.ok) return;

    expect(inspectRes.data.migratedFromV1).toBe(true);
    expect(inspectRes.data.counts.accounts).toBe(3);

    const restoreRes = await applyRestore(
      inspectRes.data.envelope,
      { mode: 'replace', confirmationText: 'TIMPA' },
      testDb
    );
    expect(restoreRes.ok).toBe(true);

    const restoredTx = await testDb.transactions.get('00000000-0000-4000-8000-000000000101');
    expect(restoredTx?.accountId).toBe('acc-sys-bank');
    testDb.close();
  });

  it('supports account CRUD, transfers, and safe reassign-delete', async () => {
    const dbName = `FinoraAccountsOps_${Date.now()}`;
    createdDbNames.push(dbName);
    const testDb = new FinoraDatabase(dbName);
    await initializeApp('2026-11-27', testDb);

    const bsi = await createAccount(
      {
        name: 'BSI',
        type: 'bank',
        provider: 'Bank Syariah Indonesia',
        initialBalance: 5_000_000,
        icon: 'landmark',
        color: '#10B981',
        note: '',
      },
      testDb
    );
    const gopay = await createAccount(
      {
        name: 'GoPay',
        type: 'e_wallet',
        provider: 'GoPay',
        initialBalance: 100_000,
        icon: 'smartphone',
        color: '#22C55E',
        note: '',
      },
      testDb
    );
    expect(bsi.ok && gopay.ok).toBe(true);
    if (!bsi.ok || !gopay.ok) return;

    const dup = await createAccount(
      {
        name: ' bsi ',
        type: 'bank',
        provider: '',
        initialBalance: 0,
        icon: 'landmark',
        color: '#10B981',
        note: '',
      },
      testDb
    );
    expect(dup.ok).toBe(false);

    const tr = await createAccountTransfer(
      {
        fromAccountId: bsi.data.id,
        toAccountId: gopay.data.id,
        amount: 500_000,
        adminFee: 2_500,
        date: '2026-11-27',
        note: 'Top up GoPay',
      },
      testDb
    );
    expect(tr.ok).toBe(true);

    const tempWallet = await createAccount(
      {
        name: 'Dompet Sementara',
        type: 'cash',
        provider: '',
        initialBalance: 0,
        icon: 'wallet',
        color: '#38BDF8',
        note: '',
      },
      testDb
    );
    expect(tempWallet.ok).toBe(true);
    if (!tempWallet.ok) return;

    await createTransaction(
      {
        type: 'expense',
        amount: 25_000,
        categoryId: 'cat-sys-food',
        accountId: tempWallet.data.id,
        date: '2026-11-27',
        note: 'Parkir',
        paymentMethod: 'cash',
      },
      testDb
    );

    // Direct delete blocked while referenced
    expect(
      (await deleteAccountWithStrategy(tempWallet.data.id, { mode: 'direct' }, testDb)).ok
    ).toBe(false);

    // Reassign to GoPay and delete
    const reassigned = await deleteAccountWithStrategy(
      tempWallet.data.id,
      { mode: 'reassign', targetAccountId: gopay.data.id },
      testDb
    );
    expect(reassigned.ok).toBe(true);

    const listed = await listAccounts({ includeArchived: false }, testDb);
    expect(listed.ok).toBe(true);
    if (listed.ok) {
      const bsiView = listed.data.find((a) => a.id === bsi.data.id);
      const gopayView = listed.data.find((a) => a.id === gopay.data.id);
      expect(bsiView?.currentBalance).toBe(4_497_500);
      expect(gopayView?.currentBalance).toBe(575_000);
    }

    // Cannot archive if only 1 active account remains
    for (const acc of (listed.ok ? listed.data : []).slice(0, -1)) {
      const res = await setAccountArchived(acc.id, true, testDb);
      expect(res.ok).toBe(true);
    }
    const remaining = await listAccounts({ includeArchived: false }, testDb);
    if (remaining.ok && remaining.data[0]) {
      const lastArchive = await setAccountArchived(remaining.data[0].id, true, testDb);
      expect(lastArchive.ok).toBe(false);
    }

    testDb.close();
  });
});
