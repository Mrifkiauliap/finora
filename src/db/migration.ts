import {
  buildDefaultAccounts,
  buildLegacyExtraAccount,
  mapLegacyPaymentMethodToAccountId,
} from './seed';
import type {
  AccountRecord,
  BackupPayloadV1,
  BackupPayloadV2,
  RecurringTransactionRecord,
  TransactionRecord,
} from './types';

/**
 * Mengonversi payload Backup v1 (tanpa tabel accounts / accountId) menjadi Backup v2
 * secara deterministik tanpa menghilangkan atau mengubah histori transaksi lama.
 */
export function migrateBackupPayloadV1ToV2(
  payload: BackupPayloadV1,
  nowIso: string = new Date().toISOString()
): BackupPayloadV2 {
  const accounts: AccountRecord[] = buildDefaultAccounts(nowIso);
  const existingAccountIds = new Set(accounts.map((a) => a.id));

  let needsCredit = false;
  let needsOther = false;

  const transactions: TransactionRecord[] = payload.transactions.map((tx) => {
    const accountId = mapLegacyPaymentMethodToAccountId(tx.paymentMethod);
    if (accountId === 'acc-sys-credit') needsCredit = true;
    if (accountId === 'acc-sys-other') needsOther = true;
    return {
      ...tx,
      accountId,
    };
  });

  const recurringTransactions: RecurringTransactionRecord[] =
    payload.recurringTransactions.map((rule) => {
      const accountId = mapLegacyPaymentMethodToAccountId(rule.paymentMethod);
      if (accountId === 'acc-sys-credit') needsCredit = true;
      if (accountId === 'acc-sys-other') needsOther = true;
      return {
        ...rule,
        accountId,
      };
    });

  if (needsCredit && !existingAccountIds.has('acc-sys-credit')) {
    accounts.push(buildLegacyExtraAccount('acc-sys-credit', nowIso));
    existingAccountIds.add('acc-sys-credit');
  }

  if (needsOther && !existingAccountIds.has('acc-sys-other')) {
    accounts.push(buildLegacyExtraAccount('acc-sys-other', nowIso));
    existingAccountIds.add('acc-sys-other');
  }

  const appSettings = payload.appSettings.map((s) => ({
    ...s,
    schemaMetaVersion: 2,
  }));

  return {
    accounts,
    accountTransfers: [],
    transactions,
    categories: payload.categories,
    budgets: payload.budgets,
    financialGoals: payload.financialGoals,
    goalContributions: payload.goalContributions,
    recurringTransactions,
    appSettings,
  };
}
