import { db, type FinoraDatabase } from '@/db/database';
import type {
  AccountRecord,
  AccountTransferRecord,
  AccountTransferView,
  AccountType,
  AccountView,
  TransactionRecord,
  TransactionType,
} from '@/db/types';
import {
  ACCOUNT_TYPE_DEFAULT_PAYMENT_METHOD,
  MAX_IDR_AMOUNT,
} from '@/domain/constants';
import { getLocalToday, isValidCalendarDate } from '@/domain/dates';
import { calculateAccountBalances } from '@/domain/financeCalculators';
import {
  CreateAccountSchema,
  CreateAccountTransferSchema,
  UpdateAccountSchema,
  type CreateAccountInput,
  type CreateAccountTransferInput,
  type UpdateAccountInput,
} from '@/schemas/accountSchema';
import {
  err,
  generateUuid,
  mapDexieError,
  mapZodError,
  ok,
  ServiceDomainError,
  type ServiceResult,
} from './errors';

export type DeleteAccountStrategy =
  | { mode: 'direct' }
  | { mode: 'reassign'; targetAccountId: string };

export async function listAccounts(
  options?: { type?: AccountType; includeArchived?: boolean },
  database: FinoraDatabase = db
): Promise<ServiceResult<AccountView[]>> {
  try {
    const [accounts, transactions, transfers] = await Promise.all([
      database.accounts.toArray(),
      database.transactions.toArray(),
      database.accountTransfers.toArray(),
    ]);

    const metricsMap = calculateAccountBalances(accounts, transactions, transfers);

    const views: AccountView[] = accounts
      .filter((acc) => {
        if (options?.type && acc.type !== options.type) return false;
        if (options?.includeArchived === false && acc.isArchived) return false;
        return true;
      })
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'id-ID'))
      .map((acc) => {
        const m = metricsMap.get(acc.id) ?? {
          currentBalance: acc.initialBalance,
          totalIncome: 0,
          totalExpense: 0,
          transferIn: 0,
          transferOut: 0,
          transactionCount: 0,
        };
        return {
          ...acc,
          ...m,
        };
      });

    return ok(views);
  } catch (error) {
    return mapDexieError(error);
  }
}

