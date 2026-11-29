'use client';

import * as React from 'react';
import Link from 'next/link';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  CalendarClock,
  Flame,
  RotateCcw,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { CategoryIcon } from '@/components/shared/CategoryIcon';
import { ChartContainerCard } from '@/components/shared/ChartContainerCard';
import { MoneyText } from '@/components/shared/MoneyText';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { db } from '@/db/database';
import { formatIndonesianDate } from '@/domain/dates';
import type { ForecastHorizonDays, ForecastScenarioInput } from '@/domain/forecast';
import { formatCompactIdr, formatIdr } from '@/domain/money';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import { cn } from '@/lib/cn';
import { getForecastData } from '@/services/forecastService';

const DEFAULT_SCENARIO: ForecastScenarioInput = {
  expenseDeltaPct: 0,
  monthlyExtraIncome: 0,
  monthlyExtraExpense: 0,
};

export default function ForecastPage() {
  const { bootstrapReady, isMasked, resolvedTheme } = useAppContext();
  const reducedMotion = usePrefersReducedMotion();

  const [horizonDays, setHorizonDays] = React.useState<ForecastHorizonDays>(30);
  const [scenario, setScenario] = React.useState<ForecastScenarioInput>(DEFAULT_SCENARIO);

  const dbTick = useLiveQuery(async () => {
    const [acc, tx, rec, bgt, tr] = await Promise.all([
      db.accounts.count(),
      db.transactions.count(),
      db.recurringTransactions.count(),
      db.budgets.count(),
      db.accountTransfers.count(),
    ]);
    return `${acc}-${tx}-${rec}-${bgt}-${tr}`;
  }, [], '');

  const forecastRes = useLiveQuery(async () => {
    if (!bootstrapReady) return null;
    return getForecastData({ horizonDays, scenario });
  }, [bootstrapReady, horizonDays, scenario, dbTick]);

  const loading = !bootstrapReady || forecastRes === undefined || forecastRes === null;
  const forecast = forecastRes?.ok ? forecastRes.data : null;

  const hasScenarioOverride =
    scenario.expenseDeltaPct !== 0 ||
    scenario.monthlyExtraIncome !== 0 ||
    scenario.monthlyExtraExpense !== 0;

  const baselineColor = resolvedTheme === 'dark' ? '#38BDF8' : '#2563EB';
  const scenarioColor = resolvedTheme === 'dark' ? '#10B981' : '#059669';
  const gridColor = resolvedTheme === 'dark' ? '#263449' : '#E2E8F0';
  const tickColor = resolvedTheme === 'dark' ? '#94A3B8' : '#475569';

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-sm text-[var(--text-secondary)]">
            Proyeksi saldo ke depan berdasarkan saldo akun aktif, rata-rata belanja 30 hari terakhir, dan jadwal berulang.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-1 gap-1 self-start shrink-0">
          {([7, 30, 90] as const).map((days) => (
            <button
              key={days}
              type="button"
              onClick={() => setHorizonDays(days)}
              className={cn(
                'px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer',
                horizonDays === days
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-foreground)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              {days} Hari
            </button>
          ))}
        </div>
      </div>

      {/* 4 KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4">
          <p className="text-xs text-[var(--text-secondary)]">Saldo Bersih Saat Ini</p>
          <MoneyText
            amount={forecast?.startingBalance ?? 0}
            variant="balance"
            masked={isMasked}
            size="lg"
            className="mt-1 block"
          />
          <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
            {forecast ? formatIndonesianDate(forecast.today, 'd MMM yyyy') : '—'}
          </p>
        </Card>

        <Card className="p-4">
          <p className="text-xs text-[var(--text-secondary)]">
            Proyeksi Akhir ({horizonDays} Hari)
          </p>
          <MoneyText
            amount={forecast?.endBaselineBalance ?? 0}
            variant={(forecast?.endBaselineBalance ?? 0) < 0 ? 'expense' : 'balance'}
            masked={isMasked}
            size="lg"
            className="mt-1 block"
          />
          {hasScenarioOverride && forecast ? (
            <p className="text-[11px] text-[var(--accent-primary)] font-semibold mt-0.5 tabular-nums">
              Skenario: {isMasked ? 'Rp •••' : formatIdr(forecast.endScenarioBalance)}
            </p>
          ) : (
            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
              Tagihan terjadwal:{' '}
              <MoneyText
                amount={forecast?.projectedRecurringExpense ?? 0}
                masked={isMasked}
                size="sm"
              />
            </p>
          )}
        </Card>

        <Card className="p-4">
          <p className="text-xs text-[var(--text-secondary)]">Titik Saldo Terendah</p>
          <MoneyText
            amount={forecast?.lowestBaselineBalance ?? 0}
            variant={(forecast?.lowestBaselineBalance ?? 0) < 0 ? 'expense' : 'balance'}
            masked={isMasked}
            size="lg"
            className="mt-1 block"
          />
          <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
            {forecast ? formatIndonesianDate(forecast.lowestBaselineDate, 'd MMM yyyy') : '—'}
          </p>
        </Card>

        <Card className="p-4">
          <p className="text-xs text-[var(--text-secondary)]">Rata-rata Belanja Harian</p>
          <MoneyText
            amount={forecast?.avgDailyDiscretionaryExpense ?? 0}
            variant="expense"
            masked={isMasked}
            size="lg"
            className="mt-1 block"
          />
          <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
            Non-berulang, 30 hari terakhir
          </p>
        </Card>
      </div>

      {/* Main Chart */}
      <ChartContainerCard
        title={`Kurva Proyeksi Saldo (${horizonDays} Hari ke Depan)`}
        subtitle="Perbandingan proyeksi dasar dengan simulasi skenario perubahan gaya belanja"
        loading={loading}
        isEmpty={!forecast || forecast.dailyPoints.length === 0}
        heightClass="h-72 sm:h-80"
      >
        {forecast ? (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={forecast.dailyPoints}
              margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: tickColor, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                minTickGap={24}
              />
              <YAxis
                tick={{ fill: tickColor, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={72}
                tickFormatter={(v: number) => (isMasked ? '•••' : formatCompactIdr(v))}
              />
              <Tooltip
                content={({ active, payload, label }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const row = payload[0]?.payload as {
                    baselineBalance: number;
                    scenarioBalance: number;
                  };
                  return (
                    <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] px-3.5 py-2.5 text-xs shadow-[var(--overlay-shadow)] space-y-1">
                      <p className="font-semibold text-[var(--text-primary)]">{label}</p>
                      <p className="flex items-center justify-between gap-4 tabular-nums">
                        <span className="text-[var(--text-secondary)]">Proyeksi Dasar</span>
                        <span className="font-semibold text-[var(--text-primary)]">
                          {isMasked ? 'Rp •••••••' : formatIdr(row.baselineBalance)}
                        </span>
                      </p>
                      {hasScenarioOverride ? (
                        <p className="flex items-center justify-between gap-4 tabular-nums">
                          <span className="text-[var(--accent-primary)]">Simulasi Skenario</span>
                          <span className="font-bold text-[var(--accent-primary)]">
                            {isMasked ? 'Rp •••••••' : formatIdr(row.scenarioBalance)}
                          </span>
                        </p>
                      ) : null}
                    </div>
                  );
                }}
              />
              <Area
                type="monotone"
                dataKey="baselineBalance"
                name="Proyeksi Dasar"
                stroke={baselineColor}
                fill={baselineColor}
                fillOpacity={0.14}
                strokeWidth={2}
                isAnimationActive={!reducedMotion}
              />
              {hasScenarioOverride ? (
                <Area
                  type="monotone"
                  dataKey="scenarioBalance"
                  name="Simulasi Skenario"
                  stroke={scenarioColor}
                  fill={scenarioColor}
                  fillOpacity={0.18}
                  strokeWidth={2.25}
                  isAnimationActive={!reducedMotion}
                />
              ) : null}
            </AreaChart>
          </ResponsiveContainer>
        ) : null}
      </ChartContainerCard>

      {/* Scenario Simulator */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                Simulator Skenario Keuangan (*What-If*)
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Uji dampak penghematan belanja harian atau tambahan pemasukan/beban bulanan secara langsung tanpa mengubah data asli.
              </p>
            </div>
          </div>

          {hasScenarioOverride ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setScenario(DEFAULT_SCENARIO)}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Simulasi
            </Button>
          ) : null}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="sim-expense-pct" className="font-medium text-[var(--text-primary)]">
                Ubah Belanja Harian
              </label>
              <Badge
                tone={
                  scenario.expenseDeltaPct < 0
                    ? 'success'
                    : scenario.expenseDeltaPct > 0
                    ? 'warning'
                    : 'neutral'
                }
              >
                {scenario.expenseDeltaPct > 0
                  ? `+${scenario.expenseDeltaPct}%`
                  : `${scenario.expenseDeltaPct}%`}
              </Badge>
            </div>
            <input
              id="sim-expense-pct"
              type="range"
              min={-50}
              max={50}
              step={5}
              value={scenario.expenseDeltaPct}
              onChange={(e) =>
                setScenario((prev) => ({
                  ...prev,
                  expenseDeltaPct: Number(e.target.value),
                }))
              }
              className="w-full accent-[var(--accent-primary)] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-[var(--text-muted)]">
              <span>Hemat 50%</span>
              <span>Normal (0%)</span>
              <span>Naik 50%</span>
            </div>
          </div>

          <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3.5 space-y-1.5">
            <label
              htmlFor="sim-extra-income"
              className="block text-xs font-medium text-[var(--text-primary)]"
            >
              Tambahan Pemasukan / Bulan (Rp)
            </label>
            <Input
              id="sim-extra-income"
              inputMode="numeric"
              value={String(scenario.monthlyExtraIncome)}
              onChange={(e) => {
                const val = Number(e.target.value.replace(/\D/g, '') || '0');
                setScenario((prev) => ({
                  ...prev,
                  monthlyExtraIncome: Math.min(val, 1_000_000_000),
                }));
              }}
              placeholder="0"
            />
          </div>

          <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3.5 space-y-1.5">
            <label
              htmlFor="sim-extra-expense"
              className="block text-xs font-medium text-[var(--text-primary)]"
            >
              Tambahan Pengeluaran / Bulan (Rp)
            </label>
            <Input
              id="sim-extra-expense"
              inputMode="numeric"
              value={String(scenario.monthlyExtraExpense)}
              onChange={(e) => {
                const val = Number(e.target.value.replace(/\D/g, '') || '0');
                setScenario((prev) => ({
                  ...prev,
                  monthlyExtraExpense: Math.min(val, 1_000_000_000),
                }));
              }}
              placeholder="0"
            />
          </div>
        </div>
      </Card>

      {/* Bottom 2-Column Insights: Budget Exhaustion & Upcoming Obligations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-5">
          <CardHeader className="mb-3">
            <div className="flex items-center gap-2">
              <Flame className="w-4 h-4 text-rose-500" />
              <CardTitle className="text-base">Prediksi Anggaran Habis</CardTitle>
            </div>
            <Link
              href="/app/budgets"
              className="text-xs font-semibold text-[var(--accent-primary)] hover:underline"
            >
              Atur Anggaran →
            </Link>
          </CardHeader>

          {!forecast || forecast.budgetExhaustions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-subtle)] py-8 px-4 text-center text-xs text-[var(--text-secondary)]">
              Belum ada anggaran bulan ini untuk diprediksi.{' '}
              <Link href="/app/budgets" className="text-[var(--accent-primary)] font-semibold hover:underline">
                Buat anggaran
              </Link>
              .
            </div>
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)]">
              {forecast.budgetExhaustions.map((b) => (
                <li key={b.budgetId} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: b.categoryColor }}
                      />
                      <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {b.categoryName}
                      </span>
                      <Badge
                        tone={
                          b.status === 'exceeded'
                            ? 'danger'
                            : b.status === 'at_risk'
                            ? 'warning'
                            : 'success'
                        }
                      >
                        {b.status === 'exceeded'
                          ? 'Terlampaui'
                          : b.status === 'at_risk'
                          ? 'Berisiko Habis'
                          : 'Aman'}
                      </Badge>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                      Laju: {isMasked ? 'Rp •••' : formatIdr(b.dailyBurnRate)}/hari
                      {b.status === 'at_risk' && b.projectedExhaustionDate
                        ? ` • Est. habis ${formatIndonesianDate(b.projectedExhaustionDate, 'd MMM')} (${b.daysUntilExhausted} hari lagi)`
                        : b.status === 'exceeded'
                        ? ' • Batas anggaran sudah terlewati'
                        : ' • Cukup hingga akhir bulan'}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <MoneyText
                      amount={b.spentAmount}
                      variant={b.status === 'exceeded' ? 'expense' : 'neutral'}
                      masked={isMasked}
                      size="sm"
                      className="font-semibold block"
                    />
                    <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                      / {isMasked ? 'Rp •••' : formatIdr(b.limitAmount)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <CardHeader className="mb-3">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-amber-500" />
              <CardTitle className="text-base">
                Kewajiban Mendatang ({horizonDays} Hari)
              </CardTitle>
            </div>
            <Link
              href="/app/recurring"
              className="text-xs font-semibold text-[var(--accent-primary)] hover:underline"
            >
              Kelola Berulang →
            </Link>
          </CardHeader>

          {!forecast || forecast.upcomingObligations.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-subtle)] py-8 px-4 text-center text-xs text-[var(--text-secondary)]">
              Tidak ada jadwal tagihan pengeluaran dalam {horizonDays} hari ke depan.
            </div>
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)] max-h-80 overflow-y-auto pr-1">
              {forecast.upcomingObligations.map((item, idx) => (
                <li
                  key={`${item.ruleId}-${item.date}-${idx}`}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: `${item.categoryColor}20`,
                        color: item.categoryColor,
                      }}
                    >
                      <CategoryIcon name={item.categoryIcon} className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {item.categoryName}
                      </p>
                      <p className="text-xs text-[var(--text-secondary)] truncate">
                        {formatIndonesianDate(item.date, 'd MMM yyyy')} • {item.accountName}
                        {item.note ? ` • ${item.note}` : ''}
                      </p>
                    </div>
                  </div>
                  <MoneyText
                    amount={item.amount}
                    variant="expense"
                    showSign
                    masked={isMasked}
                    size="sm"
                    className="font-bold shrink-0"
                  />
                </li>
              ))}
            </ul>
          )}

          {forecast && forecast.lowestBaselineBalance < 0 ? (
            <div className="mt-4 rounded-xl bg-red-500/10 border border-red-500/30 p-3 flex items-start gap-2.5 text-xs text-[var(--status-danger-text)]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Peringatan: Berdasarkan tren saat ini, proyeksi saldo diperkirakan menembus minus pada{' '}
                <strong>{formatIndonesianDate(forecast.lowestBaselineDate, 'd MMM yyyy')}</strong>.
              </span>
            </div>
          ) : null}
        </Card>
      </div>
    </div>
  );
}
