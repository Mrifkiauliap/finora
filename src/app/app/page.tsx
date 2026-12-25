'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Database,
  DatabaseBackup,
  Percent,
  PiggyBank,
  Plus,
  Wallet,
} from 'lucide-react';
import { BudgetProgressCard } from '@/components/budgets/BudgetProgressCard';
import { useAppContext } from '@/components/providers/AppProviders';
import { CategoryBadge } from '@/components/shared/CategoryBadge';
import { CategoryIcon } from '@/components/shared/CategoryIcon';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorFallback } from '@/components/shared/ErrorFallback';
import { KpiSummaryCard } from '@/components/shared/KpiSummaryCard';
import { MoneyText } from '@/components/shared/MoneyText';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader, CardTitle } from '@/components/ui/Card';
import { ACCOUNT_TYPE_LABELS, PAYMENT_METHOD_LABELS } from '@/domain/constants';
import {
  formatIndonesianDate,
  formatIndonesianMonth,
  getLocalMonth,
  getMonthShortLabel,
  shiftMonth,
} from '@/domain/dates';
import { getDashboardSummary, type DashboardSummary } from '@/services/dashboardService';
import { loadDemoData } from '@/services/demoDataService';

const CashflowMiniChart = dynamic(
  () =>
    import('@/components/dashboard/CashflowMiniChart').then((m) => m.CashflowMiniChart),
  {
    ssr: false,
    loading: () => <Card className="h-72 animate-pulse" />,
  }
);

const QUICK_JUMP_LINKS = [
  { label: 'Forecast', href: '/app/forecast' },
  { label: 'Tinjauan Bulanan', href: '/app/review' },
  { label: 'Impor CSV', href: '/app/transactions/import' },
  { label: 'Tagihan', href: '/app/recurring' },
] as const;

