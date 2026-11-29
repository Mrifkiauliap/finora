import {
  addDays,
  endOfMonth,
  endOfWeek,
  format,
  parse,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import type { RecurringTransactionRecord } from '@/db/types';
import {
  computeNextOccurrenceDate,
  getLocalToday,
  getMonthDateBounds,
  isValidMonthString,
} from './dates';

export interface CalendarDayCell {
  date: string;
  dayNumber: number;
  isCurrentMonth: boolean;
  isToday: boolean;
}

export function buildMonthCalendarGrid(
  monthStr: string,
  firstDayOfWeek: 0 | 1,
  today: string = getLocalToday()
): CalendarDayCell[] {
  if (!isValidMonthString(monthStr)) {
    return [];
  }

  const monthAnchor = parse(`${monthStr}-01`, 'yyyy-MM-dd', new Date());
  const gridStart = startOfWeek(startOfMonth(monthAnchor), {
    weekStartsOn: firstDayOfWeek,
  });
  const gridEnd = endOfWeek(endOfMonth(monthAnchor), {
    weekStartsOn: firstDayOfWeek,
  });

  const cells: CalendarDayCell[] = [];
  let cursor = gridStart;
  while (cursor <= gridEnd) {
    const dateStr = format(cursor, 'yyyy-MM-dd');
    cells.push({
      date: dateStr,
      dayNumber: cursor.getDate(),
      isCurrentMonth: dateStr.slice(0, 7) === monthStr,
      isToday: dateStr === today,
    });
    cursor = addDays(cursor, 1);
  }

  return cells;
}

export function projectRecurringDatesInMonth(
  rule: Pick<
    RecurringTransactionRecord,
    'isActive' | 'frequency' | 'interval' | 'anchorDay' | 'startDate' | 'endDate' | 'nextRunDate'
  >,
  monthStr: string
): string[] {
  if (!rule.isActive || !isValidMonthString(monthStr)) {
    return [];
  }

  const { startDate: monthStart, endDate: monthEnd } = getMonthDateBounds(monthStr);
  if (rule.nextRunDate > monthEnd) {
    return [];
  }

  const results: string[] = [];
  let cursor = rule.nextRunDate;
  const maxSteps = 400;

  for (let i = 0; i < maxSteps; i++) {
    if (cursor > monthEnd) break;
    if (rule.endDate && cursor > rule.endDate) break;

    if (cursor >= monthStart) {
      results.push(cursor);
    }

    const next = computeNextOccurrenceDate(rule, cursor);
    if (next <= cursor) break;
    cursor = next;
  }

  return results;
}

export function getSpendingHeatmapLevel(
  expense: number,
  maxExpense: number
): 0 | 1 | 2 | 3 | 4 {
  if (expense <= 0 || maxExpense <= 0) return 0;
  const ratio = expense / maxExpense;
  if (ratio <= 0.25) return 1;
  if (ratio <= 0.5) return 2;
  if (ratio <= 0.75) return 3;
  return 4;
}

export function formatCompactIdrShort(amount: number): string {
  const abs = Math.abs(Math.round(amount));
  if (abs >= 1_000_000_000) {
    const val = (abs / 1_000_000_000).toFixed(1).replace(/\.0$/, '').replace('.', ',');
    return `${val}M`;
  }
  if (abs >= 1_000_000) {
    const val = (abs / 1_000_000).toFixed(1).replace(/\.0$/, '').replace('.', ',');
    return `${val}jt`;
  }
  if (abs >= 1_000) {
    const val = Math.round(abs / 1_000);
    return `${val}rb`;
  }
  return String(abs);
}
