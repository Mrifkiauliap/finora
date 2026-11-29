import { db, type FinoraDatabase } from '@/db/database';
import type { PaymentMethod, TransactionRecord, TransactionType } from '@/db/types';
import {
  ACCOUNT_TYPE_DEFAULT_PAYMENT_METHOD,
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
} from '@/domain/constants';
import {
  parseFlexibleDate,
  parseFlexibleIdrAmount,
  parseTransactionTypeCell,
  type CsvColumnMapping,
} from '@/domain/csvParser';
import {
  err,
  generateUuid,
  mapDexieError,
  ok,
  type ServiceResult,
} from './errors';

export interface ImportPreviewRow {
  rowNumber: number;
  valid: boolean;
  isDuplicate: boolean;
  error: string | null;
  date: string;
  type: TransactionType;
  amount: number;
  categoryId: string;
  categoryName: string;
  accountId: string;
  accountName: string;
  paymentMethod: PaymentMethod;
  note: string;
}

function makeTxSignature(date: string, type: TransactionType, amount: number, note: string) {
  return `${date}|${type}|${amount}|${note.trim().toLowerCase()}`;
}

function stripFormulaPrefix(value: string): string {
  return value.trim().replace(/^'(?=[=+\-@\t\r])/, '');
}

function resolvePaymentMethod(
  raw: string | undefined,
  fallback: PaymentMethod
): PaymentMethod {
  if (!raw) return fallback;
  const cleaned = stripFormulaPrefix(raw).toLowerCase();
  if ((PAYMENT_METHODS as readonly string[]).includes(cleaned)) {
    return cleaned as PaymentMethod;
  }
  for (const method of PAYMENT_METHODS) {
    if (PAYMENT_METHOD_LABELS[method].toLowerCase() === cleaned) {
      return method;
    }
  }
  return fallback;
}

export async function buildCsvImportPreview(
  params: {
    rows: string[][];
    mapping: CsvColumnMapping;
    defaultAccountId: string;
    defaultExpenseCategoryId: string;
    defaultIncomeCategoryId: string;
  },
  database: FinoraDatabase = db
): Promise<
  ServiceResult<{
    items: ImportPreviewRow[];
    validCount: number;
    duplicateCount: number;
    invalidCount: number;
  }>
> {
  try {
    const [accounts, categories, existingTxs] = await Promise.all([
      database.accounts.toArray(),
      database.categories.toArray(),
      database.transactions.toArray(),
    ]);

    const activeAccounts = accounts.filter((a) => !a.isArchived);
    const defaultAccount =
      activeAccounts.find((a) => a.id === params.defaultAccountId) ?? activeAccounts[0];
    if (!defaultAccount) {
      return err('NOT_FOUND', 'Tidak ada akun aktif untuk tujuan impor CSV.');
    }

    const activeCategories = categories.filter((c) => !c.isArchived);
    const fallbackExpenseCat =
      activeCategories.find(
        (c) => c.id === params.defaultExpenseCategoryId && c.type === 'expense'
      ) ?? activeCategories.find((c) => c.type === 'expense');
    const fallbackIncomeCat =
      activeCategories.find(
        (c) => c.id === params.defaultIncomeCategoryId && c.type === 'income'
      ) ?? activeCategories.find((c) => c.type === 'income');

    const accountByName = new Map(
      activeAccounts.map((a) => [a.name.trim().toLowerCase(), a])
    );
    const categoryByKey = new Map(
      activeCategories.map((c) => [`${c.type}::${c.name.trim().toLowerCase()}`, c])
    );
    const existingSignatures = new Set(
      existingTxs.map((tx) => makeTxSignature(tx.date, tx.type, tx.amount, tx.note))
    );

    const items: ImportPreviewRow[] = [];
    let validCount = 0;
    let duplicateCount = 0;
    let invalidCount = 0;

    for (let i = 0; i < params.rows.length; i++) {
      const row = params.rows[i]!;
      const rowNumber = i + 2;

      const rawDate = row[params.mapping.dateCol] ?? '';
      const rawAmount = row[params.mapping.amountCol] ?? '';
      const rawType =
        params.mapping.typeCol !== null ? (row[params.mapping.typeCol] ?? '') : '';
      const rawCategory =
        params.mapping.categoryCol !== null ? (row[params.mapping.categoryCol] ?? '') : '';
      const rawAccount =
        params.mapping.accountCol !== null ? (row[params.mapping.accountCol] ?? '') : '';
      const rawNote =
        params.mapping.noteCol !== null ? (row[params.mapping.noteCol] ?? '') : '';
      const rawPayment =
        params.mapping.paymentMethodCol !== null
          ? (row[params.mapping.paymentMethodCol] ?? '')
          : '';

      const parsedDate = parseFlexibleDate(rawDate);
      const parsedAmount = parseFlexibleIdrAmount(rawAmount);

      const type: TransactionType = parseTransactionTypeCell(
        rawType,
        parsedAmount?.isNegative ?? false
      );

      const matchedAcc = rawAccount
        ? accountByName.get(stripFormulaPrefix(rawAccount).toLowerCase())
        : undefined;
      const targetAccount = matchedAcc ?? defaultAccount;

      const matchedCat = rawCategory
        ? categoryByKey.get(`${type}::${stripFormulaPrefix(rawCategory).toLowerCase()}`)
        : undefined;
      const targetCategory =
        matchedCat ?? (type === 'income' ? fallbackIncomeCat : fallbackExpenseCat);

      const note = stripFormulaPrefix(rawNote).slice(0, 200);
      const paymentMethod = resolvePaymentMethod(
        rawPayment,
        ACCOUNT_TYPE_DEFAULT_PAYMENT_METHOD[targetAccount.type]
      );

      let rowError: string | null = null;
      if (!parsedDate) {
        rowError = `Format tanggal tidak dikenali ("${rawDate}")`;
      } else if (!parsedAmount) {
        rowError = `Nominal tidak valid ("${rawAmount}")`;
      } else if (!targetCategory) {
        rowError = `Kategori ${type === 'income' ? 'pemasukan' : 'pengeluaran'} tidak tersedia.`;
      }

      const valid = rowError === null;
      const sig =
        valid && parsedDate && parsedAmount
          ? makeTxSignature(parsedDate, type, parsedAmount.amount, note)
          : '';
      const isDuplicate = valid && existingSignatures.has(sig);

      if (!valid) {
        invalidCount++;
      } else {
        if (isDuplicate) duplicateCount++;
        validCount++;
      }

      items.push({
        rowNumber,
        valid,
        isDuplicate,
        error: rowError,
        date: parsedDate ?? rawDate,
        type,
        amount: parsedAmount?.amount ?? 0,
        categoryId: targetCategory?.id ?? '',
        categoryName: targetCategory?.name ?? 'Tidak tersedia',
        accountId: targetAccount.id,
        accountName: targetAccount.name,
        paymentMethod,
        note,
      });
    }

    return ok({ items, validCount, duplicateCount, invalidCount });
  } catch (error) {
    return mapDexieError(error);
  }
}

export async function commitCsvImport(
  rows: ImportPreviewRow[],
  options: { skipDuplicates: boolean },
  database: FinoraDatabase = db
): Promise<ServiceResult<{ importedCount: number; skippedDuplicates: number }>> {
  const skippedDuplicates = options.skipDuplicates
    ? rows.filter((r) => r.valid && r.isDuplicate).length
    : 0;
  const toInsert = rows.filter(
    (r) => r.valid && (!options.skipDuplicates || !r.isDuplicate)
  );

  if (toInsert.length === 0) {
    return err('VALIDATION_ERROR', 'Tidak ada baris transaksi valid yang siap diimpor.');
  }

  try {
    const nowIso = new Date().toISOString();
    const records: TransactionRecord[] = toInsert.map((r) => ({
      id: generateUuid(),
      type: r.type,
      amount: r.amount,
      categoryId: r.categoryId,
      accountId: r.accountId,
      date: r.date,
      note: r.note,
      paymentMethod: r.paymentMethod,
      recurringRuleId: null,
      recurringOccurrenceDate: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    }));

    await database.transaction('rw', database.transactions, async () => {
      await database.transactions.bulkAdd(records);
    });

    return ok({
      importedCount: records.length,
      skippedDuplicates,
    });
  } catch (error) {
    return mapDexieError(error);
  }
}
