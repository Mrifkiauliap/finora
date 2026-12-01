import { db, type FinoraDatabase } from '@/db/database';
import type { TransactionType } from '@/db/types';
import { mapDexieError, ok, type ServiceResult } from './errors';

export type IntegrityEntityType = 'transaction' | 'goal' | 'debt' | 'recurring';

export interface IntegrityIssue {
  id: string;
  severity: 'warning' | 'error';
  entity: IntegrityEntityType;
  title: string;
  detail: string;
  autoFixable: boolean;
}

export interface IntegrityReport {
  checkedAt: string;
  totalRecords: number;
  issues: IntegrityIssue[];
  fixableCount: number;
}

function pickFallbackAccountId(accounts: Array<{ id: string; isArchived: boolean }>): string | null {
  const sysCash = accounts.find((a) => a.id === 'acc-sys-cash');
  if (sysCash) return sysCash.id;
  const active = accounts.find((a) => !a.isArchived);
  if (active) return active.id;
  return accounts[0]?.id ?? null;
}

function pickFallbackCategoryId(
  categories: Array<{ id: string; type: TransactionType; isArchived: boolean }>,
  type: TransactionType
): string | null {
  const sysId = type === 'income' ? 'cat-sys-other-income' : 'cat-sys-other-expense';
  const sysCat = categories.find((c) => c.id === sysId);
  if (sysCat) return sysCat.id;
  const active = categories.find((c) => c.type === type && !c.isArchived);
  if (active) return active.id;
  return categories.find((c) => c.type === type)?.id ?? null;
}

