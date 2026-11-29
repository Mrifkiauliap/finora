import { addDays, format } from 'date-fns';
import type {
  AccountRecord,
  BudgetRecord,
  CategoryRecord,
  RecurringTransactionRecord,
  TransactionRecord,
} from '@/db/types';
import {
  computeNextOccurrenceDate,
  formatIndonesianDate,
  getCalendarDaysDifference,
  getLocalToday,
  getMonthDateBounds,
  parseLocalDate,
} from './dates';

export type ForecastHorizonDays = 7 | 30 | 90;

export interface ForecastScenarioInput {
  expenseDeltaPct: number;
  monthlyExtraIncome: number;
  monthlyExtraExpense: number;
}

export interface ForecastDayPoint {
  date: string;
  label: string;
  baselineBalance: number;
  scenarioBalance: number;
  recurringIncome: number;
  recurringExpense: number;
  baselineDailySpend: number;
}

export interface BudgetExhaustionItem {
  budgetId: string;
  categoryName: string;
  categoryColor: string;
  limitAmount: number;
  spentAmount: number;
  dailyBurnRate: number;
  status: 'exceeded' | 'at_risk' | 'safe';
  projectedExhaustionDate: string | null;
  daysUntilExhausted: number | null;
}

export interface UpcomingObligationItem {
  ruleId: string;
  date: string;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  accountName: string;
  amount: number;
  note: string;
}

export interface ForecastResult {
  today: string;
  horizonDays: ForecastHorizonDays;
  startingBalance: number;
  avgDailyDiscretionaryExpense: number;
  endBaselineBalance: number;
  endScenarioBalance: number;
  projectedRecurringIncome: number;
  projectedRecurringExpense: number;
  lowestBaselineBalance: number;
  lowestBaselineDate: string;
  dailyPoints: ForecastDayPoint[];
  budgetExhaustions: BudgetExhaustionItem[];
  upcomingObligations: UpcomingObligationItem[];
}

export function estimateDailyDiscretionarySpend(
  transactions: TransactionRecord[],
  today: string = getLocalToday(),
  lookbackDays = 30
): number {
  const safeDays = Math.max(1, lookbackDays);
  const startDt = addDays(parseLocalDate(today), -(safeDays - 1));
  const startDate = format(startDt, 'yyyy-MM-dd');

  let total = 0;
  for (const tx of transactions) {
    if (
      tx.type === 'expense' &&
      !tx.recurringRuleId &&
      tx.date >= startDate &&
      tx.date <= today
    ) {
      total += tx.amount;
    }
  }

  return Math.round(total / safeDays);
}

export function projectRecurringInRange(
  rule: Pick<
    RecurringTransactionRecord,
    'isActive' | 'frequency' | 'interval' | 'anchorDay' | 'startDate' | 'endDate' | 'nextRunDate'
  >,
  startDate: string,
  endDate: string
): string[] {
  if (!rule.isActive || rule.nextRunDate > endDate) {
    return [];
  }

  const dates: string[] = [];
  let cursor = rule.nextRunDate;
  const maxSteps = 400;

  for (let i = 0; i < maxSteps; i++) {
    if (cursor > endDate) break;
    if (rule.endDate && cursor > rule.endDate) break;

    if (cursor >= startDate) {
      dates.push(cursor);
    }

    const next = computeNextOccurrenceDate(rule, cursor);
    if (next <= cursor) break;
    cursor = next;
  }

  return dates;
}

