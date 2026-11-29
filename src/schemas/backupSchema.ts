import { z } from 'zod';
import { AccountRecordSchema, AccountTransferRecordSchema } from './accountSchema';
import { BudgetRecordSchema } from './budgetSchema';
import { CategoryRecordSchema } from './categorySchema';
import { IsoUtcDatetimeSchema } from './commonSchema';
import { DebtPaymentRecordSchema, DebtRecordSchema } from './debtSchema';
import { FinancialGoalRecordSchema, GoalContributionRecordSchema } from './goalSchema';
import {
  RecurringTransactionRecordSchema,
  RecurringTransactionRecordV1Schema,
} from './recurringSchema';
import { AppSettingsRecordSchema } from './settingsSchema';
import { TransactionRecordSchema, TransactionRecordV1Schema } from './transactionSchema';

export const BackupPayloadV1Schema = z
  .object({
    transactions: z.array(TransactionRecordV1Schema),
    categories: z.array(CategoryRecordSchema),
    budgets: z.array(BudgetRecordSchema),
    financialGoals: z.array(FinancialGoalRecordSchema),
    goalContributions: z.array(GoalContributionRecordSchema),
    recurringTransactions: z.array(RecurringTransactionRecordV1Schema),
    appSettings: z.array(AppSettingsRecordSchema).max(1),
  })
  .strict()
  .superRefine((payload, ctx) => {
    const categoryMap = new Map(payload.categories.map((c) => [c.id, c]));
    const goalIds = new Set(payload.financialGoals.map((g) => g.id));

    for (let i = 0; i < payload.transactions.length; i++) {
      const tx = payload.transactions[i]!;
      const cat = categoryMap.get(tx.categoryId);
      if (!cat) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Transaksi ${tx.id} merujuk kategori tidak dikenal (${tx.categoryId}).`,
          path: ['transactions', i, 'categoryId'],
        });
      } else if (cat.type !== tx.type) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Tipe transaksi ${tx.id} tidak cocok dengan tipe kategori ${cat.name}.`,
          path: ['transactions', i, 'categoryId'],
        });
      }
    }

    const seenBudgetKeys = new Set<string>();
    for (let i = 0; i < payload.budgets.length; i++) {
      const b = payload.budgets[i]!;
      const cat = categoryMap.get(b.categoryId);
      if (!cat || cat.type !== 'expense') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Anggaran ${b.id} harus merujuk kategori pengeluaran yang valid.`,
          path: ['budgets', i, 'categoryId'],
        });
      }
      const key = `${b.categoryId}::${b.month}`;
      if (seenBudgetKeys.has(key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplikasi anggaran pada kategori ${b.categoryId} dan bulan ${b.month}.`,
          path: ['budgets', i],
        });
      }
      seenBudgetKeys.add(key);
    }

    for (let i = 0; i < payload.goalContributions.length; i++) {
      const c = payload.goalContributions[i]!;
      if (!goalIds.has(c.goalId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Kontribusi target ${c.id} merujuk target tidak dikenal (${c.goalId}).`,
          path: ['goalContributions', i, 'goalId'],
        });
      }
    }

    for (let i = 0; i < payload.recurringTransactions.length; i++) {
      const r = payload.recurringTransactions[i]!;
      const cat = categoryMap.get(r.categoryId);
      if (!cat || cat.type !== r.type) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Aturan berulang ${r.id} merujuk kategori tidak valid atau beda tipe.`,
          path: ['recurringTransactions', i, 'categoryId'],
        });
      }
    }
  });

export const BackupEnvelopeV1Schema = z
  .object({
    appName: z.literal('Finora'),
    backupFormatVersion: z.literal(1),
    dbSchemaVersion: z.number().int().min(1),
    exportedAt: IsoUtcDatetimeSchema,
    checksum: z
      .object({
        algorithm: z.literal('SHA-256'),
        value: z.string().regex(/^[a-f0-9]{64}$/, 'Format SHA-256 checksum tidak valid.'),
      })
      .strict(),
    payload: BackupPayloadV1Schema,
  })
  .strict();