export async function runDataIntegrityCheck(
  database: FinoraDatabase = db
): Promise<ServiceResult<IntegrityReport>> {
  try {
    const [
      accounts,
      categories,
      transactions,
      goals,
      goalContributions,
      debts,
      debtPayments,
      recurringRules,
    ] = await Promise.all([
      database.accounts.toArray(),
      database.categories.toArray(),
      database.transactions.toArray(),
      database.financialGoals.toArray(),
      database.goalContributions.toArray(),
      database.debts.toArray(),
      database.debtPayments.toArray(),
      database.recurringTransactions.toArray(),
    ]);

    const accountMap = new Map(accounts.map((a) => [a.id, a]));
    const categoryMap = new Map(categories.map((c) => [c.id, c]));
    const fallbackAccountId = pickFallbackAccountId(accounts);
    const fallbackExpenseCategoryId = pickFallbackCategoryId(categories, 'expense');
    const fallbackIncomeCategoryId = pickFallbackCategoryId(categories, 'income');

    const issues: IntegrityIssue[] = [];

    for (const tx of transactions) {
      if (!accountMap.has(tx.accountId)) {
        issues.push({
          id: `tx-acc-${tx.id}`,
          severity: 'error',
          entity: 'transaction',
          title: 'Transaksi kehilangan referensi akun',
          detail: `Transaksi ${tx.date} (${tx.note || 'Tanpa catatan'}) merujuk accountId "${tx.accountId}" yang tidak ditemukan.`,
          autoFixable: Boolean(fallbackAccountId),
        });
      }

      const cat = categoryMap.get(tx.categoryId);
      const fallbackCatId =
        tx.type === 'income' ? fallbackIncomeCategoryId : fallbackExpenseCategoryId;
      if (!cat) {
        issues.push({
          id: `tx-cat-${tx.id}`,
          severity: 'error',
          entity: 'transaction',
          title: 'Transaksi kehilangan referensi kategori',
          detail: `Transaksi ${tx.date} (${tx.note || 'Tanpa catatan'}) merujuk categoryId "${tx.categoryId}" yang tidak ditemukan.`,
          autoFixable: Boolean(fallbackCatId),
        });
      } else if (cat.type !== tx.type) {
        issues.push({
          id: `tx-cattype-${tx.id}`,
          severity: 'warning',
          entity: 'transaction',
          title: 'Tipe kategori tidak cocok dengan tipe transaksi',
          detail: `Transaksi ${tx.date} bertipe ${tx.type}, tetapi kategori "${cat.name}" bertipe ${cat.type}.`,
          autoFixable: Boolean(fallbackCatId),
        });
      }
    }

    const goalSumMap = new Map<string, number>();
    for (const c of goalContributions) {
      goalSumMap.set(c.goalId, (goalSumMap.get(c.goalId) ?? 0) + c.amount);
    }

    for (const goal of goals) {
      const expectedAmount = Math.max(0, goalSumMap.get(goal.id) ?? 0);
      if (goal.currentAmount !== expectedAmount) {
        issues.push({
          id: `goal-sum-${goal.id}`,
          severity: 'warning',
          entity: 'goal',
          title: `Saldo target "${goal.name}" tidak sinkron`,
          detail: `Tercatat ${goal.currentAmount.toLocaleString('id-ID')}, sedangkan total riwayat kontribusi adalah ${expectedAmount.toLocaleString('id-ID')}.`,
          autoFixable: true,
        });
      }
    }

    const debtSumMap = new Map<string, number>();
    for (const p of debtPayments) {
      debtSumMap.set(p.debtId, (debtSumMap.get(p.debtId) ?? 0) + p.amount);
    }

    for (const debt of debts) {
      const expectedPaid = Math.min(debt.totalAmount, Math.max(0, debtSumMap.get(debt.id) ?? 0));
      const expectedStatus = expectedPaid >= debt.totalAmount ? 'settled' : 'open';
      if (debt.paidAmount !== expectedPaid || debt.status !== expectedStatus) {
        issues.push({
          id: `debt-sum-${debt.id}`,
          severity: 'warning',
          entity: 'debt',
          title: `Status / terbayar utang "${debt.personName}" tidak sinkron`,
          detail: `Tercatat terbayar ${debt.paidAmount.toLocaleString('id-ID')} (${debt.status}), seharusnya ${expectedPaid.toLocaleString('id-ID')} (${expectedStatus}).`,
          autoFixable: true,
        });
      }
    }

    for (const rule of recurringRules) {
      if (!accountMap.has(rule.accountId)) {
        issues.push({
          id: `rec-acc-${rule.id}`,
          severity: 'error',
          entity: 'recurring',
          title: 'Jadwal berulang kehilangan referensi akun',
          detail: `Aturan berulang "${rule.note || rule.id}" merujuk accountId "${rule.accountId}" yang tidak ditemukan.`,
          autoFixable: Boolean(fallbackAccountId),
        });
      }
      const cat = categoryMap.get(rule.categoryId);
      const fallbackCatId =
        rule.type === 'income' ? fallbackIncomeCategoryId : fallbackExpenseCategoryId;
      if (!cat || cat.type !== rule.type) {
        issues.push({
          id: `rec-cat-${rule.id}`,
          severity: 'warning',
          entity: 'recurring',
          title: 'Jadwal berulang kehilangan atau salah tipe kategori',
          detail: `Aturan berulang "${rule.note || rule.id}" memiliki kategori tidak valid.`,
          autoFixable: Boolean(fallbackCatId),
        });
      }
    }

    const totalRecords =
      accounts.length +
      categories.length +
      transactions.length +
      goals.length +
      goalContributions.length +
      debts.length +
      debtPayments.length +
      recurringRules.length;

    return ok({
      checkedAt: new Date().toISOString(),
      totalRecords,
      issues,
      fixableCount: issues.filter((i) => i.autoFixable).length,
    });
  } catch (error) {
    return mapDexieError(error);
  }
}

