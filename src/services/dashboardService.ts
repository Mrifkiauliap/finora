import { db, type FinoraDatabase } from '@/db/database';
import type {
  AccountView,
  BudgetEvaluationView,
  GoalView,
  TransactionView,
} from '@/db/types';
import {
  getLastNMonthsList,
  getLocalToday,
  getMonthDateBounds,
  getMonthShortLabel,
} from '@/domain/dates';
import {
  calculateAccountBalances,
  calculateAvailableBalance,
  calculateBudgetMetrics,
  calculateCashflowSummary,
  calculateGoalMetrics,
  calculateNetBalance,
  calculateTotalAllocatedSavings,
} from '@/domain/financeCalculators';
import {
  calculateFinancialHealthScore,
  calculateSafeToSpend,
  type FinancialHealthResult,
  type SafeToSpendResult,
} from '@/domain/financialHealth';
import { MonthStringSchema } from '@/schemas/commonSchema';
import { mapDexieError, mapZodError, ok, type ServiceResult } from './errors';

export interface MonthlyCashflowPoint {
  month: string;
  label: string;
  income: number;
  expense: number;
  netCashflow: number;
}

export interface DashboardSummary {
  month: string;
  netBalance: number;
  totalAllocatedSavings: number;
  availableBalance: number;
  monthlyIncome: number;
  monthlyExpense: number;
  monthlyNetCashflow: number;
  savingsRatePct: number | null;
  accounts: AccountView[];
  budgetAlerts: BudgetEvaluationView[];
  activeGoals: GoalView[];
  recentTransactions: TransactionView[];
  cashflowTrend6Months: MonthlyCashflowPoint[];
  safeToSpend: SafeToSpendResult;
  financialHealth: FinancialHealthResult;
  totalTransactionCount: number;
  shouldRemindBackup: boolean;
}

