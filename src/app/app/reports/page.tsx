'use client';

import * as React from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { CategoryIcon } from '@/components/shared/CategoryIcon';
import { EmptyState } from '@/components/shared/EmptyState';
import { FinoraLogo } from '@/components/shared/FinoraLogo';
import { MoneyText } from '@/components/shared/MoneyText';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input, NativeSelect } from '@/components/ui/Input';
import { APP_CONFIG } from '@/config/app';
import { db } from '@/db/database';
import type { TransactionType } from '@/db/types';
import { ACCOUNT_TYPE_LABELS, PAYMENT_METHOD_LABELS } from '@/domain/constants';
import {
  formatIndonesianDate,
  getLocalMonth,
  getLocalToday,
  getMonthDateBounds,
} from '@/domain/dates';
import { triggerBlobDownload } from '@/lib/download';
import { listAccounts } from '@/services/accountService';
import { exportTransactionsCsv } from '@/services/exportService';
import { queryTransactions } from '@/services/transactionService';

export default function ReportsPage() {
  const { bootstrapReady, isMasked, showToast } = useAppContext();
  const bounds = React.useMemo(() => getMonthDateBounds(getLocalMonth()), []);

  const [startDate, setStartDate] = React.useState(bounds.startDate);
  const [endDate, setEndDate] = React.useState(bounds.endDate);
  const [accountFilter, setAccountFilter] = React.useState<string>('all');
  const [typeFilter, setTypeFilter] = React.useState<TransactionType | 'all'>('all');
  const [exporting, setExporting] = React.useState(false);

  const dbCounts = useLiveQuery(async () => {
    const [txCount, accCount, trCount] = await Promise.all([
      db.transactions.count(),
      db.accounts.count(),
      db.accountTransfers.count(),
    ]);
    return `${txCount}-${accCount}-${trCount}`;
  }, [], '');

  const dataState = useLiveQuery(async () => {
    if (!bootstrapReady) return null;
    const [txRes, accountsRes] = await Promise.all([
      queryTransactions({
        startDate,
        endDate,
        accountId: accountFilter === 'all' ? undefined : accountFilter,
        type: typeFilter,
      }),
      listAccounts({ includeArchived: true }),
    ]);
    return { txRes, accountsRes };
  }, [bootstrapReady, startDate, endDate, accountFilter, typeFilter, dbCounts]);

  const handleExportCsv = async () => {
    setExporting(true);
    const res = await exportTransactionsCsv({
      startDate,
      endDate,
      accountId: accountFilter === 'all' ? undefined : accountFilter,
      type: typeFilter,
    });
    setExporting(false);

    if (!res.ok) {
      showToast(res.error.message, 'error');
      return;
    }
    triggerBlobDownload(res.data.blob, res.data.filename);
    showToast(`Laporan CSV berhasil diunduh (${res.data.rowCount} transaksi).`);
  };

  const loading = !bootstrapReady || dataState === undefined || dataState === null;
  const txResult = dataState?.txRes.ok ? dataState.txRes.data : null;
  const allAccounts = React.useMemo(
    () => (dataState?.accountsRes.ok ? dataState.accountsRes.data : []),
    [dataState]
  );
  const activeAccounts = React.useMemo(
    () => allAccounts.filter((a) => !a.isArchived),
    [allAccounts]
  );
  const totalActiveBalance = React.useMemo(
    () => activeAccounts.reduce((sum, acc) => sum + acc.currentBalance, 0),
    [activeAccounts]
  );

  const selectedAccountName = React.useMemo(() => {
    if (accountFilter === 'all') return 'Semua Akun';
    return allAccounts.find((a) => a.id === accountFilter)?.name ?? 'Akun Terpilih';
  }, [accountFilter, allAccounts]);

  const typeFilterLabel =
    typeFilter === 'income'
      ? 'Pemasukan Saja'
      : typeFilter === 'expense'
      ? 'Pengeluaran Saja'
      : 'Semua Tipe';

  const breakdownType: TransactionType = typeFilter === 'income' ? 'income' : 'expense';

  const categoryBreakdown = React.useMemo(() => {
    if (!txResult) return [];
    const grouped = new Map<
      string,
      { id: string; name: string; color: string; total: number; count: number }
    >();

    for (const tx of txResult.items) {
      if (tx.type !== breakdownType) continue;
      const existing = grouped.get(tx.categoryId);
      if (existing) {
        existing.total += tx.amount;
        existing.count += 1;
      } else {
        grouped.set(tx.categoryId, {
          id: tx.categoryId,
          name: tx.categoryName,
          color: tx.categoryColor,
          total: tx.amount,
          count: 1,
        });
      }
    }

    const totalForType = Array.from(grouped.values()).reduce((s, item) => s + item.total, 0);
    return Array.from(grouped.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 6)
      .map((item) => ({
        ...item,
        sharePct: totalForType > 0 ? Math.round((item.total / totalForType) * 1000) / 10 : 0,
      }));
  }, [txResult, breakdownType]);

  const computedSavingsRate = React.useMemo(() => {
    if (!txResult || txResult.summary.totalIncome <= 0) return null;
    const raw =
      ((txResult.summary.totalIncome - txResult.summary.totalExpense) /
        txResult.summary.totalIncome) *
      100;
    return Math.round(raw * 10) / 10;
  }, [txResult]);

  const hasError = dataState && !dataState.txRes.ok;
  const generatedToday = formatIndonesianDate(getLocalToday());

  return (
    <div className="space-y-6 print:space-y-4">
      {/* Toolbar */}
      <Card className="no-print p-4">
        <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 flex-1">
            <div>
              <label
                htmlFor="rep-start"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
              >
                Dari Tanggal
              </label>
              <Input
                id="rep-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div>
              <label
                htmlFor="rep-end"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
              >
                Sampai Tanggal
              </label>
              <Input
                id="rep-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
            <div>
              <label
                htmlFor="rep-account"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
              >
                Akun / Dompet
              </label>
              <NativeSelect
                id="rep-account"
                value={accountFilter}
                onChange={(e) => setAccountFilter(e.target.value)}
              >
                <option value="all">Semua Akun</option>
                {allAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                    {acc.isArchived ? ' (Arsip)' : ''}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div>
              <label
                htmlFor="rep-type"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
              >
                Tipe Transaksi
              </label>
              <NativeSelect
                id="rep-type"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as TransactionType | 'all')}
              >
                <option value="all">Semua Tipe</option>
                <option value="income">Pemasukan</option>
                <option value="expense">Pengeluaran</option>
              </NativeSelect>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              disabled={!txResult || txResult.items.length === 0}
              onClick={() => window.print()}
            >
              <Printer className="w-4 h-4" />
              Cetak Laporan
            </Button>
            <Button
              disabled={exporting || !txResult || txResult.items.length === 0}
              onClick={() => void handleExportCsv()}
            >
              <Download className="w-4 h-4" />
              {exporting ? 'Mengekspor...' : 'Ekspor CSV'}
            </Button>
          </div>
        </div>
      </Card>

      {hasError ? (
        <div
          role="alert"
          className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-sm text-[var(--status-danger-text)]"
        >
          Rentang tanggal laporan tidak valid. Pastikan tanggal mulai tidak lebih besar dari tanggal akhir.
        </div>
      ) : null}

      {/* Executive Print Letterhead */}
      <div className="hidden print:flex items-start justify-between gap-6 pb-4 border-b-2 border-emerald-600">
        <div className="flex items-center gap-3">
          <FinoraLogo size={40} className="rounded-xl" />
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-700">
              {APP_CONFIG.name} — {APP_CONFIG.tagline}
            </p>
            <h1 className="text-xl font-bold text-slate-900 leading-tight">
              LAPORAN KEUANGAN PRIBADI
            </h1>
            <p className="text-xs text-slate-600 mt-0.5">
              Periode: {formatIndonesianDate(startDate)} s.d. {formatIndonesianDate(endDate)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 shrink-0">
          <span className="text-slate-500">Akun:</span>
          <span className="font-semibold text-slate-900 text-right">{selectedAccountName}</span>
          <span className="text-slate-500">Filter Tipe:</span>
          <span className="font-semibold text-slate-900 text-right">{typeFilterLabel}</span>
          <span className="text-slate-500">Total Entri:</span>
          <span className="font-semibold text-slate-900 text-right tabular-nums">
            {txResult?.totalCount ?? 0} transaksi
          </span>
          <span className="text-slate-500">Tanggal Cetak:</span>
          <span className="font-semibold text-slate-900 text-right">{generatedToday}</span>
        </div>
      </div>

      {loading ? (
        <Card className="h-64 animate-pulse" />
      ) : !txResult || txResult.items.length === 0 ? (
        <EmptyState
          icon={FileSpreadsheet}
          title="Tidak ada data pada periode laporan ini"
          description="Sesuaikan rentang tanggal, akun, atau tipe transaksi untuk menghasilkan laporan dan ekspor CSV."
        />
      ) : (
        <>
          {/* Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 print:grid-cols-4 gap-3 sm:gap-4 print-avoid-break">
            <Card className="p-4 print:p-3">
              <p className="text-xs text-[var(--text-secondary)]">Pemasukan</p>
              <MoneyText
                amount={txResult.summary.totalIncome}
                variant="income"
                masked={isMasked}
                size="lg"
                className="mt-1 block"
              />
            </Card>
            <Card className="p-4 print:p-3">
              <p className="text-xs text-[var(--text-secondary)]">Pengeluaran</p>
              <MoneyText
                amount={txResult.summary.totalExpense}
                variant="expense"
                masked={isMasked}
                size="lg"
                className="mt-1 block"
              />
            </Card>
            <Card className="p-4 print:p-3">
              <p className="text-xs text-[var(--text-secondary)]">Arus Kas Bersih</p>
              <MoneyText
                amount={txResult.summary.netCashflow}
                variant="balance"
                masked={isMasked}
                size="lg"
                className="mt-1 block"
              />
            </Card>
            <Card className="p-4 print:p-3">
              <p className="text-xs text-[var(--text-secondary)]">Rasio Tabungan</p>
              <p className="text-lg font-semibold tabular-nums mt-1 text-[var(--text-primary)]">
                {computedSavingsRate === null
                  ? '—'
                  : `${computedSavingsRate.toLocaleString('id-ID')}%`}
              </p>
            </Card>
          </div>

          {/* Category Breakdown & Active Account Balances */}
          <div className="grid grid-cols-1 lg:grid-cols-2 print:grid-cols-2 gap-4 print-avoid-break">
            <Card className="p-4 sm:p-5 print:p-4">
              <CardHeader className="mb-3">
                <div>
                  <CardTitle className="text-sm sm:text-base">
                    {breakdownType === 'income'
                      ? 'Komposisi Pemasukan per Kategori'
                      : 'Komposisi Pengeluaran per Kategori'}
                  </CardTitle>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    6 kategori teratas pada periode laporan
                  </p>
                </div>
              </CardHeader>

              {categoryBreakdown.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)] py-4">
                  Tidak ada transaksi {breakdownType === 'income' ? 'pemasukan' : 'pengeluaran'} pada filter ini.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {categoryBreakdown.map((cat) => (
                    <li key={cat.id} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: cat.color }}
                            aria-hidden="true"
                          />
                          <span className="font-medium text-[var(--text-primary)] truncate">
                            {cat.name}
                          </span>
                          <span className="text-[var(--text-secondary)] shrink-0">
                            ({cat.count}x • {cat.sharePct.toLocaleString('id-ID')}%)
                          </span>
                        </div>
                        <MoneyText
                          amount={cat.total}
                          variant={breakdownType}
                          masked={isMasked}
                          size="sm"
                          className="font-semibold shrink-0"
                        />
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.min(100, Math.max(4, cat.sharePct))}%`,
                            backgroundColor: cat.color,
                          }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card className="p-4 sm:p-5 print:p-4 flex flex-col justify-between">
              <div>
                <CardHeader className="mb-3">
                  <div>
                    <CardTitle className="text-sm sm:text-base">
                      Posisi Saldo Akun Aktif
                    </CardTitle>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                      Saldo terkini masing-masing akun & dompet
                    </p>
                  </div>
                </CardHeader>

                {activeAccounts.length === 0 ? (
                  <p className="text-xs text-[var(--text-secondary)] py-4">
                    Belum ada akun aktif.
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--border-subtle)]">
                    {activeAccounts.map((acc) => {
                      const isSelected = accountFilter === acc.id;
                      return (
                        <li
                          key={acc.id}
                          className="py-2 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
                              style={{
                                backgroundColor: `${acc.color}20`,
                                color: acc.color,
                              }}
                            >
                              <CategoryIcon name={acc.icon} className="w-3.5 h-3.5" />
                            </span>
                            <span className="font-medium text-[var(--text-primary)] truncate">
                              {acc.name}
                            </span>
                            <span className="text-[var(--text-secondary)] shrink-0">
                              • {ACCOUNT_TYPE_LABELS[acc.type]}
                            </span>
                            {isSelected ? <Badge tone="accent">Difilter</Badge> : null}
                          </div>
                          <MoneyText
                            amount={acc.currentBalance}
                            variant="balance"
                            masked={isMasked}
                            size="sm"
                            className="font-semibold shrink-0"
                          />
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {activeAccounts.length > 0 ? (
                <div className="pt-2.5 mt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs font-semibold">
                  <span className="text-[var(--text-secondary)]">Total Saldo Akun Aktif</span>
                  <MoneyText
                    amount={totalActiveBalance}
                    variant="balance"
                    masked={isMasked}
                    size="sm"
                    className="font-bold"
                  />
                </div>
              ) : null}
            </Card>
          </div>

          {/* Transaction Table */}
          <Card className="p-4 sm:p-5 print:p-4">
            <CardHeader className="mb-3">
              <div>
                <CardTitle>Daftar Transaksi Laporan ({txResult.totalCount})</CardTitle>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5 print:hidden">
                  Filter aktif: {selectedAccountName} • {typeFilterLabel}
                </p>
              </div>
            </CardHeader>
            <div className="overflow-x-auto print:overflow-visible">
              <table className="w-full text-left border-collapse text-sm print:text-[11px]">
                <thead>
                  <tr className="bg-[var(--bg-elevated)] border-y border-[var(--border-subtle)] text-xs print:text-[10px] text-[var(--text-secondary)] uppercase tracking-wider">
                    <th className="py-2.5 px-2.5 font-semibold">Tanggal</th>
                    <th className="py-2.5 px-2.5 font-semibold">Tipe</th>
                    <th className="py-2.5 px-2.5 font-semibold">Akun</th>
                    <th className="py-2.5 px-2.5 font-semibold">Kategori</th>
                    <th className="py-2.5 px-2.5 font-semibold">Metode</th>
                    <th className="py-2.5 px-2.5 font-semibold">Catatan</th>
                    <th className="py-2.5 px-2.5 text-right font-semibold">Nominal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {txResult.items.map((tx) => (
                    <tr key={tx.id} className="hover:bg-[var(--bg-elevated)]/40">
                      <td className="py-2.5 px-2.5 whitespace-nowrap tabular-nums">
                        {formatIndonesianDate(tx.date)}
                      </td>
                      <td className="py-2.5 px-2.5 whitespace-nowrap">
                        <span
                          className={
                            tx.type === 'income'
                              ? 'text-[var(--status-success)] font-medium'
                              : 'text-[var(--status-danger-text)] font-medium'
                          }
                        >
                          {tx.type === 'income' ? 'Pemasukan' : 'Pengeluaran'}
                        </span>
                      </td>
                      <td className="py-2.5 px-2.5 whitespace-nowrap font-medium">
                        {tx.accountName}
                      </td>
                      <td className="py-2.5 px-2.5 whitespace-nowrap">{tx.categoryName}</td>
                      <td className="py-2.5 px-2.5 whitespace-nowrap text-xs print:text-[10px] text-[var(--text-secondary)]">
                        {PAYMENT_METHOD_LABELS[tx.paymentMethod]}
                      </td>
                      <td className="py-2.5 px-2.5 max-w-xs truncate print:max-w-none print:whitespace-normal text-[var(--text-secondary)]">
                        {tx.note || '—'}
                      </td>
                      <td className="py-2.5 px-2.5 whitespace-nowrap text-right font-semibold">
                        <MoneyText
                          amount={tx.amount}
                          variant={tx.type}
                          showSign
                          masked={isMasked}
                          className="print:text-[11px]"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-[var(--bg-elevated)] border-t-2 border-[var(--border-subtle)] font-semibold text-xs print:text-[11px]">
                    <td colSpan={6} className="py-2.5 px-2.5 text-right text-[var(--text-secondary)]">
                      Arus Kas Bersih Periode ({txResult.totalCount} transaksi)
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap text-right">
                      <MoneyText
                        amount={txResult.summary.netCashflow}
                        variant="balance"
                        masked={isMasked}
                        className="font-bold print:text-[11px]"
                      />
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </Card>

          {/* Print Footer */}
          <div className="hidden print:flex items-center justify-between pt-3 mt-4 border-t border-slate-300 text-[10px] text-slate-500">
            <span>
              Dokumen dihasilkan secara lokal oleh {APP_CONFIG.name} v{APP_CONFIG.version} — 100% Lokal &amp; Privat
            </span>
            <span>Dicetak pada {generatedToday}</span>
          </div>
        </>
      )}
    </div>
  );
}