export const BackupPayloadV2Schema = z
  .object({
    accounts: z.array(AccountRecordSchema),
    accountTransfers: z.array(AccountTransferRecordSchema),
    transactions: z.array(TransactionRecordSchema),
    categories: z.array(CategoryRecordSchema),
    budgets: z.array(BudgetRecordSchema),
    financialGoals: z.array(FinancialGoalRecordSchema),
    goalContributions: z.array(GoalContributionRecordSchema),
    recurringTransactions: z.array(RecurringTransactionRecordSchema),
    debts: z.array(DebtRecordSchema).optional(),
    debtPayments: z.array(DebtPaymentRecordSchema).optional(),
    appSettings: z.array(AppSettingsRecordSchema).max(1),
  })
  .strict()
  .superRefine((payload, ctx) => {
    const accountIds = new Set(payload.accounts.map((a) => a.id));
    const categoryMap = new Map(payload.categories.map((c) => [c.id, c]));
    const goalIds = new Set(payload.financialGoals.map((g) => g.id));

    for (let i = 0; i < payload.accountTransfers.length; i++) {
      const tr = payload.accountTransfers[i]!;
      if (!accountIds.has(tr.fromAccountId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Transfer ${tr.id} merujuk akun asal tidak dikenal (${tr.fromAccountId}).`,
          path: ['accountTransfers', i, 'fromAccountId'],
        });
      }
      if (!accountIds.has(tr.toAccountId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Transfer ${tr.id} merujuk akun tujuan tidak dikenal (${tr.toAccountId}).`,
          path: ['accountTransfers', i, 'toAccountId'],
        });
      }
    }

    for (let i = 0; i < payload.transactions.length; i++) {
      const tx = payload.transactions[i]!;
      if (!accountIds.has(tx.accountId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Transaksi ${tx.id} merujuk akun tidak dikenal (${tx.accountId}).`,
          path: ['transactions', i, 'accountId'],
        });
      }
      const cat = categoryMap.get(tx.categoryId);
      if (!cat) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Transaksi ${tx.id} merujuk kategori tidak dikenal (${tx.categoryId}).`,
          path: ['transactions', i, 'categoryId'],
        });
      } else if (cat.type !== tx.type) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Tipe transaksi ${tx.id} tidak cocok dengan tipe kategori ${cat.name}.`,
          path: ['transactions', i, 'categoryId'],
        });
      }
    }

    const seenBudgetKeys = new Set<string>();
    for (let i = 0; i < payload.budgets.length; i++) {
      const b = payload.budgets[i]!;
      const cat = categoryMap.get(b.categoryId);
      if (!cat || cat.type !== 'expense') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Anggaran ${b.id} harus merujuk kategori pengeluaran yang valid.`,
          path: ['budgets', i, 'categoryId'],
        });
      }
      const key = `${b.categoryId}::${b.month}`;
      if (seenBudgetKeys.has(key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplikasi anggaran pada kategori ${b.categoryId} dan bulan ${b.month}.`,
          path: ['budgets', i],
        });
      }
      seenBudgetKeys.add(key);
    }

    for (let i = 0; i < payload.goalContributions.length; i++) {
      const c = payload.goalContributions[i]!;
      if (!goalIds.has(c.goalId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Kontribusi target ${c.id} merujuk target tidak dikenal (${c.goalId}).`,
          path: ['goalContributions', i, 'goalId'],
        });
      }
    }

    for (let i = 0; i < payload.recurringTransactions.length; i++) {
      const r = payload.recurringTransactions[i]!;
      if (!accountIds.has(r.accountId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Aturan berulang ${r.id} merujuk akun tidak dikenal (${r.accountId}).`,
          path: ['recurringTransactions', i, 'accountId'],
        });
      }
      const cat = categoryMap.get(r.categoryId);
      if (!cat || cat.type !== r.type) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Aturan berulang ${r.id} merujuk kategori tidak valid atau beda tipe.`,
          path: ['recurringTransactions', i, 'categoryId'],
        });
      }
    }

    const debtIds = new Set((payload.debts ?? []).map((d) => d.id));
    for (let i = 0; i < (payload.debtPayments ?? []).length; i++) {
      const dp = payload.debtPayments![i]!;
      if (!debtIds.has(dp.debtId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Pembayaran utang/piutang ${dp.id} merujuk catatan tidak dikenal (${dp.debtId}).`,
          path: ['debtPayments', i, 'debtId'],
        });
      }
    }
  });

export const BackupEnvelopeV2Schema = z
  .object({
    appName: z.literal('Finora'),
    backupFormatVersion: z.literal(2),
    dbSchemaVersion: z.number().int().min(2),
    exportedAt: IsoUtcDatetimeSchema,
    checksum: z
      .object({
        algorithm: z.literal('SHA-256'),
        value: z.string().regex(/^[a-f0-9]{64}$/, 'Format SHA-256 checksum tidak valid.'),
      })
      .strict(),
    payload: BackupPayloadV2Schema,
  })
  .strict();