export async function createAccount(
  input: CreateAccountInput,
  database: FinoraDatabase = db
): Promise<ServiceResult<AccountRecord>> {
  const parsed = CreateAccountSchema.safeParse(input);
  if (!parsed.success) {
    return mapZodError(parsed.error);
  }

  const data = parsed.data;
  try {
    const created = await database.transaction('rw', database.accounts, async () => {
      const existing = await database.accounts.toArray();
      const normalized = data.name.trim().toLowerCase();
      if (existing.some((a) => a.name.trim().toLowerCase() === normalized)) {
        throw new ServiceDomainError({
          code: 'CONFLICT',
          message: `Akun "${data.name}" sudah ada.`,
          fieldErrors: { name: ['Nama akun harus unik.'] },
        });
      }

      const maxOrder = existing.reduce((max, a) => Math.max(max, a.sortOrder), 0);
      const nowIso = new Date().toISOString();
      const record: AccountRecord = {
        id: generateUuid(),
        name: data.name.trim(),
        type: data.type,
        provider: data.provider.trim(),
        initialBalance: data.initialBalance,
        icon: data.icon,
        color: data.color,
        note: data.note.trim(),
        isSystem: false,
        isArchived: false,
        sortOrder: maxOrder + 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await database.accounts.add(record);
      return record;
    });

    return ok(created);
  } catch (error) {
    return mapDexieError(error);
  }
}

export async function updateAccount(
  id: string,
  input: UpdateAccountInput,
  database: FinoraDatabase = db
): Promise<ServiceResult<AccountRecord>> {
  const parsed = UpdateAccountSchema.safeParse(input);
  if (!parsed.success) {
    return mapZodError(parsed.error);
  }

  const data = parsed.data;
  try {
    const updated = await database.transaction('rw', database.accounts, async () => {
      const existing = await database.accounts.get(id);
      if (!existing) {
        throw new ServiceDomainError({
          code: 'NOT_FOUND',
          message: 'Akun tidak ditemukan.',
        });
      }

      const allAccounts = await database.accounts.toArray();
      const normalized = data.name.trim().toLowerCase();
      if (allAccounts.some((a) => a.id !== id && a.name.trim().toLowerCase() === normalized)) {
        throw new ServiceDomainError({
          code: 'CONFLICT',
          message: `Nama akun "${data.name}" sudah digunakan.`,
          fieldErrors: { name: ['Nama akun harus unik.'] },
        });
      }

      const nextRecord: AccountRecord = {
        ...existing,
        name: data.name.trim(),
        type: data.type,
        provider: data.provider.trim(),
        initialBalance: data.initialBalance,
        icon: data.icon,
        color: data.color,
        note: data.note.trim(),
        updatedAt: new Date().toISOString(),
      };
      await database.accounts.put(nextRecord);
      return nextRecord;
    });

    return ok(updated);
  } catch (error) {
    return mapDexieError(error);
  }
}

export async function setAccountArchived(
  id: string,
  isArchived: boolean,
  database: FinoraDatabase = db
): Promise<ServiceResult<AccountRecord>> {
  try {
    const updated = await database.transaction('rw', database.accounts, async () => {
      const existing = await database.accounts.get(id);
      if (!existing) {
        throw new ServiceDomainError({
          code: 'NOT_FOUND',
          message: 'Akun tidak ditemukan.',
        });
      }

      if (isArchived && !existing.isArchived) {
        const allAccounts = await database.accounts.toArray();
        const activeCount = allAccounts.filter((a) => !a.isArchived).length;
        if (activeCount <= 1) {
          throw new ServiceDomainError({
            code: 'BUSINESS_RULE_VIOLATION',
            message: 'Minimal harus ada 1 akun aktif untuk mencatat transaksi.',
          });
        }
      }

      const nextRecord: AccountRecord = {
        ...existing,
        isArchived,
        updatedAt: new Date().toISOString(),
      };
      await database.accounts.put(nextRecord);
      return nextRecord;
    });

    return ok(updated);
  } catch (error) {
    return mapDexieError(error);
  }
}

export async function getAccountUsage(
  id: string,
  database: FinoraDatabase = db
): Promise<
  ServiceResult<{
    transactionsCount: number;
    recurringCount: number;
    transfersCount: number;
    totalRefs: number;
  }>
> {
  try {
    const [transactionsCount, recurringCount, fromTransfers, toTransfers] =
      await Promise.all([
        database.transactions.where('accountId').equals(id).count(),
        database.recurringTransactions.where('accountId').equals(id).count(),
        database.accountTransfers.where('fromAccountId').equals(id).count(),
        database.accountTransfers.where('toAccountId').equals(id).count(),
      ]);

    const transfersCount = fromTransfers + toTransfers;
    return ok({
      transactionsCount,
      recurringCount,
      transfersCount,
      totalRefs: transactionsCount + recurringCount + transfersCount,
    });
  } catch (error) {
    return mapDexieError(error);
  }
}

export async function deleteAccountWithStrategy(
  id: string,
  strategy: DeleteAccountStrategy,
  database: FinoraDatabase = db
): Promise<ServiceResult<{ reassignedTransactions: number; deletedId: string }>> {
  try {
    const result = await database.transaction(
      'rw',
      database.accounts,
      database.transactions,
      database.recurringTransactions,
      database.accountTransfers,
      async () => {
        const src = await database.accounts.get(id);
        if (!src) {
          throw new ServiceDomainError({
            code: 'NOT_FOUND',
            message: 'Akun tidak ditemukan.',
          });
        }

        const allAccounts = await database.accounts.toArray();
        const remainingActive = allAccounts.filter((a) => a.id !== id && !a.isArchived);
        if (remainingActive.length === 0) {
          throw new ServiceDomainError({
            code: 'BUSINESS_RULE_VIOLATION',
            message: 'Minimal harus tersisa 1 akun aktif di Finora.',
          });
        }

        const [txs, recurrings, fromTransfers, toTransfers] = await Promise.all([
          database.transactions.where('accountId').equals(id).toArray(),
          database.recurringTransactions.where('accountId').equals(id).toArray(),
          database.accountTransfers.where('fromAccountId').equals(id).toArray(),
          database.accountTransfers.where('toAccountId').equals(id).toArray(),
        ]);

        const transfersMap = new Map<string, AccountTransferRecord>();
        for (const tr of [...fromTransfers, ...toTransfers]) {
          transfersMap.set(tr.id, tr);
        }
        const transfers = Array.from(transfersMap.values());
        const totalRefs = txs.length + recurrings.length + transfers.length;

        if (strategy.mode === 'direct') {
          if (totalRefs > 0) {
            throw new ServiceDomainError({
              code: 'BUSINESS_RULE_VIOLATION',
              message:
                'Akun masih digunakan oleh transaksi, jadwal berulang, atau transfer. Arsipkan atau pindahkan terlebih dahulu.',
            });
          }
          await database.accounts.delete(id);
          return { reassignedTransactions: 0, deletedId: id };
        }

        if (strategy.targetAccountId === id) {
          throw new ServiceDomainError({
            code: 'VALIDATION_ERROR',
            message: 'Akun tujuan pemindahan harus berbeda dari akun yang dihapus.',
          });
        }

        const dst = await database.accounts.get(strategy.targetAccountId);
        if (!dst) {
          throw new ServiceDomainError({
            code: 'NOT_FOUND',
            message: 'Akun tujuan tidak ditemukan.',
          });
        }
        if (dst.isArchived) {
          throw new ServiceDomainError({
            code: 'BUSINESS_RULE_VIOLATION',
            message: 'Akun tujuan tidak boleh dalam status diarsipkan.',
          });
        }

        // Cek apakah ada transfer antara akun sumber dan akun tujuan yang akan jadi self-transfer
        const hasMutualTransfer = transfers.some(
          (tr) =>
            (tr.fromAccountId === id && tr.toAccountId === dst.id) ||
            (tr.toAccountId === id && tr.fromAccountId === dst.id)
        );
        if (hasMutualTransfer) {
          throw new ServiceDomainError({
            code: 'BUSINESS_RULE_VIOLATION',
            message:
              'Akun memiliki riwayat transfer dengan akun tujuan tersebut. Pilih akun tujuan lain atau arsipkan akun ini saja agar histori tetap utuh.',
          });
        }

        const nowIso = new Date().toISOString();

        if (txs.length > 0) {
          await database.transactions.bulkPut(
            txs.map((t) => ({ ...t, accountId: dst.id, updatedAt: nowIso }))
          );
        }

        if (recurrings.length > 0) {
          await database.recurringTransactions.bulkPut(
            recurrings.map((r) => ({ ...r, accountId: dst.id, updatedAt: nowIso }))
          );
        }

        if (transfers.length > 0) {
          await database.accountTransfers.bulkPut(
            transfers.map((tr) => ({
              ...tr,
              fromAccountId: tr.fromAccountId === id ? dst.id : tr.fromAccountId,
              toAccountId: tr.toAccountId === id ? dst.id : tr.toAccountId,
              updatedAt: nowIso,
            }))
          );
        }

        await database.accounts.delete(id);
        return { reassignedTransactions: txs.length, deletedId: id };
      }
    );

    return ok(result);
  } catch (error) {
    return mapDexieError(error);
  }
}

export async function listAccountTransfers(
  database: FinoraDatabase = db
): Promise<ServiceResult<AccountTransferView[]>> {
  try {
    const [transfers, accounts] = await Promise.all([
      database.accountTransfers.toArray(),
      database.accounts.toArray(),
    ]);

    const accountMap = new Map(accounts.map((a) => [a.id, a]));
    const views: AccountTransferView[] = transfers
      .map((tr) => {
        const fromAcc = accountMap.get(tr.fromAccountId);
        const toAcc = accountMap.get(tr.toAccountId);
        return {
          ...tr,
          fromAccountName: fromAcc?.name ?? 'Akun Dihapus',
          fromAccountType: fromAcc?.type ?? 'other',
          fromAccountColor: fromAcc?.color ?? '#94A3B8',
          toAccountName: toAcc?.name ?? 'Akun Dihapus',
          toAccountType: toAcc?.type ?? 'other',
          toAccountColor: toAcc?.color ?? '#94A3B8',
        };
      })
      .sort(
        (a, b) =>
          b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
      );

    return ok(views);
  } catch (error) {
    return mapDexieError(error);
  }
}

export async function createAccountTransfer(
  input: CreateAccountTransferInput,
  database: FinoraDatabase = db
): Promise<ServiceResult<AccountTransferRecord>> {
  const parsed = CreateAccountTransferSchema.safeParse(input);
  if (!parsed.success) {
    return mapZodError(parsed.error);
  }

  const data = parsed.data;
  try {
    const created = await database.transaction(
      'rw',
      database.accounts,
      database.accountTransfers,
      async () => {
        const [fromAcc, toAcc] = await Promise.all([
          database.accounts.get(data.fromAccountId),
          database.accounts.get(data.toAccountId),
        ]);

        if (!fromAcc) {
          throw new ServiceDomainError({
            code: 'NOT_FOUND',
            message: 'Akun asal tidak ditemukan.',
            fieldErrors: { fromAccountId: ['Akun asal tidak ditemukan.'] },
          });
        }
        if (!toAcc) {
          throw new ServiceDomainError({
            code: 'NOT_FOUND',
            message: 'Akun tujuan tidak ditemukan.',
            fieldErrors: { toAccountId: ['Akun tujuan tidak ditemukan.'] },
          });
        }
        if (fromAcc.isArchived || toAcc.isArchived) {
          throw new ServiceDomainError({
            code: 'BUSINESS_RULE_VIOLATION',
            message: 'Transfer hanya dapat dilakukan antar akun yang masih aktif.',
          });
        }

        const nowIso = new Date().toISOString();
        const record: AccountTransferRecord = {
          id: generateUuid(),
          fromAccountId: data.fromAccountId,
          toAccountId: data.toAccountId,
          amount: data.amount,
          adminFee: data.adminFee,
          date: data.date,
          note: data.note.trim(),
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        await database.accountTransfers.add(record);
        return record;
      }
    );

    return ok(created);
  } catch (error) {
    return mapDexieError(error);
  }
}

export async function deleteAccountTransfer(
  id: string,
  database: FinoraDatabase = db
): Promise<ServiceResult<{ deletedId: string }>> {
  try {
    const existing = await database.accountTransfers.get(id);
    if (!existing) {
      return err('NOT_FOUND', 'Riwayat transfer tidak ditemukan.');
    }
    await database.accountTransfers.delete(id);
    return ok({ deletedId: id });
  } catch (error) {
    return mapDexieError(error);
  }
}

export async function reconcileAccountBalance(
  input: {
    accountId: string;
    actualBalance: number;
    categoryId?: string;
    date?: string;
    note?: string;
  },
  database: FinoraDatabase = db
): Promise<
  ServiceResult<{
    adjusted: boolean;
    diff: number;
    transaction: TransactionRecord | null;
  }>
> {
  if (
    !Number.isSafeInteger(input.actualBalance) ||
    Math.abs(input.actualBalance) > MAX_IDR_AMOUNT
  ) {
    return err('VALIDATION_ERROR', 'Nominal saldo asli tidak valid.', {
      actualBalance: ['Masukkan angka bulat IDR yang valid.'],
    });
  }

  const targetDate = input.date ?? getLocalToday();
  if (!isValidCalendarDate(targetDate)) {
    return err('VALIDATION_ERROR', 'Format tanggal penyesuaian tidak valid.');
  }

  try {
    const result = await database.transaction(
      'rw',
      database.accounts,
      database.transactions,
      database.accountTransfers,
      database.categories,
      async () => {
        const account = await database.accounts.get(input.accountId);
        if (!account) {
          throw new ServiceDomainError({
            code: 'NOT_FOUND',
            message: 'Akun tidak ditemukan.',
          });
        }
        if (account.isArchived) {
          throw new ServiceDomainError({
            code: 'BUSINESS_RULE_VIOLATION',
            message: 'Akun yang diarsipkan tidak dapat disesuaikan saldonya.',
          });
        }

        const [allAccounts, allTxs, allTransfers, categories] = await Promise.all([
          database.accounts.toArray(),
          database.transactions.toArray(),
          database.accountTransfers.toArray(),
          database.categories.toArray(),
        ]);

        const metrics = calculateAccountBalances(allAccounts, allTxs, allTransfers).get(
          account.id
        );
        const currentBalance = metrics?.currentBalance ?? account.initialBalance;
        const diff = input.actualBalance - currentBalance;

        if (diff === 0) {
          return { adjusted: false, diff: 0, transaction: null };
        }

        const txType: TransactionType = diff > 0 ? 'income' : 'expense';
        const txAmount = Math.abs(diff);

        let chosenCategory = input.categoryId
          ? categories.find((c) => c.id === input.categoryId)
          : undefined;

        if (chosenCategory) {
          if (chosenCategory.type !== txType || chosenCategory.isArchived) {
            throw new ServiceDomainError({
              code: 'BUSINESS_RULE_VIOLATION',
              message: 'Kategori penyesuaian harus aktif dan sesuai arah selisih saldo.',
            });
          }
        } else {
          const fallbackId =
            txType === 'income' ? 'cat-sys-inc-other' : 'cat-sys-exp-other';
          chosenCategory =
            categories.find((c) => c.id === fallbackId && !c.isArchived) ??
            categories.find((c) => c.type === txType && !c.isArchived);
        }

        if (!chosenCategory) {
          throw new ServiceDomainError({
            code: 'NOT_FOUND',
            message: `Tidak ada kategori ${
              txType === 'income' ? 'pemasukan' : 'pengeluaran'
            } aktif untuk mencatat penyesuaian.`,
          });
        }

        const nowIso = new Date().toISOString();
        const txRecord: TransactionRecord = {
          id: generateUuid(),
          type: txType,
          amount: txAmount,
          categoryId: chosenCategory.id,
          accountId: account.id,
          date: targetDate,
          note: input.note?.trim() || 'Penyesuaian saldo akun',
          paymentMethod: ACCOUNT_TYPE_DEFAULT_PAYMENT_METHOD[account.type],
          recurringRuleId: null,
          recurringOccurrenceDate: null,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        await database.transactions.add(txRecord);
        return { adjusted: true, diff, transaction: txRecord };
      }
    );

    return ok(result);
  } catch (error) {
    return mapDexieError(error);
  }
}
