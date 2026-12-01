import { db, type FinoraDatabase } from '@/db/database';
import type {
  PaymentMethod,
  TransactionRecord,
  TransactionType,
  TransactionView,
} from '@/db/types';
import { MAX_IDR_AMOUNT } from '@/domain/constants';
import { calculateCashflowSummary } from '@/domain/financeCalculators';
import {
  CreateTransactionSchema,
  UpdateTransactionSchema,
  type CreateTransactionInput,
  type UpdateTransactionInput,
} from '@/schemas/transactionSchema';
import {
  err,
  generateUuid,
  mapDexieError,
  mapZodError,
  ok,
  ServiceDomainError,
  type ServiceResult,
} from './errors';

export interface TransactionFilterInput {
  startDate?: string;
  endDate?: string;
  type?: TransactionType | 'all';
  categoryId?: string | 'all';
  accountId?: string | 'all';
  paymentMethod?: PaymentMethod | 'all';
  search?: string;
  sortBy?: 'date' | 'amount';
  sortDir?: 'desc' | 'asc';
  page?: number;
  pageSize?: number;
}

export interface TransactionQueryResult {
  items: TransactionView[];
  totalCount: number;
  summary: {
    totalIncome: number;
    totalExpense: number;
    netCashflow: number;
  };
}