export default function DashboardPage() {
  const { bootstrapReady, isMasked, showToast } = useAppContext();
  const [selectedMonth, setSelectedMonth] = React.useState<string>(() => getLocalMonth());
  const [dismissBackupBanner, setDismissBackupBanner] = React.useState(false);
  const [loadingDemo, setLoadingDemo] = React.useState(false);

  const handleLoadDemo = async () => {
    setLoadingDemo(true);
    const res = await loadDemoData();
    setLoadingDemo(false);
    if (!res.ok) {
      showToast(res.error.message, 'error');
      return;
    }
    showToast('Data contoh berhasil dimuat! Jelajahi dashboard, akun, anggaran, target, dan analitik.');
  };

  const queryState = useLiveQuery(async (): Promise<{
    ok: boolean;
    data?: DashboardSummary;
    errorMessage?: string;
  }> => {
    if (!bootstrapReady) return { ok: true };
    const res = await getDashboardSummary(selectedMonth);
    if (!res.ok) return { ok: false, errorMessage: res.error.message };
    return { ok: true, data: res.data };
  }, [bootstrapReady, selectedMonth]);

  const loading = !bootstrapReady || queryState === undefined || (queryState.ok && !queryState.data);

  if (queryState && !queryState.ok) {
    return (
      <div className="flex justify-center py-10">
        <ErrorFallback
          title="Gagal Memuat Dashboard"
          description={queryState.errorMessage ?? 'Terjadi kesalahan membaca data lokal.'}
        />
      </div>
    );
  }

  const summary = queryState?.data;
  const isEmptyState = summary && summary.totalTransactionCount === 0;

  // Honest MoM Net Cashflow delta: only computed when previous month has real recorded activity (R-17)
  const trendPoints = summary?.cashflowTrend6Months ?? [];
  const currentTrendPoint =
    trendPoints.length >= 1 ? trendPoints[trendPoints.length - 1] : undefined;
  const prevTrendPoint =
    trendPoints.length >= 2 ? trendPoints[trendPoints.length - 2] : undefined;
  const hasPrevMonthRealData =
    prevTrendPoint !== undefined &&
    (prevTrendPoint.income > 0 || prevTrendPoint.expense > 0);
  const momNetCashflowDelta =
    hasPrevMonthRealData && currentTrendPoint && prevTrendPoint
      ? currentTrendPoint.netCashflow - prevTrendPoint.netCashflow
      : null;

  return (
    <div className="space-y-6">
      {/* Month Selector, Quick-Jump Ledger Strip & Primary Action */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="inline-flex items-center gap-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-1">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Bulan sebelumnya"
              onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))}
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </Button>
            <span className="px-3 text-sm font-semibold text-[var(--text-primary)] min-w-[136px] text-center capitalize">
              {formatIndonesianMonth(selectedMonth)}
            </span>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Bulan berikutnya"
              onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))}
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </Button>
          </div>

          <nav
            aria-label="Pintasan buku kas"
            className="flex items-center gap-1 overflow-x-auto max-w-full"
          >
            {QUICK_JUMP_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="inline-flex items-center min-h-11 sm:min-h-8 px-2.5 sm:px-3 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] active:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] whitespace-nowrap transition-colors"
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>

        <Link
          href="/app/transactions/new"
          className="hidden sm:inline-flex items-center gap-2 h-10 px-4 rounded-[10px] bg-[var(--accent-primary)] text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)] active:scale-[0.985] shadow-xs font-semibold text-sm transition-[background-color,transform] duration-150 shrink-0"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Catat Transaksi
        </Link>
      </div>

      {/* FR-023: Backup Reminder Banner */}
      {summary?.shouldRemindBackup && !dismissBackupBanner ? (
        <div
          role="status"
          className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <DatabaseBackup
              className="w-5 h-5 text-[var(--accent-primary)] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div>
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Amankan data keuangan Anda dengan Backup JSON
              </p>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Seluruh data Finora tersimpan lokal di browser. Buat cadangan berkala untuk berjaga-jaga.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/app/settings/backup"
              className="min-h-[40px] sm:min-h-0 h-9 px-3.5 rounded-lg bg-[var(--accent-primary)] text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)] active:scale-[0.985] text-xs font-semibold inline-flex items-center transition-[background-color,transform] duration-150"
            >
              Backup Sekarang
            </Link>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setDismissBackupBanner(true)}
            >
              Nanti
            </Button>
          </div>
        </div>
      ) : null}

      {/* Focal Ledger Hero (Saldo Tersedia) + Subordinate Monthly Flow Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-stretch">
        <Card className="lg:col-span-5 p-5 sm:p-6 flex flex-col justify-between bg-[var(--bg-surface)] border-[var(--border-subtle)] border-t-2 border-t-[var(--accent-primary)] hero-emerald-glow">
          {loading ? (
            <div className="animate-pulse space-y-4">
              <div className="h-4 w-32 rounded bg-[var(--bg-elevated)]" />
              <div className="h-10 w-52 rounded bg-[var(--bg-elevated)]" />
              <div className="h-12 w-full rounded bg-[var(--bg-elevated)]" />
            </div>
          ) : (
            <>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    Saldo Tersedia
                  </span>
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    Buku kas lokal
                  </span>
                </div>
                <div className="mt-2">
                  <MoneyText
                    amount={summary?.availableBalance ?? 0}
                    variant="balance"
                    masked={isMasked}
                    size="hero"
                    className="text-3xl sm:text-4xl font-bold tracking-tight"
                  />
                </div>
                {momNetCashflowDelta !== null && prevTrendPoint ? (
                  <p className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                    <span>Selisih arus kas bersih vs {prevTrendPoint.label}:</span>
                    <MoneyText
                      amount={momNetCashflowDelta}
                      variant={momNetCashflowDelta >= 0 ? 'income' : 'expense'}
                      showSign
                      masked={isMasked}
                      size="sm"
                      className="font-semibold"
                    />
                  </p>
                ) : null}
              </div>

              <div className="mt-5 pt-3.5 border-t border-[var(--border-subtle)] grid grid-cols-2 gap-3 divide-x divide-[var(--border-subtle)] text-xs">
                <div className="min-w-0">
                  <span className="block text-[var(--text-secondary)]">Saldo Bersih</span>
                  <MoneyText
                    amount={summary?.netBalance ?? 0}
                    masked={isMasked}
                    size="sm"
                    className="mt-0.5 block font-semibold text-[var(--text-primary)] truncate"
                  />
                </div>
                <div className="pl-3 min-w-0">
                  <span className="block text-[var(--text-secondary)]">Teralokasi</span>
                  <MoneyText
                    amount={summary?.totalAllocatedSavings ?? 0}
                    masked={isMasked}
                    size="sm"
                    className="mt-0.5 block font-semibold text-[var(--text-primary)] truncate"
                  />
                </div>
              </div>
            </>
          )}
        </Card>

        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          <KpiSummaryCard
            title="Pemasukan"
            amount={summary?.monthlyIncome ?? 0}
            subtitle={`Periode ${getMonthShortLabel(selectedMonth)}`}
            icon={ArrowDownLeft}
            tone="income"
            masked={isMasked}
            loading={loading}
          />
          <KpiSummaryCard
            title="Pengeluaran"
            amount={summary?.monthlyExpense ?? 0}
            subtitle={`Periode ${getMonthShortLabel(selectedMonth)}`}
            icon={ArrowUpRight}
            tone="expense"
            masked={isMasked}
            loading={loading}
          />
          <KpiSummaryCard
            title="Rasio Tabungan"
            formattedValue={
              summary?.savingsRatePct === null || summary?.savingsRatePct === undefined
                ? '-'
                : `${summary.savingsRatePct.toLocaleString('id-ID')}%`
            }
            subtitle={
              summary?.savingsRatePct === null
                ? 'Belum ada pemasukan'
                : 'Dari pemasukan aktif'
            }
            icon={Percent}
            tone={
              summary?.savingsRatePct !== null && (summary?.savingsRatePct ?? 0) < 0
                ? 'warning'
                : 'accent'
            }
            loading={loading}
          />
        </div>
      </div>

      {/* Safe-to-Spend & Financial Health Score (Calm Wealth-Management Ledger) */}
      {!loading && summary && !isEmptyState ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
          {/* Safe-to-Spend Card */}
          <Card className="p-5 sm:p-6 flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
                    Safe-to-Spend
                  </h2>
                  <p className="ui-desc text-xs text-[var(--text-secondary)] mt-0.5">
                    Saldo tersedia dikurangi jadwal tagihan berulang sisa bulan ini
                  </p>
                </div>
                <Badge tone={summary.safeToSpend.safeToSpend < 0 ? 'danger' : 'neutral'}>
                  {summary.safeToSpend.remainingDaysInMonth > 0
                    ? `${summary.safeToSpend.remainingDaysInMonth} hari tersisa`
                    : 'Akhir periode'}
                </Badge>
              </div>

              <div className="flex flex-wrap items-baseline justify-between gap-3 pt-1">
                <MoneyText
                  amount={summary.safeToSpend.safeToSpend}
                  variant={summary.safeToSpend.safeToSpend < 0 ? 'expense' : 'balance'}
                  masked={isMasked}
                  size="lg"
                  className="text-2xl sm:text-3xl font-bold tracking-tight"
                />
                {summary.safeToSpend.dailyAllowance > 0 ? (
                  <span className="text-xs text-[var(--text-secondary)] tabular-nums">
                    Batas harian:{' '}
                    <MoneyText
                      amount={summary.safeToSpend.dailyAllowance}
                      masked={isMasked}
                      size="sm"
                      className="font-semibold text-[var(--text-primary)]"
                    />
                    /hari
                  </span>
                ) : null}
              </div>
            </div>

            <div className="pt-3.5 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <CalendarClock className="w-3.5 h-3.5 text-[var(--status-warning)] shrink-0" aria-hidden="true" />
                <span>Tagihan tersisa ({summary.safeToSpend.upcomingBillsCount}):</span>
                <MoneyText
                  amount={summary.safeToSpend.upcomingBillsTotal}
                  variant={summary.safeToSpend.upcomingBillsTotal > 0 ? 'expense' : 'neutral'}
                  masked={isMasked}
                  size="sm"
                  className="font-semibold"
                />
              </span>
              <Link
                href="/app/calendar"
                className="text-xs font-semibold text-[var(--accent-primary)] hover:underline whitespace-nowrap shrink-0"
              >
                Lihat Kalender
              </Link>
            </div>
          </Card>

          {/* Financial Health Score Card */}
          <Card className="p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
                  Skor Kesehatan Keuangan
                </h2>
                <p className="ui-desc text-xs text-[var(--text-secondary)] mt-0.5">
                  {summary.financialHealth.summary}
                </p>
              </div>

              {summary.financialHealth.overallScore !== null ? (
                <div className="text-right shrink-0">
                  <p className="text-xl sm:text-2xl font-bold tracking-tight tabular-nums text-[var(--text-primary)]">
                    {summary.financialHealth.overallScore}
                    <span className="text-xs font-normal text-[var(--text-secondary)]"> / 100</span>
                  </p>
                  <Badge
                    tone={
                      summary.financialHealth.overallScore >= 80
                        ? 'success'
                        : summary.financialHealth.overallScore >= 65
                        ? 'accent'
                        : summary.financialHealth.overallScore >= 45
                        ? 'warning'
                        : 'danger'
                    }
                  >
                    {summary.financialHealth.grade}
                  </Badge>
                </div>
              ) : (
                <Badge tone="neutral">Belum Tersedia</Badge>
              )}
            </div>

            {summary.financialHealth.pillars.length > 0 ? (
              <div className="space-y-2.5 pt-3 border-t border-[var(--border-subtle)]">
                {summary.financialHealth.pillars.map((pillar) => (
                  <div
                    key={pillar.key}
                    className="space-y-1"
                    title={`${pillar.detail} (Bobot ${pillar.weightPct}%)`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[var(--text-primary)] truncate">
                        {pillar.label}{' '}
                        <span className="font-normal text-[var(--text-secondary)]">
                          ({pillar.weightPct}%)
                        </span>
                      </span>
                      <span className="font-semibold tabular-nums text-[var(--text-primary)] shrink-0">
                        {pillar.score}/100
                      </span>
                    </div>
                    <div
                      role="progressbar"
                      aria-label={`${pillar.label}: ${pillar.score} dari 100`}
                      aria-valuenow={pillar.score}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="h-1.5 w-full rounded-full bg-[var(--bg-elevated)] overflow-hidden"
                    >
                      <div
                        className="h-full rounded-full bg-[var(--accent-graphic)] transition-all"
                        style={{ width: `${pillar.score}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : null}

            <p className="ui-desc text-xs text-[var(--text-secondary)]">
              {summary.financialHealth.formulaNote}
            </p>
          </Card>
        </div>
      ) : null}

      {/* Accounts Strip */}
      {!loading && summary && summary.accounts.length > 0 ? (
        <Card className="p-4 sm:p-5">
          <CardHeader className="mb-3">
            <div>
              <CardTitle>Saldo per Akun</CardTitle>
              <p className="ui-desc text-xs text-[var(--text-secondary)] mt-0.5">
                Ringkasan saldo tiap bank, e-wallet, dan dompet tunai
              </p>
            </div>
            <Link
              href="/app/accounts"
              className="text-xs font-semibold text-[var(--accent-primary)] hover:underline whitespace-nowrap shrink-0"
            >
              Kelola &amp; Transfer
            </Link>
          </CardHeader>
          <div className="flex overflow-x-auto snap-x snap-mandatory gap-3 pb-1 -mx-1 px-1 sm:mx-0 sm:px-0 sm:pb-0 sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:overflow-visible">
            {summary.accounts.slice(0, 4).map((acc) => (
              <Link
                key={acc.id}
                href={`/app/accounts/${acc.id}`}
                className="group min-w-[205px] shrink-0 snap-start sm:min-w-0 flex items-center gap-3 p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] hover:shadow-[var(--card-shadow-hover)] active:scale-[0.99] transition-[border-color,background-color,box-shadow,transform] duration-150"
              >
                <div
                  className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: `${acc.color}18`,
                    color: acc.color,
                  }}
                >
                  <CategoryIcon name={acc.icon} className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                    {acc.name}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)] truncate">
                    {ACCOUNT_TYPE_LABELS[acc.type]}
                  </p>
                  <MoneyText
                    amount={acc.currentBalance}
                    variant="balance"
                    masked={isMasked}
                    size="sm"
                    className="font-bold mt-0.5 block"
                  />
                </div>
                <ChevronRight
                  className="w-4 h-4 text-[var(--text-muted)] group-hover:text-[var(--text-primary)] transition-colors shrink-0"
                  aria-hidden="true"
                />
              </Link>
            ))}
          </div>
        </Card>
      ) : null}

      {/* Empty Welcome CTA if 0 transactions */}
      {isEmptyState ? (
        <div className="space-y-3">
          <EmptyState
            icon={Wallet}
            title="Mulai Catat Keuanganmu secara Lokal & Privat"
            description="Belum ada transaksi tercatat. Tambahkan pemasukan atau pengeluaran pertama Anda, atau pulihkan data dari berkas Backup JSON."
            actionLabel="+ Catat Transaksi Pertama"
            onAction={() => {
              window.location.href = '/app/transactions/new';
            }}
            secondaryActionLabel="Impor Backup JSON"
            onSecondaryAction={() => {
              window.location.href = '/app/settings/backup';
            }}
          />
          <Card className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Database
                className="w-5 h-5 text-[var(--text-secondary)] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  Ingin langsung coba fitur Finora dengan data contoh?
                </p>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Isi otomatis multi-akun (BSI, Bank Jago, GoPay, Dana), transaksi 3 bulan terakhir, anggaran, target, dan jadwal berulang. Dapat dihapus kapan saja dari Pengaturan.
                </p>
              </div>
            </div>
            <Button
              variant="secondary"
              onClick={() => void handleLoadDemo()}
              disabled={loadingDemo}
              className="shrink-0"
            >
              <Database className="w-4 h-4" aria-hidden="true" />
              {loadingDemo ? 'Memuat...' : 'Muat Data Contoh (Demo)'}
            </Button>
          </Card>
        </div>
      ) : null}

      {/* Row 2: Chart + Budget Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7">
          <CashflowMiniChart
            data={summary?.cashflowTrend6Months ?? []}
            loading={loading}
            masked={isMasked}
          />
        </div>

        <Card className="lg:col-span-5 flex flex-col">
          <CardHeader>
            <div>
              <CardTitle>Status Anggaran</CardTitle>
              <p className="ui-desc text-xs text-[var(--text-secondary)] mt-0.5">
                Kategori yang perlu perhatian ditampilkan paling atas
              </p>
            </div>
            <Link
              href="/app/budgets"
              className="text-xs font-semibold text-[var(--accent-primary)] hover:underline whitespace-nowrap shrink-0"
            >
              Kelola
            </Link>
          </CardHeader>

          {loading ? (
            <div className="space-y-3 animate-pulse">
              <div className="h-24 rounded-xl bg-[var(--bg-elevated)]" />
              <div className="h-24 rounded-xl bg-[var(--bg-elevated)]" />
            </div>
          ) : summary && summary.budgetAlerts.length > 0 ? (
            <div className="space-y-3">
              {summary.budgetAlerts.slice(0, 3).map((b) => (
                <BudgetProgressCard key={b.id} budget={b} masked={isMasked} />
              ))}
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/50">
              <AlertTriangle className="w-6 h-6 text-[var(--text-secondary)] mb-2" aria-hidden="true" />
              <p className="text-sm text-[var(--text-secondary)]">
                Belum ada anggaran ditetapkan untuk {formatIndonesianMonth(selectedMonth)}.
              </p>
              <Link
                href="/app/budgets"
                className="mt-3 text-xs font-semibold text-[var(--accent-primary)] hover:underline"
              >
                + Tetapkan Anggaran
              </Link>
            </div>
          )}
        </Card>
      </div>

      {/* Row 3: Recent Transactions + Active Goals */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-7">
          <CardHeader>
            <div>
              <CardTitle>5 Transaksi Terbaru</CardTitle>
              <p className="ui-desc text-xs text-[var(--text-secondary)] mt-0.5">
                Aktivitas pemasukan &amp; pengeluaran terakhir
              </p>
            </div>
            <Link
              href="/app/transactions"
              className="text-xs font-semibold text-[var(--accent-primary)] hover:underline whitespace-nowrap shrink-0"
            >
              Lihat Semua
            </Link>
          </CardHeader>

          {loading ? (
            <div className="space-y-3 animate-pulse">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-14 rounded-xl bg-[var(--bg-elevated)]" />
              ))}
            </div>
          ) : summary && summary.recentTransactions.length > 0 ? (
            <ul className="divide-y divide-[var(--border-subtle)]">
              {summary.recentTransactions.map((tx) => (
                <li key={tx.id}>
                  <Link
                    href={`/app/transactions/${tx.id}/edit`}
                    className="flex items-center justify-between gap-3 py-3 px-2 -mx-2 rounded-xl hover:bg-[var(--bg-elevated)] transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <CategoryBadge
                        name={tx.categoryName}
                        icon={tx.categoryIcon}
                        color={tx.categoryColor}
                        isArchived={tx.categoryArchived}
                        size="sm"
                      />
                      <p className="text-xs text-[var(--text-secondary)] mt-1 truncate pl-9">
                        {formatIndonesianDate(tx.date)} • {tx.accountName} •{' '}
                        {PAYMENT_METHOD_LABELS[tx.paymentMethod]}
                        {tx.note ? ` • ${tx.note}` : ''}
                      </p>
                    </div>
                    <MoneyText
                      amount={tx.amount}
                      variant={tx.type}
                      showSign
                      masked={isMasked}
                      className="font-semibold shrink-0"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-[var(--text-secondary)] py-6 text-center">
              Belum ada transaksi terbaru.
            </p>
          )}
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <div>
              <CardTitle>Target Keuangan Aktif</CardTitle>
              <p className="ui-desc text-xs text-[var(--text-secondary)] mt-0.5">
                Alokasi tabungan terpisah dari pengeluaran
              </p>
            </div>
            <Link
              href="/app/goals"
              className="text-xs font-semibold text-[var(--accent-primary)] hover:underline whitespace-nowrap shrink-0"
            >
              Kelola Target
            </Link>
          </CardHeader>

          {loading ? (
            <div className="space-y-3 animate-pulse">
              <div className="h-20 rounded-xl bg-[var(--bg-elevated)]" />
              <div className="h-20 rounded-xl bg-[var(--bg-elevated)]" />
            </div>
          ) : summary && summary.activeGoals.length > 0 ? (
            <div className="space-y-3">
              {summary.activeGoals.map((goal) => (
                <div
                  key={goal.id}
                  className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
                      {goal.name}
                    </span>
                    <span className="text-xs font-semibold tabular-nums text-[var(--accent-primary)]">
                      {goal.progressPct.toLocaleString('id-ID')}%
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={`Progres target ${goal.name}`}
                    aria-valuenow={Math.round(goal.progressPct)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="w-full h-2 rounded-full bg-[var(--bg-surface)] overflow-hidden"
                  >
                    <div
                      className="h-full rounded-full bg-[var(--accent-graphic)]"
                      style={{ width: `${goal.progressPct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                    <MoneyText amount={goal.currentAmount} masked={isMasked} size="sm" />
                    <span>
                      Target: <MoneyText amount={goal.targetAmount} masked={isMasked} size="sm" />
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center text-center py-8 px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/50">
              <PiggyBank className="w-6 h-6 text-[var(--text-secondary)] mb-2" aria-hidden="true" />
              <p className="text-sm text-[var(--text-secondary)]">
                Belum ada target tabungan aktif.
              </p>
              <Link
                href="/app/goals"
                className="mt-3 text-xs font-semibold text-[var(--accent-primary)] hover:underline"
              >
                + Buat Target Keuangan
              </Link>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
