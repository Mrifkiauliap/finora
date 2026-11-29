'use client';

import * as React from 'react';
import Link from 'next/link';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CalendarClock,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Flame,
  Pencil,
  Plus,
  Repeat,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { CategoryBadge } from '@/components/shared/CategoryBadge';
import { CategoryIcon } from '@/components/shared/CategoryIcon';
import { MoneyText } from '@/components/shared/MoneyText';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader, CardTitle } from '@/components/ui/Card';
import { db } from '@/db/database';
import type { RecurringRuleView, TransactionView } from '@/db/types';
import {
  buildMonthCalendarGrid,
  formatCompactIdrShort,
  getSpendingHeatmapLevel,
  projectRecurringDatesInMonth,
} from '@/domain/calendar';
import {
  formatIndonesianDate,
  formatIndonesianMonth,
  getLocalMonth,
  getLocalToday,
  getMonthDateBounds,
  shiftMonth,
} from '@/domain/dates';
import { cn } from '@/lib/cn';
import { listRecurringRules } from '@/services/recurringService';
import { queryTransactions } from '@/services/transactionService';

interface DaySummary {
  income: number;
  expense: number;
  count: number;
  items: TransactionView[];
}

const HEATMAP_CELL_CLASSES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] hover:border-[var(--border-control)]',
  1: 'bg-rose-500/10 border-rose-500/25 hover:border-rose-500/50',
  2: 'bg-rose-500/20 border-rose-500/40 hover:border-rose-500/65',
  3: 'bg-rose-500/35 border-rose-500/55 hover:border-rose-500/80',
  4: 'bg-rose-500/50 border-rose-500/75 hover:border-rose-500',
};

const WEEKDAY_LABELS_MONDAY = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const WEEKDAY_LABELS_SUNDAY = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

