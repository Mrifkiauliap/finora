import { addDays, format } from 'date-fns';
import type {
  CategoryRecord,
  RecurringTransactionRecord,
  TransactionRecord,
} from '@/db/types';
import {
  formatIndonesianDate,
  formatIndonesianMonth,
  getCalendarDaysDifference,
  parseLocalDate,
  shiftMonth,
} from './dates';
import { formatIdr } from './money';

export interface BillAnomaly {
  id: string;
  kind: 'upcoming_due' | 'bill_spike';
  severity: 'warning' | 'danger';
  title: string;
  description: string;
  amount: number;
  deltaPercent?: number;
  ruleId?: string;
  categoryId?: string;
}

/**
 * Mendeteksi tagihan berulang yang segera jatuh tempo / terlambat (<= 3 hari)
 * serta lonjakan pengeluaran tagihan/langganan >= 25% dibanding rata-rata 3 bulan sebelumnya.
 */
export function detectBillAnomalies(input: {
  transactions: TransactionRecord[];
  recurringRules: RecurringTransactionRecord[];
  categories: CategoryRecord[];
  today: string;
  referenceMonth?: string;
}): BillAnomaly[] {
  const anomalies: BillAnomaly[] = [];
  const categoryMap = new Map(input.categories.map((c) => [c.id, c]));
  const dueHorizonDate = format(addDays(parseLocalDate(input.today), 3), 'yyyy-MM-dd');
  const referenceMonth = input.referenceMonth ?? input.today.slice(0, 7);

  // 1. Tagihan / langganan berulang jatuh tempo <= 3 hari atau terlewat
  const activeExpenseRules = input.recurringRules.filter(
    (rule) => rule.isActive && rule.type === 'expense'
  );

  for (const rule of activeExpenseRules) {
    if (rule.endDate && rule.nextRunDate > rule.endDate) continue;
    if (rule.nextRunDate > dueHorizonDate) continue;

    const categoryName = categoryMap.get(rule.categoryId)?.name ?? 'Tagihan';
    const label = rule.note ? `${rule.note} (${categoryName})` : categoryName;
    const daysDiff = getCalendarDaysDifference(rule.nextRunDate, input.today);

    if (daysDiff < 0) {
      anomalies.push({
        id: `due-${rule.id}`,
        kind: 'upcoming_due',
        severity: 'danger',
        title: `Jatuh tempo terlewat: ${label}`,
        description: `Jadwal ${formatIndonesianDate(rule.nextRunDate)} (${Math.abs(
          daysDiff
        )} hari lalu) sebesar ${formatIdr(rule.amount)}.`,
        amount: rule.amount,
        ruleId: rule.id,
        categoryId: rule.categoryId,
      });
    } else {
      const whenLabel =
        daysDiff === 0
          ? 'hari ini'
          : daysDiff === 1
          ? 'besok'
          : `dalam ${daysDiff} hari`;
      anomalies.push({
        id: `due-${rule.id}`,
        kind: 'upcoming_due',
        severity: 'warning',
        title: `Tagihan segera jatuh tempo (${whenLabel}): ${label}`,
        description: `Jatuh tempo ${formatIndonesianDate(rule.nextRunDate)} sebesar ${formatIdr(
          rule.amount
        )}.`,
        amount: rule.amount,
        ruleId: rule.id,
        categoryId: rule.categoryId,
      });
    }
  }

  // 2. Deteksi lonjakan tagihan / langganan vs rata-rata 3 bulan sebelumnya
  const monitoredCategoryIds = new Set<string>(['cat-sys-bills']);
  for (const rule of activeExpenseRules) {
    monitoredCategoryIds.add(rule.categoryId);
  }

  const prevMonths = [
    shiftMonth(referenceMonth, -1),
    shiftMonth(referenceMonth, -2),
    shiftMonth(referenceMonth, -3),
  ];
  const prevMonthsSet = new Set(prevMonths);

  for (const categoryId of monitoredCategoryIds) {
    let currentMonthTotal = 0;
    const prevTotals = new Map<string, number>();

    for (const tx of input.transactions) {
      if (tx.type !== 'expense' || tx.categoryId !== categoryId) continue;
      const txMonth = tx.date.slice(0, 7);
      if (txMonth === referenceMonth) {
        currentMonthTotal += tx.amount;
      } else if (prevMonthsSet.has(txMonth)) {
        prevTotals.set(txMonth, (prevTotals.get(txMonth) ?? 0) + tx.amount);
      }
    }

    const activePrevMonths = prevTotals.size;
    if (activePrevMonths === 0 || currentMonthTotal <= 0) continue;

    let prevSum = 0;
    for (const total of prevTotals.values()) {
      prevSum += total;
    }
    const avgPrev = prevSum / activePrevMonths;
    const delta = currentMonthTotal - avgPrev;

    if (avgPrev > 0 && currentMonthTotal >= avgPrev * 1.25 && delta >= 10_000) {
      const deltaPercent = Math.round(((currentMonthTotal - avgPrev) / avgPrev) * 100);
      const categoryName = categoryMap.get(categoryId)?.name ?? 'Tagihan & Utilitas';
      anomalies.push({
        id: `spike-${categoryId}-${referenceMonth}`,
        kind: 'bill_spike',
        severity: deltaPercent >= 50 ? 'danger' : 'warning',
        title: `Lonjakan biaya ${categoryName} (+${deltaPercent}%)`,
        description: `Pengeluaran ${formatIndonesianMonth(referenceMonth)} (${formatIdr(
          currentMonthTotal
        )}) naik dibanding rata-rata ${activePrevMonths} bulan sebelumnya (${formatIdr(
          Math.round(avgPrev)
        )}).`,
        amount: currentMonthTotal,
        deltaPercent,
        categoryId,
      });
    }
  }

  return anomalies.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === 'danger' ? -1 : 1;
    return b.amount - a.amount;
  });
}