export async function getDashboardSummary(
  month: string,
  today: string = getLocalToday(),
  database: FinoraDatabase = db
): Promise<ServiceResult<DashboardSummary>> {
  const parsedMonth = MonthStringSchema.safeParse(month);
  if (!parsedMonth.success) {
    return mapZodError(parsedMonth.error);
  }

  try {
    const [
      allTransactions,
      categories,
      accounts,
      accountTransfers,
      monthBudgets,
      goals,
      recurringRules,
      debts,
      settings,
    ] = await Promise.all([
      database.transactions.toArray(),
      database.categories.toArray(),
      database.accounts.toArray(),
      database.accountTransfers.toArray(),
      database.budgets.where('month').equals(month).toArray(),
      database.financialGoals.toArray(),
      database.recurringTransactions.toArray(),
      database.debts.toArray(),
      database.appSettings.get('default'),
    ]);

    const categoryMap = new Map(categories.map((c) => [c.id, c]));
    const accountMap = new Map(accounts.map((a) => [a.id, a]));
    const { startDate, endDate } = getMonthDateBounds(month);

    const netBalance = calculateNetBalance(allTransactions, accounts, accountTransfers);
    const totalAllocatedSavings = calculateTotalAllocatedSavings(goals);
    const availableBalance = calculateAvailableBalance(netBalance, goals);

    const accountMetrics = calculateAccountBalances(
      accounts,
      allTransactions,
      accountTransfers
    );
    const activeAccounts: AccountView[] = accounts
      .filter((a) => !a.isArchived)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'id-ID'))
      .map((a) => {
        const m = accountMetrics.get(a.id) ?? {
          currentBalance: a.initialBalance,
          totalIncome: 0,
          totalExpense: 0,
          transferIn: 0,
          transferOut: 0,
          transactionCount: 0,
        };
        return { ...a, ...m };
      });

    const monthTxs = allTransactions.filter(
      (t) => t.date >= startDate && t.date <= endDate
    );
    const monthCashflow = calculateCashflowSummary(monthTxs);

    const spentByCategory = new Map<string, number>();
    for (const tx of monthTxs) {
      if (tx.type === 'expense') {
        spentByCategory.set(
          tx.categoryId,
          (spentByCategory.get(tx.categoryId) ?? 0) + tx.amount
        );
      }
    }

    const evaluatedBudgets: BudgetEvaluationView[] = monthBudgets.map((b) => {
      const cat = categoryMap.get(b.categoryId);
      const spent = spentByCategory.get(b.categoryId) ?? 0;
      const metrics = calculateBudgetMetrics(
        b.limitAmount,
        spent,
        b.warningThresholdPct
      );
      return {
        ...b,
        categoryName: cat?.name ?? 'Kategori',
        categoryIcon: cat?.icon ?? 'tag',
        categoryColor: cat?.color ?? '#94A3B8',
        spentAmount: metrics.spentAmount,
        remainingAmount: metrics.remainingAmount,
        utilizationPct: metrics.utilizationPct,
        status: metrics.status,
      };
    });

    const priorityOrder = { exceeded: 0, warning: 1, safe: 2 } as const;
    evaluatedBudgets.sort(
      (a, b) =>
        priorityOrder[a.status] - priorityOrder[b.status] ||
        b.utilizationPct - a.utilizationPct
    );

    const activeGoals: GoalView[] = goals
      .filter((g) => g.status === 'active')
      .map((g) => ({
        ...g,
        ...calculateGoalMetrics(g, today),
      }))
      .sort((a, b) => b.progressPct - a.progressPct)
      .slice(0, 3);

    const sortedTxs = [...allTransactions].sort(
      (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
    );
    const recentTransactions: TransactionView[] = sortedTxs.slice(0, 5).map((tx) => {
      const cat = categoryMap.get(tx.categoryId);
      const acc = accountMap.get(tx.accountId);
      return {
        ...tx,
        categoryName: cat?.name ?? 'Lainnya',
        categoryIcon: cat?.icon ?? 'tag',
        categoryColor: cat?.color ?? '#94A3B8',
        categoryArchived: cat?.isArchived ?? false,
        accountName: acc?.name ?? 'Akun Lainnya',
        accountType: acc?.type ?? 'other',
        accountColor: acc?.color ?? '#94A3B8',
        accountArchived: acc?.isArchived ?? false,
      };
    });

    const trendMonths = getLastNMonthsList(month, 6);
    const monthSums = new Map<string, { income: number; expense: number }>();
    for (const m of trendMonths) {
      monthSums.set(m, { income: 0, expense: 0 });
    }
    for (const tx of allTransactions) {
      const txMonth = tx.date.slice(0, 7);
      const bucket = monthSums.get(txMonth);
      if (bucket) {
        if (tx.type === 'income') bucket.income += tx.amount;
        else bucket.expense += tx.amount;
      }
    }
    const cashflowTrend6Months: MonthlyCashflowPoint[] = trendMonths.map((m) => {
      const b = monthSums.get(m) ?? { income: 0, expense: 0 };
      return {
        month: m,
        label: getMonthShortLabel(m),
        income: b.income,
        expense: b.expense,
        netCashflow: b.income - b.expense,
      };
    });

    const totalTransactionCount = allTransactions.length;
    let shouldRemindBackup = false;
    if (totalTransactionCount >= 10) {
      if (!settings?.lastBackupAt) {
        shouldRemindBackup = true;
      } else {
        const lastMs = Date.parse(settings.lastBackupAt);
        const daysSince = (Date.now() - lastMs) / (1000 * 60 * 60 * 24);
        if (Number.isFinite(daysSince) && daysSince > 30) {
          shouldRemindBackup = true;
        }
      }
    }

    const safeToSpend = calculateSafeToSpend({
      availableBalance,
      recurringRules,
      month,
      today,
    });

    const activeExpenseMonths = cashflowTrend6Months
      .slice(-3)
      .filter((m) => m.expense > 0);
    const avgMonthlyExpense =
      activeExpenseMonths.length > 0
        ? Math.round(
            activeExpenseMonths.reduce((s, m) => s + m.expense, 0) /
              activeExpenseMonths.length
          )
        : monthCashflow.totalExpense;

    const financialHealth = calculateFinancialHealthScore({
      monthlyIncome: monthCashflow.totalIncome,
      monthlyExpense: monthCashflow.totalExpense,
      savingsRatePct: monthCashflow.savingsRatePct,
      budgets: evaluatedBudgets,
      activeGoals,
      totalTransactionCount,
      netBalance,
      avgMonthlyExpense,
      openDebts: debts,
      today,
    });

    return ok({
      month,
      netBalance,
      totalAllocatedSavings,
      availableBalance,
      monthlyIncome: monthCashflow.totalIncome,
      monthlyExpense: monthCashflow.totalExpense,
      monthlyNetCashflow: monthCashflow.netCashflow,
      savingsRatePct: monthCashflow.savingsRatePct,
      accounts: activeAccounts,
      budgetAlerts: evaluatedBudgets,
      activeGoals,
      recentTransactions,
      cashflowTrend6Months,
      safeToSpend,
      financialHealth,
      totalTransactionCount,
      shouldRemindBackup,
    });
  } catch (error) {
    return mapDexieError(error);
  }
}