export default function CalendarPage() {
  const { settings, bootstrapReady, isMasked } = useAppContext();
  const currentMonth = React.useMemo(() => getLocalMonth(), []);
  const today = React.useMemo(() => getLocalToday(), []);

  const [selectedMonth, setSelectedMonth] = React.useState(currentMonth);
  const [selectedDate, setSelectedDate] = React.useState(today);

  const firstDayOfWeek: 0 | 1 = settings?.firstDayOfWeek ?? 1;
  const weekdayLabels =
    firstDayOfWeek === 0 ? WEEKDAY_LABELS_SUNDAY : WEEKDAY_LABELS_MONDAY;

  const dbCounts = useLiveQuery(async () => {
    const [txCount, recCount, catCount, accCount] = await Promise.all([
      db.transactions.count(),
      db.recurringTransactions.count(),
      db.categories.count(),
      db.accounts.count(),
    ]);
    return `${txCount}-${recCount}-${catCount}-${accCount}`;
  }, [], '');

  const dataState = useLiveQuery(async () => {
    if (!bootstrapReady) return null;
    const bounds = getMonthDateBounds(selectedMonth);
    const [txRes, recurringRes] = await Promise.all([
      queryTransactions({
        startDate: bounds.startDate,
        endDate: bounds.endDate,
      }),
      listRecurringRules(),
    ]);

    return {
      txResult: txRes.ok ? txRes.data : null,
      recurringRules: recurringRes.ok ? recurringRes.data : [],
    };
  }, [bootstrapReady, selectedMonth, dbCounts]);

  const calendarCells = React.useMemo(
    () => buildMonthCalendarGrid(selectedMonth, firstDayOfWeek, today),
    [selectedMonth, firstDayOfWeek, today]
  );

  const { dayMap, maxDailyExpense, peakExpenseDay } = React.useMemo(() => {
    const map = new Map<string, DaySummary>();
    const items = dataState?.txResult?.items ?? [];

    for (const tx of items) {
      const existing = map.get(tx.date) ?? {
        income: 0,
        expense: 0,
        count: 0,
        items: [],
      };
      if (tx.type === 'income') {
        existing.income += tx.amount;
      } else {
        existing.expense += tx.amount;
      }
      existing.count += 1;
      existing.items.push(tx);
      map.set(tx.date, existing);
    }

    let maxExp = 0;
    let peakDate: string | null = null;
    for (const [date, info] of map.entries()) {
      if (info.expense > maxExp) {
        maxExp = info.expense;
        peakDate = date;
      }
    }

    return {
      dayMap: map,
      maxDailyExpense: maxExp,
      peakExpenseDay: peakDate ? { date: peakDate, amount: maxExp } : null,
    };
  }, [dataState?.txResult]);

  const { billsByDate, totalScheduledBillsCount, totalScheduledBillsAmount } =
    React.useMemo(() => {
      const map = new Map<string, RecurringRuleView[]>();
      const rules = dataState?.recurringRules ?? [];
      let totalCount = 0;
      let totalAmount = 0;

      for (const rule of rules) {
        if (!rule.isActive) continue;
        const dates = projectRecurringDatesInMonth(rule, selectedMonth);
        for (const d of dates) {
          const list = map.get(d) ?? [];
          list.push(rule);
          map.set(d, list);
          totalCount += 1;
          if (rule.type === 'expense') {
            totalAmount += rule.amount;
          }
        }
      }

      return {
        billsByDate: map,
        totalScheduledBillsCount: totalCount,
        totalScheduledBillsAmount: totalAmount,
      };
    }, [dataState?.recurringRules, selectedMonth]);

  const handleSelectMonth = (nextMonth: string) => {
    setSelectedMonth(nextMonth);
    setSelectedDate(nextMonth === currentMonth ? today : `${nextMonth}-01`);
  };

  const selectedDaySummary = dayMap.get(selectedDate) ?? {
    income: 0,
    expense: 0,
    count: 0,
    items: [],
  };
  const selectedDayBills = billsByDate.get(selectedDate) ?? [];
  const loading = !bootstrapReady || dataState === undefined || dataState === null;

  return (
    <div className="space-y-6">
      {/* Top Month Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-1">
            <Button
              size="icon"
              variant="ghost"
              aria-label="Bulan sebelumnya"
              onClick={() => handleSelectMonth(shiftMonth(selectedMonth, -1))}
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <span className="px-3 text-sm font-semibold min-w-[148px] text-center capitalize text-[var(--text-primary)]">
              {formatIndonesianMonth(selectedMonth)}
            </span>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Bulan berikutnya"
              onClick={() => handleSelectMonth(shiftMonth(selectedMonth, 1))}
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>

          {selectedMonth !== currentMonth ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => handleSelectMonth(currentMonth)}
            >
              Bulan Ini
            </Button>
          ) : null}
        </div>

        <Link
          href="/app/transactions/new"
          className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-[10px] text-sm font-semibold bg-[var(--accent-primary)] text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)] transition-colors w-fit"
        >
          <Plus className="w-4 h-4" />
          Catat Transaksi
        </Link>
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-[var(--text-secondary)]">Pengeluaran Bulan Ini</p>
            <TrendingDown className="w-4 h-4 text-[var(--status-danger-text)]" />
          </div>
          <MoneyText
            amount={dataState?.txResult?.summary.totalExpense ?? 0}
            variant="expense"
            masked={isMasked}
            size="lg"
            className="mt-1 block"
          />
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-[var(--text-secondary)]">Pemasukan Bulan Ini</p>
            <TrendingUp className="w-4 h-4 text-[var(--status-success)]" />
          </div>
          <MoneyText
            amount={dataState?.txResult?.summary.totalIncome ?? 0}
            variant="income"
            masked={isMasked}
            size="lg"
            className="mt-1 block"
          />
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-[var(--text-secondary)]">Hari Paling Boros</p>
            <Flame className="w-4 h-4 text-rose-500" />
          </div>
          {peakExpenseDay ? (
            <>
              <MoneyText
                amount={peakExpenseDay.amount}
                variant="expense"
                masked={isMasked}
                size="lg"
                className="mt-1 block"
              />
              <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                {formatIndonesianDate(peakExpenseDay.date, 'EEEE, d MMM')}
              </p>
            </>
          ) : (
            <p className="text-lg font-semibold text-[var(--text-muted)] mt-1">—</p>
          )}
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-[var(--text-secondary)]">Jadwal Tagihan</p>
            <CalendarClock className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-lg font-semibold tabular-nums text-[var(--text-primary)] mt-1">
            {totalScheduledBillsCount} jadwal
          </p>
          <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
            Est. beban:{' '}
            <MoneyText
              amount={totalScheduledBillsAmount}
              masked={isMasked}
              size="sm"
              className="font-semibold"
            />
          </p>
        </Card>
      </div>

      {/* Main Split: Calendar Heatmap + Selected Day Detail */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        {/* Calendar Grid */}
        <Card className="xl:col-span-2 p-4 sm:p-5">
          <CardHeader className="mb-4">
            <div>
              <CardTitle>Heatmap Pengeluaran &amp; Jadwal Tagihan</CardTitle>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Klik tanggal untuk melihat detail transaksi dan jadwal berulang pada hari tersebut.
              </p>
            </div>
          </CardHeader>

          {loading ? (
            <div className="h-80 rounded-xl bg-[var(--bg-elevated)] animate-pulse" />
          ) : (
            <div className="space-y-4">
              {/* Weekday Header */}
              <div className="grid grid-cols-7 gap-1.5 sm:gap-2 text-center">
                {weekdayLabels.map((label) => (
                  <div
                    key={label}
                    className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)] py-1"
                  >
                    {label}
                  </div>
                ))}
              </div>

              {/* Day Cells */}
              <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                {calendarCells.map((cell) => {
                  const summary = dayMap.get(cell.date);
                  const bills = billsByDate.get(cell.date) ?? [];
                  const expense = summary?.expense ?? 0;
                  const income = summary?.income ?? 0;
                  const level = cell.isCurrentMonth
                    ? getSpendingHeatmapLevel(expense, maxDailyExpense)
                    : 0;
                  const isSelected = cell.date === selectedDate;

                  return (
                    <button
                      key={cell.date}
                      type="button"
                      onClick={() => {
                        if (!cell.isCurrentMonth) {
                          setSelectedMonth(cell.date.slice(0, 7));
                        }
                        setSelectedDate(cell.date);
                      }}
                      aria-label={`${formatIndonesianDate(cell.date, 'd MMMM yyyy')}${
                        expense > 0 ? `, pengeluaran ${expense}` : ''
                      }${bills.length > 0 ? `, ${bills.length} jadwal berulang` : ''}`}
                      className={cn(
                        'min-h-[62px] sm:min-h-[82px] p-1.5 sm:p-2 rounded-xl border text-left flex flex-col justify-between transition-all cursor-pointer relative',
                        cell.isCurrentMonth
                          ? HEATMAP_CELL_CLASSES[level]
                          : 'bg-[var(--bg-canvas)]/40 border-[var(--border-subtle)]/50 opacity-45 hover:opacity-75',
                        isSelected &&
                          'ring-2 ring-[var(--accent-primary)] ring-offset-1 ring-offset-[var(--bg-surface)]'
                      )}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={cn(
                            'inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-semibold tabular-nums',
                            cell.isToday
                              ? 'bg-[var(--accent-primary)] text-[var(--accent-foreground)] font-bold'
                              : 'text-[var(--text-primary)]'
                          )}
                        >
                          {cell.dayNumber}
                        </span>

                        <div className="flex items-center gap-1">
                          {income > 0 ? (
                            <span
                              title="Ada pemasukan"
                              className="w-2 h-2 rounded-full bg-[var(--status-success)]"
                            />
                          ) : null}
                          {bills.length > 0 ? (
                            <span
                              title={`${bills.length} jadwal berulang`}
                              className="w-2 h-2 rounded-full bg-amber-500"
                            />
                          ) : null}
                        </div>
                      </div>

                      <div className="space-y-0.5 mt-1">
                        {expense > 0 ? (
                          <p className="text-[10px] sm:text-[11px] font-bold text-[var(--status-danger-text)] tabular-nums truncate">
                            {isMasked ? '•••' : `-${formatCompactIdrShort(expense)}`}
                          </p>
                        ) : income > 0 ? (
                          <p className="text-[10px] sm:text-[11px] font-semibold text-[var(--status-success)] tabular-nums truncate">
                            {isMasked ? '•••' : `+${formatCompactIdrShort(income)}`}
                          </p>
                        ) : null}
                        {bills.length > 0 ? (
                          <p className="hidden sm:block text-[10px] text-amber-600 dark:text-amber-400 font-medium truncate">
                            {bills.length} tagihan
                          </p>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Legend */}
              <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3 text-[11px] text-[var(--text-secondary)]">
                <div className="flex items-center gap-1.5">
                  <span>Intensitas belanja:</span>
                  <span className="text-[var(--text-muted)]">Rp 0</span>
                  {([0, 1, 2, 3, 4] as const).map((lvl) => (
                    <span
                      key={lvl}
                      className={cn(
                        'w-4 h-4 rounded border inline-block',
                        HEATMAP_CELL_CLASSES[lvl]
                      )}
                    />
                  ))}
                  <span className="text-[var(--text-muted)]">Puncak</span>
                </div>

                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[var(--status-success)]" />
                    Pemasukan
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-amber-500" />
                    Jadwal Tagihan / Berulang
                  </span>
                </div>
              </div>
            </div>
          )}
        </Card>

        {/* Selected Date Detail Panel */}
        <Card className="p-4 sm:p-5 space-y-5">
          <div className="flex items-start justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-primary)]">
                Detail Tanggal
              </p>
              <h2 className="text-base font-bold text-[var(--text-primary)] capitalize mt-0.5">
                {formatIndonesianDate(selectedDate, 'EEEE, d MMMM yyyy')}
              </h2>
            </div>
            <Link
              href="/app/transactions/new"
              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-xs font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)] shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Catat
            </Link>
          </div>

          {/* Daily Totals */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3">
              <p className="text-[11px] text-[var(--text-secondary)]">Pemasukan</p>
              <MoneyText
                amount={selectedDaySummary.income}
                variant="income"
                masked={isMasked}
                size="sm"
                className="font-bold mt-0.5 block"
              />
            </div>
            <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3">
              <p className="text-[11px] text-[var(--text-secondary)]">Pengeluaran</p>
              <MoneyText
                amount={selectedDaySummary.expense}
                variant="expense"
                masked={isMasked}
                size="sm"
                className="font-bold mt-0.5 block"
              />
            </div>
          </div>

          {/* Scheduled Recurring Bills on Selected Day */}
          {selectedDayBills.length > 0 ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] inline-flex items-center gap-1.5">
                  <Repeat className="w-3.5 h-3.5 text-amber-500" />
                  Jadwal Berulang ({selectedDayBills.length})
                </h3>
                <Link
                  href="/app/recurring"
                  className="text-xs font-medium text-[var(--accent-primary)] hover:underline"
                >
                  Kelola
                </Link>
              </div>
              <ul className="space-y-2">
                {selectedDayBills.map((bill) => (
                  <li
                    key={bill.id}
                    className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: `${bill.categoryColor}20`,
                          color: bill.categoryColor,
                        }}
                      >
                        <CategoryIcon name={bill.categoryIcon} className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                            {bill.categoryName}
                          </p>
                          <Badge tone="warning" className="text-[10px] px-1.5 py-0">
                            Terjadwal
                          </Badge>
                        </div>
                        <p className="text-[11px] text-[var(--text-secondary)] truncate">
                          {bill.accountName}
                          {bill.note ? ` • ${bill.note}` : ''}
                        </p>
                      </div>
                    </div>
                    <MoneyText
                      amount={bill.amount}
                      variant={bill.type}
                      showSign
                      masked={isMasked}
                      size="sm"
                      className="font-bold shrink-0"
                    />
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {/* Transactions on Selected Day */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Transaksi Tercatat ({selectedDaySummary.items.length})
            </h3>

            {selectedDaySummary.items.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-subtle)] py-6 px-4 text-center space-y-1.5">
                <CalendarDays className="w-6 h-6 text-[var(--text-muted)] mx-auto" />
                <p className="text-xs text-[var(--text-secondary)]">
                  Belum ada transaksi tercatat pada tanggal ini.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-[var(--border-subtle)]">
                {selectedDaySummary.items.map((tx) => (
                  <li
                    key={tx.id}
                    className="py-2.5 flex items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <CategoryBadge
                        name={tx.categoryName}
                        icon={tx.categoryIcon}
                        color={tx.categoryColor}
                        isArchived={tx.categoryArchived}
                        size="sm"
                      />
                      <p className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5 pl-9">
                        {tx.accountName}
                        {tx.note ? ` • ${tx.note}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <MoneyText
                        amount={tx.amount}
                        variant={tx.type}
                        showSign
                        masked={isMasked}
                        size="sm"
                        className="font-semibold"
                      />
                      <Link
                        href={`/app/transactions/${tx.id}/edit`}
                        aria-label={`Ubah transaksi ${tx.categoryName}`}
                        className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
