'use client';

import * as React from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BellRing,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Flame,
  HeartPulse,
  Printer,
  Target,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { CategoryBadge } from '@/components/shared/CategoryBadge';
import { EmptyState } from '@/components/shared/EmptyState';
import { FinoraLogo } from '@/components/shared/FinoraLogo';
import { MoneyText } from '@/components/shared/MoneyText';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader, CardTitle } from '@/components/ui/Card';
import { APP_CONFIG } from '@/config/app';
import { db } from '@/db/database';
import type { BudgetEvaluationView, GoalView } from '@/db/types';
import { detectBillAnomalies } from '@/domain/billAnomaly';
import {
  formatIndonesianDate,
  formatIndonesianMonth,
  getLocalMonth,
  getLocalToday,
  getMonthDateBounds,
  shiftMonth,
} from '@/domain/dates';
import {
  calculateBudgetMetrics,
  calculateCashflowSummary,
  calculateGoalMetrics,
  calculateNetBalance,
} from '@/domain/financeCalculators';
import { calculateFinancialHealthScore } from '@/domain/financialHealth';

function computeMomDeltaPct(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

export default function MonthlyReviewPage() {
  const { bootstrapReady, isMasked } = useAppContext();
  const [selectedMonth, setSelectedMonth] = React.useState(() => getLocalMonth());

  const snapshot = useLiveQuery(async () => {
    if (!bootstrapReady) return null;
    const [transactions, categories, budgets, goals, recurringRules, accounts, accountTransfers, debts] =
      await Promise.all([
        db.transactions.toArray(),
        db.categories.toArray(),
        db.budgets.toArray(),
        db.financialGoals.toArray(),
        db.recurringTransactions.toArray(),
        db.accounts.toArray(),
        db.accountTransfers.toArray(),
        db.debts.toArray(),
      ]);
    return {
      transactions,
      categories,
      budgets,
      goals,
      recurringRules,
      accounts,
      accountTransfers,
      debts,
    };
  }, [bootstrapReady]);

  const review = React.useMemo(() => {
    if (!snapshot) return null;

    const today = getLocalToday();
    const prevMonth = shiftMonth(selectedMonth, -1);
    const currentBounds = getMonthDateBounds(selectedMonth);
    const prevBounds = getMonthDateBounds(prevMonth);

    const categoryMap = new Map(snapshot.categories.map((c) => [c.id, c]));

    const monthTxs = snapshot.transactions.filter(
      (t) => t.date >= currentBounds.startDate && t.date <= currentBounds.endDate
    );
    const prevMonthTxs = snapshot.transactions.filter(
      (t) => t.date >= prevBounds.startDate && t.date <= prevBounds.endDate
    );

    const currentSummary = calculateCashflowSummary(monthTxs);
    const prevSummary = calculateCashflowSummary(prevMonthTxs);

    const savingsRatePct =
      currentSummary.totalIncome > 0
        ? Math.round(
            ((currentSummary.totalIncome - currentSummary.totalExpense) /
              currentSummary.totalIncome) *
              1000
          ) / 10
        : null;

    const prevSavingsRatePct =
      prevSummary.totalIncome > 0
        ? Math.round(
            ((prevSummary.totalIncome - prevSummary.totalExpense) / prevSummary.totalIncome) *
              1000
          ) / 10
        : null;

    const spentByCategory = new Map<string, number>();
    const expenseByDate = new Map<string, number>();

    for (const tx of monthTxs) {
      if (tx.type !== 'expense') continue;
      spentByCategory.set(tx.categoryId, (spentByCategory.get(tx.categoryId) ?? 0) + tx.amount);
      expenseByDate.set(tx.date, (expenseByDate.get(tx.date) ?? 0) + tx.amount);
    }

    const topCategories = Array.from(spentByCategory.entries())
      .map(([categoryId, amount]) => {
        const cat = categoryMap.get(categoryId);
        const sharePct =
          currentSummary.totalExpense > 0
            ? Math.round((amount / currentSummary.totalExpense) * 1000) / 10
            : 0;
        return {
          categoryId,
          name: cat?.name ?? 'Lainnya',
          icon: cat?.icon ?? 'tag',
          color: cat?.color ?? '#94A3B8',
          isArchived: cat?.isArchived ?? false,
          amount,
          sharePct,
        };
      })
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 3);

    let peakSpendingDay: { date: string; amount: number } | null = null;
    for (const [date, amount] of expenseByDate.entries()) {
      if (!peakSpendingDay || amount > peakSpendingDay.amount) {
        peakSpendingDay = { date, amount };
      }
    }

    const monthBudgetViews: BudgetEvaluationView[] = snapshot.budgets
      .filter((b) => b.month === selectedMonth)
      .map((b) => {
        const cat = categoryMap.get(b.categoryId);
        const metrics = calculateBudgetMetrics(
          b.limitAmount,
          spentByCategory.get(b.categoryId) ?? 0,
          b.warningThresholdPct
        );
        return {
          ...b,
          categoryName: cat?.name ?? 'Kategori',
          categoryIcon: cat?.icon ?? 'tag',
          categoryColor: cat?.color ?? '#94A3B8',
          ...metrics,
        };
      });

    const activeGoals: GoalView[] = snapshot.goals
      .filter((g) => g.status === 'active')
      .map((g) => ({
        ...g,
        ...calculateGoalMetrics(g, today),
      }))
      .sort((a, b) => b.progressPct - a.progressPct);

    const netBalance = calculateNetBalance(
      snapshot.transactions,
      snapshot.accounts,
      snapshot.accountTransfers
    );

    const health = calculateFinancialHealthScore({
      monthlyIncome: currentSummary.totalIncome,
      monthlyExpense: currentSummary.totalExpense,
      savingsRatePct,
      budgets: monthBudgetViews,
      activeGoals,
      totalTransactionCount: monthTxs.length,
      netBalance,
      avgMonthlyExpense: currentSummary.totalExpense,
      openDebts: snapshot.debts,
      today,
    });

    const anomalies = detectBillAnomalies({
      transactions: snapshot.transactions,
      recurringRules: snapshot.recurringRules,
      categories: snapshot.categories,
      today,
      referenceMonth: selectedMonth,
    });

    return {
      prevMonth,
      monthTxCount: monthTxs.length,
      currentSummary,
      prevSummary,
      savingsRatePct,
      prevSavingsRatePct,
      incomeDeltaPct: computeMomDeltaPct(currentSummary.totalIncome, prevSummary.totalIncome),
      expenseDeltaPct: computeMomDeltaPct(currentSummary.totalExpense, prevSummary.totalExpense),
      topCategories,
      peakSpendingDay,
      monthBudgetViews,
      activeGoals,
      health,
      anomalies,
    };
  }, [selectedMonth, snapshot]);

  const loading = !bootstrapReady || snapshot === undefined || review === null;
  const currentMonth = getLocalMonth();

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Executive Print Letterhead */}
      <div className="hidden print:flex items-center justify-between border-b-2 border-slate-300 pb-4 mb-4">
        <div className="flex items-center gap-3">
          <FinoraLogo size={36} />
          <div>
            <p className="text-lg font-bold text-slate-900">
              {APP_CONFIG.name} — Tinjauan Keuangan Bulanan
            </p>
            <p className="text-xs text-slate-600">
              Periode: {formatIndonesianMonth(selectedMonth)} • Dicetak{' '}
              {formatIndonesianDate(getLocalToday())}
            </p>
          </div>
        </div>
        <span className="text-xs text-slate-500">v{APP_CONFIG.version}</span>
      </div>

      {/* Controls */}
      <Card className="no-print p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            aria-label="Bulan sebelumnya"
            onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))}
          >
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <div className="px-3 py-1.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm font-semibold text-[var(--text-primary)] min-w-[160px] text-center">
            {formatIndonesianMonth(selectedMonth)}
          </div>
          <Button
            size="sm"
            variant="secondary"
            aria-label="Bulan berikutnya"
            disabled={selectedMonth >= currentMonth}
            onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))}
          >
            <ChevronRight className="w-4 h-4" />
          </Button>
        </div>

        <Button
          variant="secondary"
          onClick={() => window.print()}
          className="self-start sm:self-auto"
        >
          <Printer className="w-4 h-4" />
          Cetak / Simpan PDF
        </Button>
      </Card>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
          {Array.from({ length: 4 }).map((_, i) => (
            <Card key={i} className="h-28" />
          ))}
        </div>
      ) : review.monthTxCount === 0 && review.anomalies.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          title={`Belum ada aktivitas pada ${formatIndonesianMonth(selectedMonth)}`}
          description="Pilih bulan lain di atas atau catat transaksi untuk menyusun ringkasan tinjauan bulanan otomatis."
        />
      ) : (
        <>
          {/* KPI Comparison Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-4">
              <p className="text-xs text-[var(--text-secondary)]">Pemasukan Bulan Ini</p>
              <MoneyText
                amount={review.currentSummary.totalIncome}
                variant="income"
                masked={isMasked}
                size="lg"
                className="font-bold mt-1 block"
              />
              <p className="text-[11px] text-[var(--text-secondary)] mt-1 flex items-center gap-1">
                {review.incomeDeltaPct !== null ? (
                  <>
                    {review.incomeDeltaPct >= 0 ? (
                      <ArrowUpRight className="w-3.5 h-3.5 text-[var(--status-success)]" />
                    ) : (
                      <ArrowDownRight className="w-3.5 h-3.5 text-[var(--status-danger-text)]" />
                    )}
                    <span>
                      {review.incomeDeltaPct >= 0 ? '+' : ''}
                      {review.incomeDeltaPct}% vs {formatIndonesianMonth(review.prevMonth)}
                    </span>
                  </>
                ) : (
                  <span>{review.monthTxCount} total transaksi bulan ini</span>
                )}
              </p>
            </Card>

            <Card className="p-4">
              <p className="text-xs text-[var(--text-secondary)]">Pengeluaran Bulan Ini</p>
              <MoneyText
                amount={review.currentSummary.totalExpense}
                variant="expense"
                masked={isMasked}
                size="lg"
                className="font-bold mt-1 block"
              />
              <p className="text-[11px] text-[var(--text-secondary)] mt-1 flex items-center gap-1">
                {review.expenseDeltaPct !== null ? (
                  <>
                    {review.expenseDeltaPct <= 0 ? (
                      <ArrowDownRight className="w-3.5 h-3.5 text-[var(--status-success)]" />
                    ) : (
                      <ArrowUpRight className="w-3.5 h-3.5 text-[var(--status-warning)]" />
                    )}
                    <span>
                      {review.expenseDeltaPct >= 0 ? '+' : ''}
                      {review.expenseDeltaPct}% vs {formatIndonesianMonth(review.prevMonth)}
                    </span>
                  </>
                ) : (
                  <span>Belum ada pembanding bulan lalu</span>
                )}
              </p>
            </Card>

            <Card className="p-4">
              <p className="text-xs text-[var(--text-secondary)]">Arus Kas Bersih</p>
              <MoneyText
                amount={review.currentSummary.netCashflow}
                variant="balance"
                showSign
                masked={isMasked}
                size="lg"
                className="font-bold mt-1 block"
              />
              <p className="text-[11px] text-[var(--text-secondary)] mt-1">
                Selisih pemasukan dikurangi pengeluaran
              </p>
            </Card>

            <Card className="p-4">
              <p className="text-xs text-[var(--text-secondary)]">Rasio Tabungan</p>
              <p className="text-xl font-bold tabular-nums text-[var(--text-primary)] mt-1">
                {review.savingsRatePct === null ? '—' : `${review.savingsRatePct}%`}
              </p>
              <p className="text-[11px] text-[var(--text-secondary)] mt-1">
                {review.prevSavingsRatePct !== null
                  ? `Bulan lalu: ${review.prevSavingsRatePct}%`
                  : 'Target ideal >= 20% dari pemasukan'}
              </p>
            </Card>
          </div>

          {/* Health Score + Top Categories & Peak Spending */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <HeartPulse className="w-5 h-5 text-[var(--accent-primary)]" aria-hidden="true" />
                  <CardTitle>Skor Kesehatan Finansial</CardTitle>
                </div>
                <Badge
                  tone={
                    review.health.overallScore === null
                      ? 'neutral'
                      : review.health.overallScore >= 80
                      ? 'success'
                      : review.health.overallScore >= 60
                      ? 'warning'
                      : 'danger'
                  }
                >
                  {review.health.grade}
                </Badge>
              </CardHeader>

              <div className="space-y-4">
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-extrabold tabular-nums text-[var(--text-primary)]">
                    {review.health.overallScore ?? '—'}
                  </span>
                  <span className="text-xs text-[var(--text-secondary)]">/ 100</span>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">{review.health.summary}</p>

                {review.health.pillars.length > 0 ? (
                  <div className="space-y-2.5 pt-2 border-t border-[var(--border-subtle)]">
                    {review.health.pillars.map((pillar) => (
                      <div key={pillar.key} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[var(--text-primary)]">
                            {pillar.label}{' '}
                            <span className="font-normal text-[var(--text-muted)]">
                              ({pillar.weightPct}%)
                            </span>
                          </span>
                          <span className="tabular-nums font-semibold">{pillar.score}/100</span>
                        </div>
                        <div className="h-2 rounded-full bg-[var(--bg-canvas)] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[var(--accent-primary)]"
                            style={{ width: `${pillar.score}%` }}
                          />
                        </div>
                        <p className="text-[11px] text-[var(--text-secondary)]">{pillar.detail}</p>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Flame className="w-5 h-5 text-[var(--status-warning)]" aria-hidden="true" />
                  <CardTitle>Top 3 Kategori &amp; Puncak Pengeluaran</CardTitle>
                </div>
              </CardHeader>

              <div className="space-y-4">
                {review.topCategories.length === 0 ? (
                  <p className="text-xs text-[var(--text-secondary)]">
                    Belum ada transaksi pengeluaran pada periode ini.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {review.topCategories.map((cat) => (
                      <div key={cat.categoryId} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <CategoryBadge
                            name={cat.name}
                            icon={cat.icon}
                            color={cat.color}
                            isArchived={cat.isArchived}
                            size="sm"
                          />
                          <div className="text-right">
                            <MoneyText
                              amount={cat.amount}
                              variant="expense"
                              masked={isMasked}
                              size="sm"
                              className="font-semibold"
                            />
                            <span className="text-[11px] text-[var(--text-secondary)] ml-1.5 tabular-nums">
                              ({cat.sharePct}%)
                            </span>
                          </div>
                        </div>
                        <div className="h-1.5 rounded-full bg-[var(--bg-canvas)] overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.min(100, cat.sharePct)}%`,
                              backgroundColor: cat.color,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {review.peakSpendingDay ? (
                  <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3.5 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-[var(--text-primary)]">
                        Hari Pengeluaran Tertinggi
                      </p>
                      <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                        {formatIndonesianDate(review.peakSpendingDay.date)}
                      </p>
                    </div>
                    <MoneyText
                      amount={review.peakSpendingDay.amount}
                      variant="expense"
                      masked={isMasked}
                      className="font-bold"
                    />
                  </div>
                ) : null}
              </div>
            </Card>
          </div>

          {/* Active Goals + Bill Anomalies */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Target className="w-5 h-5 text-[var(--accent-primary)]" aria-hidden="true" />
                  <CardTitle>Progres Target Keuangan</CardTitle>
                </div>
                <Badge tone="neutral">{review.activeGoals.length} Aktif</Badge>
              </CardHeader>

              {review.activeGoals.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">
                  Tidak ada target keuangan aktif saat ini.
                </p>
              ) : (
                <div className="space-y-3">
                  {review.activeGoals.slice(0, 4).map((goal) => (
                    <div key={goal.id} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="font-semibold text-[var(--text-primary)] truncate">
                          {goal.name}
                        </span>
                        <span className="tabular-nums font-semibold text-[var(--accent-primary)]">
                          {goal.progressPct}%
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[var(--bg-canvas)] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[var(--accent-primary)]"
                          style={{ width: `${goal.progressPct}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                        <MoneyText amount={goal.currentAmount} masked={isMasked} size="sm" />
                        <span>
                          dari <MoneyText amount={goal.targetAmount} masked={isMasked} size="sm" />
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <BellRing className="w-5 h-5 text-[var(--status-warning)]" aria-hidden="true" />
                  <CardTitle>Anomali Tagihan &amp; Jatuh Tempo</CardTitle>
                </div>
                <Badge tone={review.anomalies.length === 0 ? 'success' : 'warning'}>
                  {review.anomalies.length === 0 ? 'Terkendali' : `${review.anomalies.length} Perhatian`}
                </Badge>
              </CardHeader>

              {review.anomalies.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">
                  Tidak ada lonjakan tagihan &ge; 25% atau tagihan mendesak pada periode ini.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {review.anomalies.slice(0, 4).map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3 flex items-start justify-between gap-2.5"
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        <AlertTriangle
                          className="w-4 h-4 text-[var(--status-warning)] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[var(--text-primary)]">
                            {item.title}
                          </p>
                          <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                            {isMasked
                              ? 'Nominal disembunyikan saat mode privasi aktif.'
                              : item.description}
                          </p>
                        </div>
                      </div>
                      <MoneyText
                        amount={item.amount}
                        variant="expense"
                        masked={isMasked}
                        size="sm"
                        className="font-bold shrink-0"
                      />
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