export async function createTransaction(
  input: CreateTransactionInput,
  database: FinoraDatabase = db
): Promise<ServiceResult<TransactionRecord>> {
  const parsed = CreateTransactionSchema.safeParse(input);
  if (!parsed.success) {
    return mapZodError(parsed.error);
  }

  const data = parsed.data;
  try {
    const created = await database.transaction(
      'rw',
      database.accounts,
      database.categories,
      database.transactions,
      async () => {
        const [category, account] = await Promise.all([
          database.categories.get(data.categoryId),
          database.accounts.get(data.accountId),
        ]);

        if (!category) {
          throw new ServiceDomainError({
            code: 'NOT_FOUND',
            message: 'Kategori yang dipilih tidak ditemukan.',
            fieldErrors: { categoryId: ['Kategori tidak ditemukan.'] },
          });
        }
        if (category.type !== data.type) {
          throw new ServiceDomainError({
            code: 'BUSINESS_RULE_VIOLATION',
            message: 'Tipe kategori tidak cocok dengan tipe transaksi.',
            fieldErrors: { categoryId: ['Pilih kategori yang sesuai tipe transaksi.'] },
          });
        }
        if (category.isArchived) {
          throw new ServiceDomainError({
            code: 'BUSINESS_RULE_VIOLATION',
            message: 'Kategori yang sudah diarsipkan tidak dapat dipakai untuk transaksi baru.',
            fieldErrors: { categoryId: ['Kategori sudah diarsipkan.'] },
          });
        }

        if (!account) {
          throw new ServiceDomainError({
            code: 'NOT_FOUND',
            message: 'Akun yang dipilih tidak ditemukan.',
            fieldErrors: { accountId: ['Akun tidak ditemukan.'] },
          });
        }
        if (account.isArchived) {
          throw new ServiceDomainError({
            code: 'BUSINESS_RULE_VIOLATION',
            message: 'Akun yang sudah diarsipkan tidak dapat dipakai untuk transaksi baru.',
            fieldErrors: { accountId: ['Akun sudah diarsipkan.'] },
          });
        }

        const nowIso = new Date().toISOString();
        const record: TransactionRecord = {
          id: generateUuid(),
          type: data.type,
          amount: data.amount,
          categoryId: data.categoryId,
          accountId: data.accountId,
          date: data.date,
          note: data.note,
          paymentMethod: data.paymentMethod,
          recurringRuleId: null,
          recurringOccurrenceDate: null,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        await database.transactions.add(record);
        return record;
      }
    );

    return ok(created);
  } catch (error) {
    return mapDexieError(error);
  }
}

export async function createExpenseWithOptionalAdminFee(
  input: CreateTransactionInput & { adminFee?: number },
  database: FinoraDatabase = db
): Promise<
  ServiceResult<{
    transaction: TransactionRecord;
    adminFeeTransaction: TransactionRecord | null;
  }>
> {
  const adminFee = input.adminFee ?? 0;
  if (adminFee !== 0) {
    if (!Number.isSafeInteger(adminFee) || adminFee < 0 || adminFee > MAX_IDR_AMOUNT) {
      return err('VALIDATION_ERROR', 'Biaya admin transfer harus berupa bilangan bulat IDR yang valid.');
    }
    if (input.type !== 'expense') {
      return err(
        'BUSINESS_RULE_VIOLATION',
        'Biaya admin hanya dapat ditambahkan pada transaksi pengeluaran.'
      );
    }
  }

  const parsed = CreateTransactionSchema.safeParse({
    type: input.type,
    amount: input.amount,
    categoryId: input.categoryId,
    accountId: input.accountId,
    date: input.date,
    note: input.note,
    paymentMethod: input.paymentMethod,
  });
  if (!parsed.success) {
    return mapZodError(parsed.error);
  }

  const data = parsed.data;
  try {
    const result = await database.transaction(
      'rw',
      database.accounts,
      database.categories,
      database.transactions,
      async () => {
        const [category, account, allCategories] = await Promise.all([
          database.categories.get(data.categoryId),
          database.accounts.get(data.accountId),
          database.categories.toArray(),
        ]);

        if (!category) {
          throw new ServiceDomainError({
            code: 'NOT_FOUND',
            message: 'Kategori yang dipilih tidak ditemukan.',
            fieldErrors: { categoryId: ['Kategori tidak ditemukan.'] },
          });
        }
        if (category.type !== data.type) {
          throw new ServiceDomainError({
            code: 'BUSINESS_RULE_VIOLATION',
            message: 'Tipe kategori tidak cocok dengan tipe transaksi.',
            fieldErrors: { categoryId: ['Pilih kategori yang sesuai tipe transaksi.'] },
          });
        }
        if (category.isArchived) {
          throw new ServiceDomainError({
            code: 'BUSINESS_RULE_VIOLATION',
            message: 'Kategori yang sudah diarsipkan tidak dapat dipakai untuk transaksi baru.',
            fieldErrors: { categoryId: ['Kategori sudah diarsipkan.'] },
          });
        }

        if (!account) {
          throw new ServiceDomainError({
            code: 'NOT_FOUND',
            message: 'Akun yang dipilih tidak ditemukan.',
            fieldErrors: { accountId: ['Akun tidak ditemukan.'] },
          });
        }
        if (account.isArchived) {
          throw new ServiceDomainError({
            code: 'BUSINESS_RULE_VIOLATION',
            message: 'Akun yang sudah diarsipkan tidak dapat dipakai untuk transaksi baru.',
            fieldErrors: { accountId: ['Akun sudah diarsipkan.'] },
          });
        }

        const nowIso = new Date().toISOString();
        const mainRecord: TransactionRecord = {
          id: generateUuid(),
          type: data.type,
          amount: data.amount,
          categoryId: data.categoryId,
          accountId: data.accountId,
          date: data.date,
          note: data.note,
          paymentMethod: data.paymentMethod,
          recurringRuleId: null,
          recurringOccurrenceDate: null,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        await database.transactions.add(mainRecord);

        let adminFeeRecord: TransactionRecord | null = null;
        if (adminFee > 0) {
          const feeCategory =
            allCategories.find((c) => c.id === 'cat-sys-bills' && !c.isArchived) ??
            allCategories.find((c) => c.id === 'cat-sys-other-expense' && !c.isArchived) ??
            category;

          adminFeeRecord = {
            id: generateUuid(),
            type: 'expense',
            amount: adminFee,
            categoryId: feeCategory.id,
            accountId: data.accountId,
            date: data.date,
            note: data.note ? `Biaya admin transfer (${data.note})` : 'Biaya admin transfer',
            paymentMethod: data.paymentMethod,
            recurringRuleId: null,
            recurringOccurrenceDate: null,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          await database.transactions.add(adminFeeRecord);
        }

        return { transaction: mainRecord, adminFeeTransaction: adminFeeRecord };
      }
    );

    return ok(result);
  } catch (error) {
    return mapDexieError(error);
  }
}

export async function updateTransaction(
  id: string,
  input: UpdateTransactionInput,
  database: FinoraDatabase = db
): Promise<ServiceResult<TransactionRecord>> {
  const parsed = UpdateTransactionSchema.safeParse(input);
  if (!parsed.success) {
    return mapZodError(parsed.error);
  }

  const data = parsed.data;
  try {
    const updated = await database.transaction(
      'rw',
      database.accounts,
      database.categories,
      database.transactions,
      async () => {
        const existing = await database.transactions.get(id);
        if (!existing) {
          throw new ServiceDomainError({
            code: 'NOT_FOUND',
            message: 'Transaksi tidak ditemukan.',
          });
        }

        const [category, account] = await Promise.all([
          database.categories.get(data.categoryId),
          database.accounts.get(data.accountId),
        ]);

        if (!category) {
          throw new ServiceDomainError({
            code: 'NOT_FOUND',
            message: 'Kategori yang dipilih tidak ditemukan.',
            fieldErrors: { categoryId: ['Kategori tidak ditemukan.'] },
          });
        }
        if (category.type !== data.type) {
          throw new ServiceDomainError({
            code: 'BUSINESS_RULE_VIOLATION',
            message: 'Tipe kategori tidak cocok dengan tipe transaksi.',
            fieldErrors: { categoryId: ['Kategori harus cocok dengan tipe transaksi.'] },
          });
        }
        // RULE-006: Kategori arsip boleh tetap dipakai jika kategori transaksi tidak diubah
        if (category.isArchived && data.categoryId !== existing.categoryId) {
          throw new ServiceDomainError({
            code: 'BUSINESS_RULE_VIOLATION',
            message: 'Kategori yang diarsipkan tidak dapat dipilih sebagai kategori baru.',
            fieldErrors: { categoryId: ['Kategori sudah diarsipkan.'] },
          });
        }

        if (!account) {
          throw new ServiceDomainError({
            code: 'NOT_FOUND',
            message: 'Akun yang dipilih tidak ditemukan.',
            fieldErrors: { accountId: ['Akun tidak ditemukan.'] },
          });
        }
        if (account.isArchived && data.accountId !== existing.accountId) {
          throw new ServiceDomainError({
            code: 'BUSINESS_RULE_VIOLATION',
            message: 'Akun yang diarsipkan tidak dapat dipilih sebagai akun baru.',
            fieldErrors: { accountId: ['Akun sudah diarsipkan.'] },
          });
        }

        const nextRecord: TransactionRecord = {
          ...existing,
          type: data.type,
          amount: data.amount,
          categoryId: data.categoryId,
          accountId: data.accountId,
          date: data.date,
          note: data.note,
          paymentMethod: data.paymentMethod,
          updatedAt: new Date().toISOString(),
        };

        await database.transactions.put(nextRecord);
        return nextRecord;
      }
    );

    return ok(updated);
  } catch (error) {
    return mapDexieError(error);
  }
}

export async function deleteTransaction(
  id: string,
  database: FinoraDatabase = db
): Promise<ServiceResult<{ deletedId: string }>> {
  try {
    const existing = await database.transactions.get(id);
    if (!existing) {
      return err('NOT_FOUND', 'Transaksi tidak ditemukan.');
    }
    await database.transactions.delete(id);
    return ok({ deletedId: id });
  } catch (error) {
    return mapDexieError(error);
  }
}

export async function getTransactionById(
  id: string,
  database: FinoraDatabase = db
): Promise<ServiceResult<TransactionView>> {
  try {
    const tx = await database.transactions.get(id);
    if (!tx) {
      return err('NOT_FOUND', 'Transaksi tidak ditemukan.');
    }
    const [category, account] = await Promise.all([
      database.categories.get(tx.categoryId),
      database.accounts.get(tx.accountId),
    ]);
    return ok({
      ...tx,
      categoryName: category?.name ?? 'Lainnya',
      categoryIcon: category?.icon ?? 'tag',
      categoryColor: category?.color ?? '#94A3B8',
      categoryArchived: category?.isArchived ?? false,
      accountName: account?.name ?? 'Akun Lainnya',
      accountType: account?.type ?? 'other',
      accountColor: account?.color ?? '#94A3B8',
      accountArchived: account?.isArchived ?? false,
    });
  } catch (error) {
    return mapDexieError(error);
  }
}

export async function queryTransactions(
  filter: TransactionFilterInput = {},
  database: FinoraDatabase = db
): Promise<ServiceResult<TransactionQueryResult>> {
  if (filter.startDate && filter.endDate && filter.startDate > filter.endDate) {
    return err(
      'VALIDATION_ERROR',
      'Tanggal mulai tidak boleh lebih besar dari tanggal akhir.',
      { startDate: ['Rentang tanggal tidak valid.'] }
    );
  }

  try {
    const [rawTxs, categories, accounts] = await Promise.all([
      filter.startDate && filter.endDate
        ? database.transactions
            .where('date')
            .between(filter.startDate, filter.endDate, true, true)
            .toArray()
        : database.transactions.toArray(),
      database.categories.toArray(),
      database.accounts.toArray(),
    ]);

    const categoryMap = new Map(categories.map((c) => [c.id, c]));
    const accountMap = new Map(accounts.map((a) => [a.id, a]));
    const searchLower = filter.search?.trim().toLowerCase() ?? '';

    const matched: TransactionView[] = [];
    for (const tx of rawTxs) {
      if (filter.startDate && tx.date < filter.startDate) continue;
      if (filter.endDate && tx.date > filter.endDate) continue;
      if (filter.type && filter.type !== 'all' && tx.type !== filter.type) continue;
      if (filter.categoryId && filter.categoryId !== 'all' && tx.categoryId !== filter.categoryId) {
        continue;
      }
      if (filter.accountId && filter.accountId !== 'all' && tx.accountId !== filter.accountId) {
        continue;
      }
      if (
        filter.paymentMethod &&
        filter.paymentMethod !== 'all' &&
        tx.paymentMethod !== filter.paymentMethod
      ) {
        continue;
      }

      const cat = categoryMap.get(tx.categoryId);
      const acc = accountMap.get(tx.accountId);
      const categoryName = cat?.name ?? 'Lainnya';
      const accountName = acc?.name ?? 'Akun Lainnya';

      if (searchLower) {
        const noteMatch = tx.note.toLowerCase().includes(searchLower);
        const catMatch = categoryName.toLowerCase().includes(searchLower);
        const accMatch = accountName.toLowerCase().includes(searchLower);
        if (!noteMatch && !catMatch && !accMatch) continue;
      }

      matched.push({
        ...tx,
        categoryName,
        categoryIcon: cat?.icon ?? 'tag',
        categoryColor: cat?.color ?? '#94A3B8',
        categoryArchived: cat?.isArchived ?? false,
        accountName,
        accountType: acc?.type ?? 'other',
        accountColor: acc?.color ?? '#94A3B8',
        accountArchived: acc?.isArchived ?? false,
      });
    }

    const sortBy = filter.sortBy ?? 'date';
    const sortDir = filter.sortDir ?? 'desc';
    matched.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'amount') {
        cmp = a.amount - b.amount;
      } else {
        cmp = a.date.localeCompare(b.date);
        if (cmp === 0) {
          cmp = a.createdAt.localeCompare(b.createdAt);
        }
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    const summaryRaw = calculateCashflowSummary(matched);
    const totalCount = matched.length;

    let items = matched;
    if (filter.page !== undefined && filter.pageSize !== undefined && filter.pageSize > 0) {
      const start = Math.max(0, (filter.page - 1) * filter.pageSize);
      items = matched.slice(start, start + filter.pageSize);
    }

    return ok({
      items,
      totalCount,
      summary: {
        totalIncome: summaryRaw.totalIncome,
        totalExpense: summaryRaw.totalExpense,
        netCashflow: summaryRaw.netCashflow,
      },
    });
  } catch (error) {
    return mapDexieError(error);
  }
}

export async function bulkDeleteTransactions(
  ids: string[],
  database: FinoraDatabase = db
): Promise<ServiceResult<{ deletedCount: number }>> {
  const uniqueIds = Array.from(new Set(ids.filter((id) => id.trim().length > 0)));
  if (uniqueIds.length === 0) {
    return err('VALIDATION_ERROR', 'Pilih minimal satu transaksi untuk dihapus.');
  }

  try {
    const deletedCount = await database.transaction('rw', database.transactions, async () => {
      const existing = await database.transactions.bulkGet(uniqueIds);
      const existingIds = existing
        .filter((tx): tx is TransactionRecord => Boolean(tx))
        .map((tx) => tx.id);
      if (existingIds.length === 0) {
        return 0;
      }
      await database.transactions.bulkDelete(existingIds);
      return existingIds.length;
    });
    return ok({ deletedCount });
  } catch (error) {
    return mapDexieError(error);
  }
}

export async function bulkUpdateTransactionsAccount(
  ids: string[],
  accountId: string,
  database: FinoraDatabase = db
): Promise<ServiceResult<{ updatedCount: number }>> {
  const uniqueIds = Array.from(new Set(ids.filter((id) => id.trim().length > 0)));
  if (uniqueIds.length === 0) {
    return err('VALIDATION_ERROR', 'Pilih minimal satu transaksi untuk dipindahkan.');
  }
  if (!accountId.trim()) {
    return err('VALIDATION_ERROR', 'Pilih akun tujuan.');
  }

  try {
    const updatedCount = await database.transaction(
      'rw',
      database.accounts,
      database.transactions,
      async () => {
        const account = await database.accounts.get(accountId);
        if (!account) {
          throw new ServiceDomainError({
            code: 'NOT_FOUND',
            message: 'Akun tujuan tidak ditemukan.',
          });
        }
        if (account.isArchived) {
          throw new ServiceDomainError({
            code: 'BUSINESS_RULE_VIOLATION',
            message: 'Akun yang sudah diarsipkan tidak dapat dipilih.',
          });
        }

        const existing = await database.transactions.bulkGet(uniqueIds);
        const nowIso = new Date().toISOString();
        const toPut: TransactionRecord[] = [];
        for (const tx of existing) {
          if (!tx) continue;
          toPut.push({
            ...tx,
            accountId,
            updatedAt: nowIso,
          });
        }
        if (toPut.length > 0) {
          await database.transactions.bulkPut(toPut);
        }
        return toPut.length;
      }
    );

    return ok({ updatedCount });
  } catch (error) {
    return mapDexieError(error);
  }
}

export async function bulkUpdateTransactionsCategory(
  ids: string[],
  categoryId: string,
  database: FinoraDatabase = db
): Promise<ServiceResult<{ updatedCount: number }>> {
  const uniqueIds = Array.from(new Set(ids.filter((id) => id.trim().length > 0)));
  if (uniqueIds.length === 0) {
    return err('VALIDATION_ERROR', 'Pilih minimal satu transaksi untuk diubah kategorinya.');
  }
  if (!categoryId.trim()) {
    return err('VALIDATION_ERROR', 'Pilih kategori tujuan.');
  }

  try {
    const updatedCount = await database.transaction(
      'rw',
      database.categories,
      database.transactions,
      async () => {
        const category = await database.categories.get(categoryId);
        if (!category) {
          throw new ServiceDomainError({
            code: 'NOT_FOUND',
            message: 'Kategori tujuan tidak ditemukan.',
          });
        }
        if (category.isArchived) {
          throw new ServiceDomainError({
            code: 'BUSINESS_RULE_VIOLATION',
            message: 'Kategori yang sudah diarsipkan tidak dapat dipilih.',
          });
        }

        const existing = await database.transactions.bulkGet(uniqueIds);
        const validTxs = existing.filter((tx): tx is TransactionRecord => Boolean(tx));
        if (validTxs.some((tx) => tx.type !== category.type)) {
          throw new ServiceDomainError({
            code: 'BUSINESS_RULE_VIOLATION',
            message:
              'Semua transaksi terpilih harus memiliki tipe yang sama dengan kategori tujuan.',
          });
        }

        const nowIso = new Date().toISOString();
        const toPut = validTxs.map((tx) => ({
          ...tx,
          categoryId,
          updatedAt: nowIso,
        }));
        if (toPut.length > 0) {
          await database.transactions.bulkPut(toPut);
        }
        return toPut.length;
      }
    );

    return ok({ updatedCount });
  } catch (error) {
    return mapDexieError(error);
  }
}
