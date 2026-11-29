import { db, type FinoraDatabase } from '@/db/database';
import type {
  DebtPaymentRecord,
  DebtRecord,
  DebtView,
  TransactionRecord,
  TransactionType,
} from '@/db/types';
import { ACCOUNT_TYPE_DEFAULT_PAYMENT_METHOD } from '@/domain/constants';
import { getLocalToday } from '@/domain/dates';
import {
  CreateDebtSchema,
  RecordDebtPaymentSchema,
  UpdateDebtSchema,
  type CreateDebtInput,
  type RecordDebtPaymentInput,
  type UpdateDebtInput,
} from '@/schemas/debtSchema';
import {
  err,
  generateUuid,
  mapDexieError,
  mapZodError,
  ok,
  ServiceDomainError,
  type ServiceResult,
} from './errors';

export interface DebtSummary {
  totalPayableRemaining: number;
  totalReceivableRemaining: number;
  netPosition: number;
  overdueCount: number;
}

export async function listDebts(
  today: string = getLocalToday(),
  database: FinoraDatabase = db
): Promise<ServiceResult<{ items: DebtView[]; summary: DebtSummary }>> {
  try {
    const debts = await database.debts.toArray();
    debts.sort((a, b) => {
      if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
      if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      if (a.dueDate) return -1;
      if (b.dueDate) return 1;
      return b.createdAt.localeCompare(a.createdAt);
    });

    let totalPayableRemaining = 0;
    let totalReceivableRemaining = 0;
    let overdueCount = 0;

    const items: DebtView[] = debts.map((d) => {
      const remainingAmount = Math.max(0, d.totalAmount - d.paidAmount);
      const progressPct =
        d.totalAmount > 0
          ? Math.min(100, Math.round((d.paidAmount / d.totalAmount) * 1000) / 10)
          : 0;
      const isOverdue = Boolean(
        d.status === 'open' && d.dueDate && d.dueDate < today && remainingAmount > 0
      );

      if (d.status === 'open') {
        if (d.direction === 'payable') totalPayableRemaining += remainingAmount;
        else totalReceivableRemaining += remainingAmount;
        if (isOverdue) overdueCount += 1;
      }

      return {
        ...d,
        remainingAmount,
        progressPct,
        isOverdue,
      };
    });

    return ok({
      items,
      summary: {
        totalPayableRemaining,
        totalReceivableRemaining,
        netPosition: totalReceivableRemaining - totalPayableRemaining,
        overdueCount,
      },
    });
  } catch (error) {
    return mapDexieError(error);
  }
}