export function buildBudgetExhaustionPredictions(params: {
  budgets: BudgetRecord[];
  transactions: TransactionRecord[];
  categories: CategoryRecord[];
  month: string;
  today: string;
}): BudgetExhaustionItem[] {
  const { startDate: monthStart, endDate: monthEnd } = getMonthDateBounds(params.month);
  const effectiveToday =
    params.today < monthStart
      ? monthStart
      : params.today > monthEnd
      ? monthEnd
      : params.today;
  const elapsedDays = Math.max(
    1,
    getCalendarDaysDifference(effectiveToday, monthStart) + 1
  );

  const categoryMap = new Map(params.categories.map((c) => [c.id, c]));
  const spentByCategory = new Map<string, number>();

  for (const tx of params.transactions) {
    if (tx.type === 'expense' && tx.date >= monthStart && tx.date <= monthEnd) {
      spentByCategory.set(
        tx.categoryId,
        (spentByCategory.get(tx.categoryId) ?? 0) + tx.amount
      );
    }
  }

  const items: BudgetExhaustionItem[] = params.budgets.map((b) => {
    const cat = categoryMap.get(b.categoryId);
    const spentAmount = spentByCategory.get(b.categoryId) ?? 0;
    const dailyBurnRate = Math.round(spentAmount / elapsedDays);

    if (spentAmount >= b.limitAmount) {
      return {
        budgetId: b.id,
        categoryName: cat?.name ?? 'Kategori',
        categoryColor: cat?.color ?? '#94A3B8',
        limitAmount: b.limitAmount,
        spentAmount,
        dailyBurnRate,
        status: 'exceeded',
        projectedExhaustionDate: effectiveToday,
        daysUntilExhausted: 0,
      };
    }

    if (dailyBurnRate <= 0) {
      return {
        budgetId: b.id,
        categoryName: cat?.name ?? 'Kategori',
        categoryColor: cat?.color ?? '#94A3B8',
        limitAmount: b.limitAmount,
        spentAmount,
        dailyBurnRate: 0,
        status: 'safe',
        projectedExhaustionDate: null,
        daysUntilExhausted: null,
      };
    }

    const remainingLimit = b.limitAmount - spentAmount;
    const daysUntilExhausted = Math.ceil(remainingLimit / dailyBurnRate);
    const projectedDate = format(
      addDays(parseLocalDate(effectiveToday), daysUntilExhausted),
      'yyyy-MM-dd'
    );
    const status = projectedDate <= monthEnd ? 'at_risk' : 'safe';

    return {
      budgetId: b.id,
      categoryName: cat?.name ?? 'Kategori',
      categoryColor: cat?.color ?? '#94A3B8',
      limitAmount: b.limitAmount,
      spentAmount,
      dailyBurnRate,
      status,
      projectedExhaustionDate: projectedDate,
      daysUntilExhausted,
    };
  });

  const priority = { exceeded: 0, at_risk: 1, safe: 2 } as const;
  return items.sort(
    (a, b) =>
      priority[a.status] - priority[b.status] ||
      (a.daysUntilExhausted ?? 9999) - (b.daysUntilExhausted ?? 9999)
  );
}

