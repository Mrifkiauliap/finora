'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeftRight,
  FolderSync,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Tags,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { CategoryBadge } from '@/components/shared/CategoryBadge';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { EmptyState } from '@/components/shared/EmptyState';
import { MoneyText } from '@/components/shared/MoneyText';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Dialog, DialogContent } from '@/components/ui/Dialog';
import { Input, NativeSelect } from '@/components/ui/Input';
import { db } from '@/db/database';
import type { PaymentMethod, TransactionType, TransactionView } from '@/db/types';
import {
  ACCOUNT_TYPE_LABELS,
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
} from '@/domain/constants';
import { format, subDays } from 'date-fns';
import {
  formatIndonesianDate,
  getLocalMonth,
  getLocalToday,
  getMonthDateBounds,
  parseLocalDate,
  shiftMonth,
} from '@/domain/dates';
import { cn } from '@/lib/cn';
import {
  bulkDeleteTransactions,
  bulkUpdateTransactionsAccount,
  bulkUpdateTransactionsCategory,
  deleteTransaction,
  queryTransactions,
  type TransactionQueryResult,
} from '@/services/transactionService';

export default function TransactionsPage() {
  const router = useRouter();
  const { bootstrapReady, isMasked, showToast } = useAppContext();
  const defaultBounds = React.useMemo(() => getMonthDateBounds(getLocalMonth()), []);

  const periodPresets = React.useMemo(() => {
    const today = getLocalToday();
    const currentMonth = getLocalMonth();
    const currentBounds = getMonthDateBounds(currentMonth);
    const prevBounds = getMonthDateBounds(shiftMonth(currentMonth, -1));
    const sevenDaysStart = format(subDays(parseLocalDate(today), 6), 'yyyy-MM-dd');

    return [
      { id: 'today', label: 'Hari Ini', startDate: today, endDate: today },
      { id: '7d', label: '7 Hari', startDate: sevenDaysStart, endDate: today },
      {
        id: 'this_month',
        label: 'Bulan Ini',
        startDate: currentBounds.startDate,
        endDate: currentBounds.endDate,
      },
      {
        id: 'last_month',
        label: 'Bulan Lalu',
        startDate: prevBounds.startDate,
        endDate: prevBounds.endDate,
      },
      { id: 'all', label: 'Semua Waktu', startDate: '', endDate: '' },
    ] as const;
  }, []);

  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [startDate, setStartDate] = React.useState(defaultBounds.startDate);
  const [endDate, setEndDate] = React.useState(defaultBounds.endDate);
  const [typeFilter, setTypeFilter] = React.useState<TransactionType | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = React.useState<string>('all');
  const [accountFilter, setAccountFilter] = React.useState<string>('all');
  const [paymentFilter, setPaymentFilter] = React.useState<PaymentMethod | 'all'>('all');
  const [sortBy, setSortBy] = React.useState<'date' | 'amount'>('date');
  const [sortDir, setSortDir] = React.useState<'desc' | 'asc'>('desc');
  const [page, setPage] = React.useState(1);
  const pageSize = 25;

  const [mobileFilterOpen, setMobileFilterOpen] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<TransactionView | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(() => new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = React.useState(false);
  const [bulkAccountOpen, setBulkAccountOpen] = React.useState(false);
  const [bulkCategoryOpen, setBulkCategoryOpen] = React.useState(false);
  const [bulkTargetAccountId, setBulkTargetAccountId] = React.useState('');
  const [bulkTargetCategoryId, setBulkTargetCategoryId] = React.useState('');
  const [bulkProcessing, setBulkProcessing] = React.useState(false);

  React.useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 200);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const categories = useLiveQuery(() => db.categories.toArray(), [], []);
  const accounts = useLiveQuery(() => db.accounts.toArray(), [], []);
  const totalDbCount = useLiveQuery(() => db.transactions.count(), [], 0);

  const queryState = useLiveQuery(async (): Promise<{
    ok: boolean;
    data?: TransactionQueryResult;
    errorMessage?: string;
  }> => {
    if (!bootstrapReady) return { ok: true };
    const res = await queryTransactions({
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      type: typeFilter,
      categoryId: categoryFilter,
      accountId: accountFilter,
      paymentMethod: paymentFilter,
      search: debouncedSearch,
      sortBy,
      sortDir,
      page,
      pageSize,
    });
    if (!res.ok) return { ok: false, errorMessage: res.error.message };
    return { ok: true, data: res.data };
  }, [
    bootstrapReady,
    startDate,
    endDate,
    typeFilter,
    categoryFilter,
    accountFilter,
    paymentFilter,
    debouncedSearch,
    sortBy,
    sortDir,
    page,
    totalDbCount,
  ]);

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setStartDate(defaultBounds.startDate);
    setEndDate(defaultBounds.endDate);
    setTypeFilter('all');
    setCategoryFilter('all');
    setAccountFilter('all');
    setPaymentFilter('all');
    setSortBy('date');
    setSortDir('desc');
    setPage(1);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const res = await deleteTransaction(deleteTarget.id);
    setDeleting(false);
    setDeleteTarget(null);
    if (!res.ok) {
      showToast(res.error.message, 'error');
      return;
    }
    showToast('Transaksi berhasil dihapus.');
  };

  const activeFilterCount =
    (typeFilter !== 'all' ? 1 : 0) +
    (categoryFilter !== 'all' ? 1 : 0) +
    (accountFilter !== 'all' ? 1 : 0) +
    (paymentFilter !== 'all' ? 1 : 0) +
    (startDate !== defaultBounds.startDate || endDate !== defaultBounds.endDate ? 1 : 0);

  const loading = !bootstrapReady || queryState === undefined;
  const result = queryState?.data;
  const totalPages = result ? Math.max(1, Math.ceil(result.totalCount / pageSize)) : 1;

  React.useEffect(() => {
    setSelectedIds(new Set());
  }, [
    startDate,
    endDate,
    typeFilter,
    categoryFilter,
    accountFilter,
    paymentFilter,
    debouncedSearch,
    sortBy,
    sortDir,
    page,
  ]);

  const activeAccounts = React.useMemo(
    () => accounts.filter((a) => !a.isArchived),
    [accounts]
  );

  const visibleItems = React.useMemo(() => result?.items ?? [], [result?.items]);
  const allVisibleSelected =
    visibleItems.length > 0 && visibleItems.every((item) => selectedIds.has(item.id));

  const selectedItems = React.useMemo(
    () => visibleItems.filter((tx) => selectedIds.has(tx.id)),
    [visibleItems, selectedIds]
  );

  const selectedTypes = React.useMemo(
    () => Array.from(new Set(selectedItems.map((tx) => tx.type))),
    [selectedItems]
  );
  const singleSelectedType: TransactionType | null =
    selectedTypes.length === 1 ? (selectedTypes[0] ?? null) : null;

  const eligibleBulkCategories = React.useMemo(() => {
    if (!singleSelectedType) return [];
    return categories
      .filter((c) => !c.isArchived && c.type === singleSelectedType)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [categories, singleSelectedType]);

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(visibleItems.map((tx) => tx.id)));
    }
  };

  const openBulkAccountDialog = () => {
    setBulkTargetAccountId(activeAccounts[0]?.id ?? '');
    setBulkAccountOpen(true);
  };

  const openBulkCategoryDialog = () => {
    setBulkTargetCategoryId(eligibleBulkCategories[0]?.id ?? '');
    setBulkCategoryOpen(true);
  };

  const handleBulkDeleteConfirm = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setBulkProcessing(true);
    const res = await bulkDeleteTransactions(ids);
    setBulkProcessing(false);
    setBulkDeleteOpen(false);
    if (!res.ok) {
      showToast(res.error.message, 'error');
      return;
    }
    setSelectedIds(new Set());
    showToast(`${res.data.deletedCount} transaksi berhasil dihapus.`);
  };

  const handleBulkAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ids = Array.from(selectedIds);
    if (ids.length === 0 || !bulkTargetAccountId) return;
    setBulkProcessing(true);
    const res = await bulkUpdateTransactionsAccount(ids, bulkTargetAccountId);
    setBulkProcessing(false);
    if (!res.ok) {
      showToast(res.error.message, 'error');
      return;
    }
    setBulkAccountOpen(false);
    setSelectedIds(new Set());
    showToast(`${res.data.updatedCount} transaksi dipindahkan ke akun baru.`);
  };

  const handleBulkCategorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ids = Array.from(selectedIds);
    if (ids.length === 0 || !bulkTargetCategoryId) return;
    setBulkProcessing(true);
    const res = await bulkUpdateTransactionsCategory(ids, bulkTargetCategoryId);
    setBulkProcessing(false);
    if (!res.ok) {
      showToast(res.error.message, 'error');
      return;
    }
    setBulkCategoryOpen(false);
    setSelectedIds(new Set());
    showToast(`Kategori ${res.data.updatedCount} transaksi berhasil diperbarui.`);
  };

  const filterControls = (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
      <div>
        <label htmlFor="flt-start" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
          Dari Tanggal
        </label>
        <Input
          id="flt-start"
          type="date"
          value={startDate}
          onChange={(e) => {
            setStartDate(e.target.value);
            setPage(1);
          }}
        />
      </div>
      <div>
        <label htmlFor="flt-end" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
          Sampai Tanggal
        </label>
        <Input
          id="flt-end"
          type="date"
          value={endDate}
          onChange={(e) => {
            setEndDate(e.target.value);
            setPage(1);
          }}
        />
      </div>
      <div>
        <label htmlFor="flt-type" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
          Tipe
        </label>
        <NativeSelect
          id="flt-type"
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value as TransactionType | 'all');
            setPage(1);
          }}
        >
          <option value="all">Semua Tipe</option>
          <option value="expense">Pengeluaran</option>
          <option value="income">Pemasukan</option>
        </NativeSelect>
      </div>
      <div>
        <label htmlFor="flt-acc" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
          Akun
        </label>
        <NativeSelect
          id="flt-acc"
          value={accountFilter}
          onChange={(e) => {
            setAccountFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">Semua Akun</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ({ACCOUNT_TYPE_LABELS[a.type]})
            </option>
          ))}
        </NativeSelect>
      </div>
      <div>
        <label htmlFor="flt-cat" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
          Kategori
        </label>
        <NativeSelect
          id="flt-cat"
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">Semua Kategori</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.type === 'income' ? 'Masuk' : 'Keluar'})
            </option>
          ))}
        </NativeSelect>
      </div>
      <div>
        <label htmlFor="flt-pay" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
          Metode
        </label>
        <NativeSelect
          id="flt-pay"
          value={paymentFilter}
          onChange={(e) => {
            setPaymentFilter(e.target.value as PaymentMethod | 'all');
            setPage(1);
          }}
        >
          <option value="all">Semua Metode</option>
          {PAYMENT_METHODS.map((pm) => (
            <option key={pm} value={pm}>
              {PAYMENT_METHOD_LABELS[pm]}
            </option>
          ))}
        </NativeSelect>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Top Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <Input
            aria-label="Cari catatan, akun, atau nama kategori"
            placeholder="Cari catatan, akun, atau kategori..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="pl-10"
          />
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            className="lg:hidden"
            onClick={() => setMobileFilterOpen(true)}
          >
            <SlidersHorizontal className="w-4 h-4" />
            Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
          </Button>
          <NativeSelect
            aria-label="Urutkan transaksi"
            value={`${sortBy}:${sortDir}`}
            onChange={(e) => {
              const [sb, sd] = e.target.value.split(':') as ['date' | 'amount', 'desc' | 'asc'];
              setSortBy(sb);
              setSortDir(sd);
            }}
            className="w-auto min-w-[155px]"
          >
            <option value="date:desc">Terbaru</option>
            <option value="date:asc">Terlama</option>
            <option value="amount:desc">Nominal Terbesar</option>
            <option value="amount:asc">Nominal Terkecil</option>
          </NativeSelect>
          <Button variant="ghost" onClick={resetFilters} title="Reset Filter">
            <RotateCcw className="w-4 h-4" />
            <span className="hidden sm:inline">Reset</span>
          </Button>
          <Link
            href="/app/transactions/import"
            title="Impor Transaksi CSV"
            className="inline-flex items-center gap-1.5 h-10 px-3 rounded-[10px] bg-[var(--bg-surface)] border border-[var(--border-control)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] font-medium text-sm"
          >
            <Upload className="w-4 h-4 text-[var(--accent-primary)]" />
            <span className="hidden md:inline">Impor CSV</span>
          </Link>
          <Link
            href="/app/transactions/new"
            className="hidden sm:inline-flex items-center gap-1.5 h-10 px-4 rounded-[10px] bg-[var(--accent-primary)] text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)] font-semibold text-sm"
          >
            <Plus className="w-4 h-4" />
            Catat
          </Link>
        </div>
      </div>

      {/* 1-Tap Period Preset Chips */}
      <div
        role="group"
        aria-label="Preset rentang periode transaksi"
        className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0"
      >
        {periodPresets.map((preset) => {
          const isActive =
            startDate === preset.startDate && endDate === preset.endDate;
          return (
            <button
              key={preset.id}
              type="button"
              aria-pressed={isActive}
              onClick={() => {
                setStartDate(preset.startDate);
                setEndDate(preset.endDate);
                setPage(1);
              }}
              className={cn(
                'inline-flex items-center justify-center min-h-11 sm:min-h-8 px-3 rounded-lg text-xs font-semibold whitespace-nowrap border transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]',
                isActive
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-foreground)] border-transparent'
                  : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)] hover:border-[var(--border-control)]'
              )}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {/* Desktop Filter Panel */}
      <Card className="hidden lg:block p-4">{filterControls}</Card>

      {queryState && !queryState.ok ? (
        <div
          role="alert"
          className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-sm text-[var(--status-danger-text)]"
        >
          {queryState.errorMessage}
        </div>
      ) : null}

      {/* Filter Summary Strip */}
      {result ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <Card className="p-3.5 sm:p-4">
            <p className="text-xs text-[var(--text-secondary)]">Pemasukan Filter</p>
            <MoneyText
              amount={result.summary.totalIncome}
              variant="income"
              masked={isMasked}
              className="font-bold text-sm sm:text-base mt-1 block"
            />
          </Card>
          <Card className="p-3.5 sm:p-4">
            <p className="text-xs text-[var(--text-secondary)]">Pengeluaran Filter</p>
            <MoneyText
              amount={result.summary.totalExpense}
              variant="expense"
              masked={isMasked}
              className="font-bold text-sm sm:text-base mt-1 block"
            />
          </Card>
          <Card className="p-3.5 sm:p-4 col-span-2 sm:col-span-1">
            <p className="text-xs text-[var(--text-secondary)]">
              Selisih ({result.totalCount} tx)
            </p>
            <MoneyText
              amount={result.summary.netCashflow}
              variant="balance"
              masked={isMasked}
              className="font-bold text-sm sm:text-base mt-1 block"
            />
          </Card>
        </div>
      ) : null}

      {/* List / Table */}
      {loading ? (
        <Card className="space-y-3 animate-pulse">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-14 rounded-xl bg-[var(--bg-elevated)]" />
          ))}
        </Card>
      ) : !result || result.items.length === 0 ? (
        totalDbCount === 0 ? (
          <EmptyState
            icon={ArrowLeftRight}
            title="Belum ada transaksi tercatat"
            description="Mulai catat pemasukan dan pengeluaran harian Anda untuk memantau arus kas secara lokal."
            actionLabel="+ Catat Transaksi"
            onAction={() => {
              router.push('/app/transactions/new');
            }}
          />
        ) : (
          <EmptyState
            icon={Search}
            title="Tidak ada transaksi yang cocok"
            description="Coba ubah kata kunci pencarian atau rentang tanggal pada filter."
            actionLabel="Reset Filter"
            onAction={resetFilters}
          />
        )
      ) : (
        <>
          {/* Bulk Action Bar */}
          {selectedIds.size > 0 ? (
            <Card className="sticky top-16 z-20 p-3 sm:px-4 border-emerald-500/40 bg-[var(--bg-surface)] shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center justify-between sm:justify-start gap-3">
                <span className="text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                  {selectedIds.size} transaksi dipilih
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Batal
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={activeAccounts.length === 0}
                  onClick={openBulkAccountDialog}
                >
                  <FolderSync className="w-3.5 h-3.5" />
                  Pindah Akun
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!singleSelectedType || eligibleBulkCategories.length === 0}
                  title={
                    !singleSelectedType
                      ? 'Pilih transaksi dengan 1 tipe saja (pemasukan atau pengeluaran) untuk ubah kategori.'
                      : 'Ubah kategori seluruh transaksi terpilih'
                  }
                  onClick={openBulkCategoryDialog}
                >
                  <Tags className="w-3.5 h-3.5" />
                  Ubah Kategori
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => setBulkDeleteOpen(true)}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus ({selectedIds.size})
                </Button>
              </div>
            </Card>
          ) : null}

          {/* Desktop Table */}
          <Card className="hidden md:block p-0 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-xs font-semibold text-[var(--text-secondary)]">
                    <th className="py-3 pl-3.5 pr-1.5 w-9">
                      <input
                        type="checkbox"
                        aria-label="Pilih semua transaksi di halaman ini"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAllVisible}
                        className="h-4 w-4 rounded accent-[var(--accent-primary)] cursor-pointer"
                      />
                    </th>
                    <th className="py-3 px-2.5">Tanggal</th>
                    <th className="py-3 px-2.5">Kategori</th>
                    <th className="py-3 px-2.5">Akun &amp; Metode</th>
                    <th className="py-3 px-2.5">Catatan</th>
                    <th className="py-3 px-2.5 text-right">Nominal</th>
                    <th className="py-3 pl-2 pr-3.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                  {result.items.map((tx) => {
                    const checked = selectedIds.has(tx.id);
                    return (
                      <tr
                        key={tx.id}
                        className={
                          checked
                            ? 'bg-emerald-500/5 hover:bg-emerald-500/10 transition-colors'
                            : 'hover:bg-[var(--bg-elevated)]/60 transition-colors'
                        }
                      >
                        <td className="py-3 pl-3.5 pr-1.5">
                          <input
                            type="checkbox"
                            aria-label={`Pilih transaksi ${tx.categoryName} ${tx.date}`}
                            checked={checked}
                            onChange={() => toggleSelectId(tx.id)}
                            className="h-4 w-4 rounded accent-[var(--accent-primary)] cursor-pointer"
                          />
                        </td>
                        <td className="py-3 px-2.5 whitespace-nowrap tabular-nums text-xs sm:text-sm text-[var(--text-secondary)]">
                          {formatIndonesianDate(tx.date)}
                        </td>
                      <td className="py-3 px-2.5">
                        <CategoryBadge
                          name={tx.categoryName}
                          icon={tx.categoryIcon}
                          color={tx.categoryColor}
                          isArchived={tx.categoryArchived}
                          size="sm"
                        />
                      </td>
                      <td className="py-3 px-2.5 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: tx.accountColor }}
                            aria-hidden="true"
                          />
                          {tx.accountName}
                        </span>
                        <span className="block text-[11px] text-[var(--text-secondary)] pl-3.5">
                          {PAYMENT_METHOD_LABELS[tx.paymentMethod]}
                        </span>
                      </td>
                      <td className="py-3 px-2.5 max-w-[140px] xl:max-w-[220px] truncate text-xs sm:text-sm text-[var(--text-secondary)]">
                        {tx.note || '-'}
                      </td>
                      <td className="py-3 px-2.5 whitespace-nowrap text-right font-semibold">
                        <MoneyText
                          amount={tx.amount}
                          variant={tx.type}
                          showSign
                          masked={isMasked}
                        />
                      </td>
                      <td className="py-3 pl-2 pr-3.5 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1">
                          <Link
                            href={`/app/transactions/${tx.id}/edit`}
                            aria-label={`Ubah transaksi ${tx.categoryName}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] transition-colors"
                          >
                            <Pencil className="w-4 h-4" aria-hidden="true" />
                          </Link>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Hapus transaksi ${tx.categoryName}`}
                            onClick={() => setDeleteTarget(tx)}
                          >
                            <Trash2 className="w-4 h-4 text-[var(--status-danger-text)]" aria-hidden="true" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile Stacked List */}
          <div className="md:hidden space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={toggleSelectAllVisible}
                  className="h-4 w-4 rounded accent-[var(--accent-primary)] cursor-pointer"
                />
                <span>Pilih semua di halaman ({visibleItems.length})</span>
              </label>
            </div>
            {result.items.map((tx) => {
              const checked = selectedIds.has(tx.id);
              return (
              <Card
                key={tx.id}
                className={checked ? 'p-4 border-emerald-500/50 bg-emerald-500/5' : 'p-4'}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="pt-0.5 shrink-0">
                    <input
                      type="checkbox"
                      aria-label={`Pilih transaksi ${tx.categoryName} ${tx.date}`}
                      checked={checked}
                      onChange={() => toggleSelectId(tx.id)}
                      className="h-4 w-4 rounded accent-[var(--accent-primary)] cursor-pointer"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <CategoryBadge
                      name={tx.categoryName}
                      icon={tx.categoryIcon}
                      color={tx.categoryColor}
                      isArchived={tx.categoryArchived}
                      size="sm"
                    />
                    <p className="text-xs text-[var(--text-secondary)] mt-1.5">
                      {formatIndonesianDate(tx.date)} • {tx.accountName} •{' '}
                      {PAYMENT_METHOD_LABELS[tx.paymentMethod]}
                    </p>
                    {tx.note ? (
                      <p className="text-xs text-[var(--text-primary)] mt-1 break-words">
                        {tx.note}
                      </p>
                    ) : null}
                  </div>
                  <div className="text-right shrink-0 space-y-2">
                    <MoneyText
                      amount={tx.amount}
                      variant={tx.type}
                      showSign
                      masked={isMasked}
                      className="font-bold block"
                    />
                    <div className="inline-flex items-center gap-1.5">
                      <Link
                        href={`/app/transactions/${tx.id}/edit`}
                        aria-label={`Ubah transaksi ${tx.categoryName}`}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-[10px] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] active:scale-95 transition-colors"
                      >
                        <Pencil className="w-4 h-4" aria-hidden="true" />
                      </Link>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Hapus transaksi ${tx.categoryName}`}
                        onClick={() => setDeleteTarget(tx)}
                      >
                        <Trash2 className="w-4 h-4 text-[var(--status-danger-text)]" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                </div>
              </Card>
              );
            })}
          </div>

          {/* Pagination */}
          {totalPages > 1 ? (
            <div className="flex items-center justify-between pt-2">
              <p className="text-xs text-[var(--text-secondary)] tabular-nums">
                Halaman {page} dari {totalPages}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Sebelumnya
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Berikutnya
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}

      {/* Mobile Filter Dialog */}
      <Dialog open={mobileFilterOpen} onOpenChange={setMobileFilterOpen}>
        <DialogContent title="Filter Transaksi">
          <div className="space-y-4">
            {filterControls}
            <div className="flex justify-between pt-2">
              <Button variant="ghost" onClick={resetFilters}>
                Reset
              </Button>
              <Button onClick={() => setMobileFilterOpen(false)}>Terapkan</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Confirm Delete */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Hapus Transaksi?"
        description={
          deleteTarget
            ? `Transaksi "${deleteTarget.categoryName}" pada ${formatIndonesianDate(deleteTarget.date)} akan dihapus permanen dari penyimpanan lokal.`
            : ''
        }
        loading={deleting}
        onConfirm={handleConfirmDelete}
      />

      {/* Bulk Delete Confirm */}
      <ConfirmDialog
        open={bulkDeleteOpen}
        onOpenChange={setBulkDeleteOpen}
        title={`Hapus ${selectedIds.size} Transaksi?`}
        description={`Sebanyak ${selectedIds.size} transaksi terpilih akan dihapus permanen dari penyimpanan lokal dan saldo akun akan menyesuaikan otomatis.`}
        confirmLabel={`Hapus ${selectedIds.size} Transaksi`}
        loading={bulkProcessing}
        onConfirm={handleBulkDeleteConfirm}
      />

      {/* Bulk Move Account Dialog */}
      <Dialog open={bulkAccountOpen} onOpenChange={setBulkAccountOpen}>
        <DialogContent
          title="Pindah Akun Massal"
          description={`Pindahkan ${selectedIds.size} transaksi terpilih ke akun lain.`}
        >
          <form onSubmit={(e) => void handleBulkAccountSubmit(e)} className="space-y-4">
            <div>
              <label
                htmlFor="bulk-account-select"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
              >
                Akun Tujuan
              </label>
              <NativeSelect
                id="bulk-account-select"
                value={bulkTargetAccountId}
                onChange={(e) => setBulkTargetAccountId(e.target.value)}
                required
              >
                {activeAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({ACCOUNT_TYPE_LABELS[acc.type]})
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setBulkAccountOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={bulkProcessing || !bulkTargetAccountId}>
                {bulkProcessing ? 'Menyimpan...' : 'Pindahkan'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Bulk Change Category Dialog */}
      <Dialog open={bulkCategoryOpen} onOpenChange={setBulkCategoryOpen}>
        <DialogContent
          title="Ubah Kategori Massal"
          description={`Perbarui kategori untuk ${selectedIds.size} transaksi ${
            singleSelectedType === 'income' ? 'pemasukan' : 'pengeluaran'
          } terpilih.`}
        >
          <form onSubmit={(e) => void handleBulkCategorySubmit(e)} className="space-y-4">
            <div>
              <label
                htmlFor="bulk-category-select"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
              >
                Kategori Baru
              </label>
              <NativeSelect
                id="bulk-category-select"
                value={bulkTargetCategoryId}
                onChange={(e) => setBulkTargetCategoryId(e.target.value)}
                required
              >
                {eligibleBulkCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setBulkCategoryOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={bulkProcessing || !bulkTargetCategoryId}>
                {bulkProcessing ? 'Menyimpan...' : 'Simpan Kategori'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