export async function listDebtPayments(
  debtId: string,
  database: FinoraDatabase = db
): Promise<ServiceResult<DebtPaymentRecord[]>> {
  try {
    const payments = await database.debtPayments
      .where('debtId')
      .equals(debtId)
      .toArray();
    payments.sort(
      (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
    );
    return ok(payments);
  } catch (error) {
    return mapDexieError(error);
  }
}

export async function createDebt(
  input: CreateDebtInput,
  database: FinoraDatabase = db
): Promise<ServiceResult<DebtRecord>> {
  const parsed = CreateDebtSchema.safeParse(input);
  if (!parsed.success) {
    return mapZodError(parsed.error);
  }

  const data = parsed.data;
  try {
    const nowIso = new Date().toISOString();
    const record: DebtRecord = {
      id: generateUuid(),
      personName: data.personName,
      direction: data.direction,
      totalAmount: data.totalAmount,
      paidAmount: 0,
      dueDate: data.dueDate ?? null,
      status: 'open',
      note: data.note,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await database.debts.add(record);
    return ok(record);
  } catch (error) {
    return mapDexieError(error);
  }
}

export async function updateDebt(
  id: string,
  input: UpdateDebtInput,
  database: FinoraDatabase = db
): Promise<ServiceResult<DebtRecord>> {
  const parsed = UpdateDebtSchema.safeParse(input);
  if (!parsed.success) {
    return mapZodError(parsed.error);
  }

  const data = parsed.data;
  try {
    const updated = await database.transaction('rw', database.debts, async () => {
      const existing = await database.debts.get(id);
      if (!existing) {
        throw new ServiceDomainError({
          code: 'NOT_FOUND',
          message: 'Catatan utang/piutang tidak ditemukan.',
        });
      }
      if (data.totalAmount < existing.paidAmount) {
        throw new ServiceDomainError({
          code: 'BUSINESS_RULE_VIOLATION',
          message: 'Total nominal tidak boleh lebih kecil dari jumlah yang sudah dibayar.',
          fieldErrors: {
            totalAmount: ['Minimal sama dengan total cicilan yang sudah dibayar.'],
          },
        });
      }

      const nextStatus =
        existing.paidAmount >= data.totalAmount ? 'settled' : 'open';

      const nextRecord: DebtRecord = {
        ...existing,
        personName: data.personName,
        direction: data.direction,
        totalAmount: data.totalAmount,
        dueDate: data.dueDate ?? null,
        status: nextStatus,
        note: data.note,
        updatedAt: new Date().toISOString(),
      };

      await database.debts.put(nextRecord);
      return nextRecord;
    });

    return ok(updated);
  } catch (error) {
    return mapDexieError(error);
  }
}

export async function recordDebtPayment(
  input: RecordDebtPaymentInput,
  database: FinoraDatabase = db
): Promise<
  ServiceResult<{
    debt: DebtRecord;
    payment: DebtPaymentRecord;
    transaction: TransactionRecord | null;
  }>
> {
  const parsed = RecordDebtPaymentSchema.safeParse(input);
  if (!parsed.success) {
    return mapZodError(parsed.error);
  }

  const data = parsed.data;
  try {
    const result = await database.transaction(
      'rw',
      database.debts,
      database.debtPayments,
      database.accounts,
      database.categories,
      database.transactions,
      async () => {
        const debt = await database.debts.get(data.debtId);
        if (!debt) {
          throw new ServiceDomainError({
            code: 'NOT_FOUND',
            message: 'Catatan utang/piutang tidak ditemukan.',
          });
        }

        const remaining = Math.max(0, debt.totalAmount - debt.paidAmount);
        if (remaining === 0 || debt.status === 'settled') {
          throw new ServiceDomainError({
            code: 'BUSINESS_RULE_VIOLATION',
            message: 'Catatan ini sudah lunas sepenuhnya.',
          });
        }

        if (data.amount > remaining) {
          throw new ServiceDomainError({
            code: 'VALIDATION_ERROR',
            message: 'Nominal pembayaran melebihi sisa yang belum lunas.',
            fieldErrors: { amount: ['Nominal melebihi sisa tagihan.'] },
          });
        }

        const nowIso = new Date().toISOString();
        let createdTx: TransactionRecord | null = null;
        let linkedAccountId: string | null = null;

        if (data.syncToAccount) {
          if (!data.accountId) {
            throw new ServiceDomainError({
              code: 'VALIDATION_ERROR',
              message: 'Pilih akun untuk mencatat mutasi saldo.',
              fieldErrors: { accountId: ['Pilih akun terkait.'] },
            });
          }

          const account = await database.accounts.get(data.accountId);
          if (!account || account.isArchived) {
            throw new ServiceDomainError({
              code: 'BUSINESS_RULE_VIOLATION',
              message: 'Akun yang dipilih tidak ditemukan atau sudah diarsipkan.',
            });
          }

          const txType: TransactionType =
            debt.direction === 'payable' ? 'expense' : 'income';
          const fallbackCatId =
            txType === 'income' ? 'cat-sys-inc-other' : 'cat-sys-exp-other';
          const categories = await database.categories.toArray();
          const chosenCategory =
            categories.find((c) => c.id === fallbackCatId && !c.isArchived) ??
            categories.find((c) => c.type === txType && !c.isArchived);

          if (!chosenCategory) {
            throw new ServiceDomainError({
              code: 'NOT_FOUND',
              message: `Tidak ada kategori ${
                txType === 'income' ? 'pemasukan' : 'pengeluaran'
              } aktif untuk sinkronisasi saldo.`,
            });
          }

          linkedAccountId = account.id;
          const defaultTxNote =
            debt.direction === 'payable'
              ? `Bayar utang ke ${debt.personName}`
              : `Terima piutang dari ${debt.personName}`;

          const txRecord: TransactionRecord = {
            id: generateUuid(),
            type: txType,
            amount: data.amount,
            categoryId: chosenCategory.id,
            accountId: account.id,
            date: data.date,
            note: data.note || defaultTxNote,
            paymentMethod: ACCOUNT_TYPE_DEFAULT_PAYMENT_METHOD[account.type],
            recurringRuleId: null,
            recurringOccurrenceDate: null,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          createdTx = txRecord;
          await database.transactions.add(txRecord);
        }

        const payment: DebtPaymentRecord = {
          id: generateUuid(),
          debtId: debt.id,
          amount: data.amount,
          date: data.date,
          accountId: linkedAccountId,
          transactionId: createdTx?.id ?? null,
          note: data.note,
          createdAt: nowIso,
        };
        await database.debtPayments.add(payment);

        const nextPaidAmount = debt.paidAmount + data.amount;
        const nextStatus =
          nextPaidAmount >= debt.totalAmount ? 'settled' : 'open';
        const updatedDebt: DebtRecord = {
          ...debt,
          paidAmount: nextPaidAmount,
          status: nextStatus,
          updatedAt: nowIso,
        };
        await database.debts.put(updatedDebt);

        return {
          debt: updatedDebt,
          payment,
          transaction: createdTx,
        };
      }
    );

    return ok(result);
  } catch (error) {
    return mapDexieError(error);
  }
}

export async function deleteDebt(
  id: string,
  database: FinoraDatabase = db
): Promise<ServiceResult<{ deletedId: string }>> {
  try {
    const existing = await database.debts.get(id);
    if (!existing) {
      return err('NOT_FOUND', 'Catatan utang/piutang tidak ditemukan.');
    }

    await database.transaction(
      'rw',
      database.debts,
      database.debtPayments,
      async () => {
        await database.debtPayments.where('debtId').equals(id).delete();
        await database.debts.delete(id);
      }
    );

    return ok({ deletedId: id });
  } catch (error) {
    return mapDexieError(error);
  }
}
