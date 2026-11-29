import Dexie, { type Table } from 'dexie';
import { APP_CONFIG } from '@/config/app';
import {
  buildDefaultAccounts,
  buildLegacyExtraAccount,
  mapLegacyPaymentMethodToAccountId,
} from './seed';
import type {
  AccountRecord,
  AccountTransferRecord,
  AppSettingsRecord,
  BudgetRecord,
  CategoryRecord,
  DebtPaymentRecord,
  DebtRecord,
  FinancialGoalRecord,
  GoalContributionRecord,
  PaymentMethod,
  RecurringTransactionRecord,
  TransactionRecord,
} from './types';

export const CURRENT_DB_SCHEMA_VERSION: number = APP_CONFIG.dbSchemaVersion;

export class FinoraDatabase extends Dexie {
  accounts!: Table<AccountRecord, string>;
  accountTransfers!: Table<AccountTransferRecord, string>;
  transactions!: Table<TransactionRecord, string>;
  categories!: Table<CategoryRecord, string>;
  budgets!: Table<BudgetRecord, string>;
  financialGoals!: Table<FinancialGoalRecord, string>;
  goalContributions!: Table<GoalContributionRecord, string>;
  recurringTransactions!: Table<RecurringTransactionRecord, string>;
  debts!: Table<DebtRecord, string>;
  debtPayments!: Table<DebtPaymentRecord, string>;
  appSettings!: Table<AppSettingsRecord, string>;

  constructor(name: string = APP_CONFIG.dbName) {
    super(name);

    this.version(1).stores({
      transactions:
        'id, type, categoryId, date, [type+date], [categoryId+date], recurringRuleId, [recurringRuleId+recurringOccurrenceDate], createdAt',
      categories:
        'id, type, name, isSystem, isArchived, sortOrder, [type+isArchived]',
      budgets:
        'id, categoryId, month, &[categoryId+month]',
      financialGoals:
        'id, status, deadline, createdAt',
      goalContributions:
        'id, goalId, date, [goalId+date], createdAt',
      recurringTransactions:
        'id, type, categoryId, isActive, nextRunDate, [isActive+nextRunDate]',
      appSettings:
        'id',
    });

    this.version(2)
      .stores({
        accounts:
          'id, type, name, isSystem, isArchived, sortOrder, [type+isArchived]',
        accountTransfers:
          'id, fromAccountId, toAccountId, date, createdAt',
        transactions:
          'id, type, categoryId, accountId, date, [type+date], [categoryId+date], [accountId+date], recurringRuleId, [recurringRuleId+recurringOccurrenceDate], createdAt',
        categories:
          'id, type, name, isSystem, isArchived, sortOrder, [type+isArchived]',
        budgets:
          'id, categoryId, month, &[categoryId+month]',
        financialGoals:
          'id, status, deadline, createdAt',
        goalContributions:
          'id, goalId, date, [goalId+date], createdAt',
        recurringTransactions:
          'id, type, categoryId, accountId, isActive, nextRunDate, [isActive+nextRunDate]',
        appSettings:
          'id',
      })
      .upgrade(async (tx) => {
        const nowIso = new Date().toISOString();
        const accountsTable = tx.table<AccountRecord, string>('accounts');
        const txTable = tx.table<Record<string, unknown>, string>('transactions');
        const recurringTable = tx.table<Record<string, unknown>, string>('recurringTransactions');
        const settingsTable = tx.table<AppSettingsRecord, string>('appSettings');

        const existingAccounts = await accountsTable.toArray();
        const existingAccountIds = new Set(existingAccounts.map((a) => a.id));

        const defaults = buildDefaultAccounts(nowIso).filter(
          (acc) => !existingAccountIds.has(acc.id)
        );
        if (defaults.length > 0) {
          await accountsTable.bulkPut(defaults);
          for (const d of defaults) existingAccountIds.add(d.id);
        }

        let needsCredit = false;
        let needsOther = false;

        await txTable.toCollection().modify((record) => {
          if (typeof record.accountId === 'string' && record.accountId.length > 0) {
            return;
          }
          const pm = (record.paymentMethod as PaymentMethod | undefined) ?? 'other';
          const mappedId = mapLegacyPaymentMethodToAccountId(pm);
          if (mappedId === 'acc-sys-credit') needsCredit = true;
          if (mappedId === 'acc-sys-other') needsOther = true;
          record.accountId = mappedId;
        });

        await recurringTable.toCollection().modify((record) => {
          if (typeof record.accountId === 'string' && record.accountId.length > 0) {
            return;
          }
          const pm = (record.paymentMethod as PaymentMethod | undefined) ?? 'other';
          const mappedId = mapLegacyPaymentMethodToAccountId(pm);
          if (mappedId === 'acc-sys-credit') needsCredit = true;
          if (mappedId === 'acc-sys-other') needsOther = true;
          record.accountId = mappedId;
        });

        const extras: AccountRecord[] = [];
        if (needsCredit && !existingAccountIds.has('acc-sys-credit')) {
          extras.push(buildLegacyExtraAccount('acc-sys-credit', nowIso));
        }
        if (needsOther && !existingAccountIds.has('acc-sys-other')) {
          extras.push(buildLegacyExtraAccount('acc-sys-other', nowIso));
        }
        if (extras.length > 0) {
          await accountsTable.bulkPut(extras);
        }

        await settingsTable.toCollection().modify((setting) => {
          setting.schemaMetaVersion = 2;
        });
      });

    this.version(3)
      .stores({
        accounts:
          'id, type, name, isSystem, isArchived, sortOrder, [type+isArchived]',
        accountTransfers:
          'id, fromAccountId, toAccountId, date, createdAt',
        transactions:
          'id, type, categoryId, accountId, date, [type+date], [categoryId+date], [accountId+date], recurringRuleId, [recurringRuleId+recurringOccurrenceDate], createdAt',
        categories:
          'id, type, name, isSystem, isArchived, sortOrder, [type+isArchived]',
        budgets:
          'id, categoryId, month, &[categoryId+month]',
        financialGoals:
          'id, status, deadline, createdAt',
        goalContributions:
          'id, goalId, date, [goalId+date], createdAt',
        recurringTransactions:
          'id, type, categoryId, accountId, isActive, nextRunDate, [isActive+nextRunDate]',
        debts: 'id, direction, status, dueDate, createdAt',
        debtPayments: 'id, debtId, date, [debtId+date], createdAt',
        appSettings: 'id',
      })
      .upgrade(async (tx) => {
        const settingsTable = tx.table<AppSettingsRecord, string>('appSettings');
        await settingsTable.toCollection().modify((setting) => {
          setting.schemaMetaVersion = 3;
        });
      });
  }
}

export const db = new FinoraDatabase();