export async function repairDataIntegrity(
  database: FinoraDatabase = db
): Promise<ServiceResult<{ repairedCount: number }>> {
  try {
    const repairedCount = await database.transaction(
      'rw',
      [
        database.accounts,
        database.categories,
        database.transactions,
        database.financialGoals,
        database.goalContributions,
        database.debts,
        database.debtPayments,
        database.recurringTransactions,
      ],
      async () => {
        const [
          accounts,
          categories,
          transactions,
          goals,
          goalContributions,
          debts,
          debtPayments,
          recurringRules,
        ] = await Promise.all([
          database.accounts.toArray(),
          database.categories.toArray(),
          database.transactions.toArray(),
          database.financialGoals.toArray(),
          database.goalContributions.toArray(),
          database.debts.toArray(),
          database.debtPayments.toArray(),
          database.recurringTransactions.toArray(),
        ]);

        const accountIds = new Set(accounts.map((a) => a.id));
        const categoryMap = new Map(categories.map((c) => [c.id, c]));
        const fallbackAccountId = pickFallbackAccountId(accounts);
        const fallbackExpenseCategoryId = pickFallbackCategoryId(categories, 'expense');
        const fallbackIncomeCategoryId = pickFallbackCategoryId(categories, 'income');
        const nowIso = new Date().toISOString();

        let fixes = 0;

        for (const tx of transactions) {
          let nextAccountId = tx.accountId;
          let nextCategoryId = tx.categoryId;
          let changed = false;

          if (!accountIds.has(tx.accountId) && fallbackAccountId) {
            nextAccountId = fallbackAccountId;
            changed = true;
          }

          const cat = categoryMap.get(tx.categoryId);
          const fallbackCatId =
            tx.type === 'income' ? fallbackIncomeCategoryId : fallbackExpenseCategoryId;
          if ((!cat || cat.type !== tx.type) && fallbackCatId) {
            nextCategoryId = fallbackCatId;
            changed = true;
          }

          if (changed) {
            await database.transactions.update(tx.id, {
              accountId: nextAccountId,
              categoryId: nextCategoryId,
              updatedAt: nowIso,
            });
            fixes += 1;
          }
        }

        const goalSumMap = new Map<string, number>();
        for (const c of goalContributions) {
          goalSumMap.set(c.goalId, (goalSumMap.get(c.goalId) ?? 0) + c.amount);
        }

        for (const goal of goals) {
          const expectedAmount = Math.max(0, goalSumMap.get(goal.id) ?? 0);
          if (goal.currentAmount !== expectedAmount) {
            const nextStatus =
              expectedAmount >= goal.targetAmount
                ? 'completed'
                : goal.status === 'completed'
                ? 'active'
                : goal.status;
            await database.financialGoals.update(goal.id, {
              currentAmount: expectedAmount,
              status: nextStatus,
              updatedAt: nowIso,
            });
            fixes += 1;
          }
        }

        const debtSumMap = new Map<string, number>();
        for (const p of debtPayments) {
          debtSumMap.set(p.debtId, (debtSumMap.get(p.debtId) ?? 0) + p.amount);
        }

        for (const debt of debts) {
          const expectedPaid = Math.min(
            debt.totalAmount,
            Math.max(0, debtSumMap.get(debt.id) ?? 0)
          );
          const expectedStatus = expectedPaid >= debt.totalAmount ? 'settled' : 'open';
          if (debt.paidAmount !== expectedPaid || debt.status !== expectedStatus) {
            await database.debts.update(debt.id, {
              paidAmount: expectedPaid,
              status: expectedStatus,
              updatedAt: nowIso,
            });
            fixes += 1;
          }
        }

        for (const rule of recurringRules) {
          let nextAccountId = rule.accountId;
          let nextCategoryId = rule.categoryId;
          let changed = false;

          if (!accountIds.has(rule.accountId) && fallbackAccountId) {
            nextAccountId = fallbackAccountId;
            changed = true;
          }

          const cat = categoryMap.get(rule.categoryId);
          const fallbackCatId =
            rule.type === 'income' ? fallbackIncomeCategoryId : fallbackExpenseCategoryId;
          if ((!cat || cat.type !== rule.type) && fallbackCatId) {
            nextCategoryId = fallbackCatId;
            changed = true;
          }

          if (changed) {
            await database.recurringTransactions.update(rule.id, {
              accountId: nextAccountId,
              categoryId: nextCategoryId,
              updatedAt: nowIso,
            });
            fixes += 1;
          }
        }

        return fixes;
      }
    );

    return ok({ repairedCount });
  } catch (error) {
    return mapDexieError(error);
  }
}