export function computeCashflowForecast(params: {
  today: string;
  horizonDays: ForecastHorizonDays;
  startingBalance: number;
  transactions: TransactionRecord[];
  recurringRules: RecurringTransactionRecord[];
  categories: CategoryRecord[];
  accounts: AccountRecord[];
  budgets: BudgetRecord[];
  scenario?: ForecastScenarioInput;
}): ForecastResult {
  const { today, horizonDays, startingBalance } = params;
  const scenario: ForecastScenarioInput = params.scenario ?? {
    expenseDeltaPct: 0,
    monthlyExtraIncome: 0,
    monthlyExtraExpense: 0,
  };

  const todayDt = parseLocalDate(today);
  const startProjDate = format(addDays(todayDt, 1), 'yyyy-MM-dd');
  const endProjDate = format(addDays(todayDt, horizonDays), 'yyyy-MM-dd');

  const avgDailyDiscretionaryExpense = estimateDailyDiscretionarySpend(
    params.transactions,
    today,
    30
  );

  const categoryMap = new Map(params.categories.map((c) => [c.id, c]));
  const accountMap = new Map(params.accounts.map((a) => [a.id, a]));

  const recurringByDate = new Map<string, { income: number; expense: number }>();
  const upcomingObligations: UpcomingObligationItem[] = [];
  let projectedRecurringIncome = 0;
  let projectedRecurringExpense = 0;

  for (const rule of params.recurringRules) {
    if (!rule.isActive) continue;
    const dates = projectRecurringInRange(rule, startProjDate, endProjDate);
    for (const d of dates) {
      const bucket = recurringByDate.get(d) ?? { income: 0, expense: 0 };
      if (rule.type === 'income') {
        bucket.income += rule.amount;
        projectedRecurringIncome += rule.amount;
      } else {
        bucket.expense += rule.amount;
        projectedRecurringExpense += rule.amount;

        const cat = categoryMap.get(rule.categoryId);
        const acc = accountMap.get(rule.accountId);
        upcomingObligations.push({
          ruleId: rule.id,
          date: d,
          categoryName: cat?.name ?? 'Tagihan',
          categoryIcon: cat?.icon ?? 'repeat',
          categoryColor: cat?.color ?? '#F59E0B',
          accountName: acc?.name ?? 'Akun',
          amount: rule.amount,
          note: rule.note,
        });
      }
      recurringByDate.set(d, bucket);
    }
  }

  upcomingObligations.sort(
    (a, b) => a.date.localeCompare(b.date) || b.amount - a.amount
  );

  const scenarioDailySpend = Math.max(
    0,
    Math.round(avgDailyDiscretionaryExpense * (1 + scenario.expenseDeltaPct / 100))
  );
  const scenarioDailyNetExtra =
    (scenario.monthlyExtraIncome - scenario.monthlyExtraExpense) / 30;

  const dailyPoints: ForecastDayPoint[] = [
    {
      date: today,
      label: formatIndonesianDate(today, 'd MMM'),
      baselineBalance: startingBalance,
      scenarioBalance: startingBalance,
      recurringIncome: 0,
      recurringExpense: 0,
      baselineDailySpend: 0,
    },
  ];

  let runningBaseline = startingBalance;
  let runningScenarioFloat = startingBalance;
  let lowestBaselineBalance = startingBalance;
  let lowestBaselineDate = today;

  for (let dayOffset = 1; dayOffset <= horizonDays; dayOffset++) {
    const d = format(addDays(todayDt, dayOffset), 'yyyy-MM-dd');
    const rec = recurringByDate.get(d) ?? { income: 0, expense: 0 };

    runningBaseline += rec.income - rec.expense - avgDailyDiscretionaryExpense;
    runningScenarioFloat +=
      rec.income - rec.expense - scenarioDailySpend + scenarioDailyNetExtra;

    if (runningBaseline < lowestBaselineBalance) {
      lowestBaselineBalance = runningBaseline;
      lowestBaselineDate = d;
    }

    dailyPoints.push({
      date: d,
      label: formatIndonesianDate(d, 'd MMM'),
      baselineBalance: Math.round(runningBaseline),
      scenarioBalance: Math.round(runningScenarioFloat),
      recurringIncome: rec.income,
      recurringExpense: rec.expense,
      baselineDailySpend: avgDailyDiscretionaryExpense,
    });
  }

  const lastPoint = dailyPoints[dailyPoints.length - 1]!;
  const budgetExhaustions = buildBudgetExhaustionPredictions({
    budgets: params.budgets,
    transactions: params.transactions,
    categories: params.categories,
    month: today.slice(0, 7),
    today,
  });

  return {
    today,
    horizonDays,
    startingBalance,
    avgDailyDiscretionaryExpense,
    endBaselineBalance: lastPoint.baselineBalance,
    endScenarioBalance: lastPoint.scenarioBalance,
    projectedRecurringIncome,
    projectedRecurringExpense,
    lowestBaselineBalance,
    lowestBaselineDate,
    dailyPoints,
    budgetExhaustions,
    upcomingObligations,
  };
}
