'use client';

import * as React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  ArrowUpRight,
  Pencil,
  Plus,
  RotateCcw,
  Scale,
  Search,
  Trash2,
  Wallet,
} from 'lucide-react';
import { ReconcileAccountDialog } from '@/components/accounts/ReconcileAccountDialog';
import { useAppContext } from '@/components/providers/AppProviders';
import { CategoryBadge } from '@/components/shared/CategoryBadge';
import { CategoryIcon } from '@/components/shared/CategoryIcon';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { EmptyState } from '@/components/shared/EmptyState';
import { MoneyText } from '@/components/shared/MoneyText';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input, NativeSelect } from '@/components/ui/Input';
import { db } from '@/db/database';
import type {
  AccountTransferView,
  AccountView,
  TransactionType,
  TransactionView,
} from '@/db/types';
import { ACCOUNT_TYPE_LABELS, PAYMENT_METHOD_LABELS } from '@/domain/constants';
import { formatIndonesianDate } from '@/domain/dates';
import { formatIdr } from '@/domain/money';
import { cn } from '@/lib/cn';
import {
  deleteAccountTransfer,
  listAccounts,
  listAccountTransfers,
} from '@/services/accountService';
import { deleteTransaction, queryTransactions } from '@/services/transactionService';

type HistoryTab = 'all' | 'transactions' | 'transfers';

type TimelineItem =
  | { kind: 'transaction'; date: string; createdAt: string; tx: TransactionView }
  | { kind: 'transfer'; date: string; createdAt: string; transfer: AccountTransferView };

export default function AccountDetailPage() {
  const params = useParams<{ id: string }>();
  const accountId = typeof params?.id === 'string' ? params.id : '';
  const { bootstrapReady, isMasked, showToast } = useAppContext();

  const [activeTab, setActiveTab] = React.useState<HistoryTab>('all');
  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [startDate, setStartDate] = React.useState('');
  const [endDate, setEndDate] = React.useState('');
  const [typeFilter, setTypeFilter] = React.useState<TransactionType | 'all'>('all');

  const [deleteTarget, setDeleteTarget] = React.useState<
    | { kind: 'transaction'; item: TransactionView }
    | { kind: 'transfer'; item: AccountTransferView }
    | null
  >(null);
  const [deleting, setDeleting] = React.useState(false);
  const [reconcileOpen, setReconcileOpen] = React.useState(false);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 200);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const dbVersion = useLiveQuery(async () => {
    const [accCount, txCount, trCount, catCount] = await Promise.all([
      db.accounts.count(),
      db.transactions.count(),
      db.accountTransfers.count(),
      db.categories.count(),
    ]);
    return `${accCount}-${txCount}-${trCount}-${catCount}`;
  }, [], '');

  const dataState = useLiveQuery(async () => {
    if (!bootstrapReady || !accountId) return null;

    const [accountsRes, txRes, transfersRes] = await Promise.all([
      listAccounts({ includeArchived: true }),
      queryTransactions({
        accountId,
        type: typeFilter === 'all' ? undefined : typeFilter,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        search: debouncedSearch || undefined,
      }),
      listAccountTransfers(),
    ]);

    const account: AccountView | null = accountsRes.ok
      ? accountsRes.data.find((a) => a.id === accountId) ?? null
      : null;

    const accountTransfers = transfersRes.ok
      ? transfersRes.data.filter((tr) => {
          if (tr.fromAccountId !== accountId && tr.toAccountId !== accountId) {
            return false;
          }
          if (startDate && tr.date < startDate) return false;
          if (endDate && tr.date > endDate) return false;
          if (debouncedSearch) {
            const q = debouncedSearch.toLowerCase();
            const matched =
              tr.fromAccountName.toLowerCase().includes(q) ||
              tr.toAccountName.toLowerCase().includes(q) ||
              tr.note.toLowerCase().includes(q);
            if (!matched) return false;
          }
          return true;
        })
      : [];

    return {
      account,
      txItems: txRes.ok ? txRes.data.items : [],
      txSummary: txRes.ok ? txRes.data.summary : null,
      txError: txRes.ok ? null : txRes.error.message,
      transfers: accountTransfers,
    };
  }, [bootstrapReady, accountId, typeFilter, startDate, endDate, debouncedSearch, dbVersion]);

  const timelineItems = React.useMemo<TimelineItem[]>(() => {
    if (!dataState) return [];

    const items: TimelineItem[] = [];
    if (activeTab === 'all' || activeTab === 'transactions') {
      for (const tx of dataState.txItems) {
        items.push({ kind: 'transaction', date: tx.date, createdAt: tx.createdAt, tx });
      }
    }
    if (activeTab === 'all' || activeTab === 'transfers') {
      for (const transfer of dataState.transfers) {
        items.push({
          kind: 'transfer',
          date: transfer.date,
          createdAt: transfer.createdAt,
          transfer,
        });
      }
    }

    return items.sort(
      (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
    );
  }, [dataState, activeTab]);

  const hasActiveFilter =
    Boolean(debouncedSearch) ||
    Boolean(startDate) ||
    Boolean(endDate) ||
    typeFilter !== 'all' ||
    activeTab !== 'all';

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setStartDate('');
    setEndDate('');
    setTypeFilter('all');
    setActiveTab('all');
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);

    if (deleteTarget.kind === 'transaction') {
      const res = await deleteTransaction(deleteTarget.item.id);
      setDeleting(false);
      if (!res.ok) {
        showToast(res.error.message, 'error');
        return;
      }
      showToast('Transaksi berhasil dihapus.');
    } else {
      const res = await deleteAccountTransfer(deleteTarget.item.id);
      setDeleting(false);
      if (!res.ok) {
        showToast(res.error.message, 'error');
        return;
      }
      showToast('Riwayat transfer berhasil dihapus.');
    }

    setDeleteTarget(null);
  };

  if (!bootstrapReady || dataState === undefined || dataState === null) {
    return (
      <div className="space-y-6">
        <div className="h-10 w-44 rounded-xl bg-[var(--bg-surface)] animate-pulse" />
        <Card className="h-32 animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="h-24 animate-pulse" />
          <Card className="h-24 animate-pulse" />
          <Card className="h-24 animate-pulse" />
          <Card className="h-24 animate-pulse" />
        </div>
        <Card className="h-72 animate-pulse" />
      </div>
    );
  }

  if (!dataState.account) {
    return (
      <div className="space-y-4">
        <Link
          href="/app/accounts"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Akun & Dompet
        </Link>
        <EmptyState
          icon={Wallet}
          title="Akun tidak ditemukan"
          description="Akun yang Anda cari mungkin sudah dihapus atau ID akun tidak valid."
        />
      </div>
    );
  }

  const { account, txItems, transfers, txError } = dataState;

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <Link
          href="/app/accounts"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] w-fit"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Akun & Dompet
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {!account.isArchived ? (
            <Button variant="secondary" onClick={() => setReconcileOpen(true)}>
              <Scale className="w-4 h-4" />
              Sesuaikan Saldo
            </Button>
          ) : null}
          <Link
            href="/app/accounts"
            className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-[10px] text-sm font-semibold bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-control)] hover:bg-[var(--bg-elevated)] transition-colors"
          >
            <ArrowRightLeft className="w-4 h-4" />
            Kelola & Transfer
          </Link>
          {!account.isArchived ? (
            <Link
              href={`/app/transactions/new?accountId=${account.id}`}
              className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-[10px] text-sm font-semibold bg-[var(--accent-primary)] text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)] transition-colors"
            >
              <Plus className="w-4 h-4" />
              Catat Transaksi
            </Link>
          ) : null}
        </div>
      </div>

      {/* Account Header */}
      <Card className="p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div
              className="w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 border border-white/10"
              style={{
                backgroundColor: `${account.color}20`,
                color: account.color,
              }}
            >
              <CategoryIcon name={account.icon} className="w-7 h-7" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-bold text-[var(--text-primary)] truncate">
                  {account.name}
                </h2>
                <Badge tone="accent">{ACCOUNT_TYPE_LABELS[account.type]}</Badge>
                {account.isArchived ? <Badge tone="neutral">Diarsipkan</Badge> : null}
              </div>
              <p className="text-sm text-[var(--text-secondary)] mt-0.5 truncate">
                {account.provider && account.provider !== account.name
                  ? account.provider
                  : ACCOUNT_TYPE_LABELS[account.type]}
                {account.note ? ` • ${account.note}` : ''}
              </p>
            </div>
          </div>

          <div className="sm:text-right shrink-0">
            <p className="text-xs text-[var(--text-secondary)]">Saldo Awal</p>
            <p className="text-sm font-semibold tabular-nums text-[var(--text-primary)]">
              {isMasked ? 'Rp •••••••' : formatIdr(account.initialBalance)}
            </p>
          </div>
        </div>
      </Card>

      {/* 4 KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4">
          <p className="text-xs text-[var(--text-secondary)]">Saldo Saat Ini</p>
          <MoneyText
            amount={account.currentBalance}
            variant="balance"
            masked={isMasked}
            size="lg"
            className="mt-1 block font-bold"
          />
          <p className="text-[11px] text-[var(--text-secondary)] mt-1 tabular-nums">
            {account.transactionCount} transaksi tercatat
          </p>
        </Card>

        <Card className="p-4">
          <p className="text-xs text-[var(--text-secondary)]">Total Pemasukan</p>
          <MoneyText
            amount={account.totalIncome}
            variant="income"
            masked={isMasked}
            size="lg"
            className="mt-1 block"
          />
          <p className="text-[11px] text-[var(--text-secondary)] mt-1">Sepanjang waktu</p>
        </Card>

        <Card className="p-4">
          <p className="text-xs text-[var(--text-secondary)]">Total Pengeluaran</p>
          <MoneyText
            amount={account.totalExpense}
            variant="expense"
            masked={isMasked}
            size="lg"
            className="mt-1 block"
          />
          <p className="text-[11px] text-[var(--text-secondary)] mt-1">Sepanjang waktu</p>
        </Card>

        <Card className="p-4">
          <p className="text-xs text-[var(--text-secondary)]">Mutasi Transfer</p>
          <div className="mt-1 space-y-0.5">
            <div className="flex items-center justify-between text-xs gap-2">
              <span className="text-[var(--text-secondary)]">Masuk</span>
              <MoneyText
                amount={account.transferIn}
                variant="income"
                showSign
                masked={isMasked}
                size="sm"
                className="font-semibold"
              />
            </div>
            <div className="flex items-center justify-between text-xs gap-2">
              <span className="text-[var(--text-secondary)]">Keluar</span>
              <MoneyText
                amount={account.transferOut}
                variant="expense"
                showSign
                masked={isMasked}
                size="sm"
                className="font-semibold"
              />
            </div>
          </div>
        </Card>
      </div>

      {/* Filter Bar */}
      <Card className="p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                {
                  key: 'all',
                  label: `Semua Mutasi (${txItems.length + transfers.length})`,
                },
                { key: 'transactions', label: `Transaksi (${txItems.length})` },
                { key: 'transfers', label: `Transfer (${transfers.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={cn(
                  'h-9 px-3.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer border',
                  activeTab === tab.key
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-foreground)] border-transparent'
                    : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {hasActiveFilter ? (
            <Button size="sm" variant="ghost" onClick={resetFilters}>
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Filter
            </Button>
          ) : null}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              aria-label="Cari catatan, kategori, atau akun lawan"
              placeholder="Cari catatan / kategori..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="pl-9"
            />
          </div>

          <div>
            <Input
              aria-label="Dari tanggal"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>

          <div>
            <Input
              aria-label="Sampai tanggal"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>

          <div>
            <NativeSelect
              aria-label="Filter tipe transaksi"
              value={typeFilter}
              disabled={activeTab === 'transfers'}
              onChange={(e) => setTypeFilter(e.target.value as TransactionType | 'all')}
            >
              <option value="all">Semua Tipe Transaksi</option>
              <option value="income">Pemasukan Saja</option>
              <option value="expense">Pengeluaran Saja</option>
            </NativeSelect>
          </div>
        </div>

        {txError ? (
          <div
            role="alert"
            className="rounded-xl bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-[var(--status-danger-text)]"
          >
            {txError}
          </div>
        ) : null}
      </Card>

      {/* Timeline List */}
      {timelineItems.length === 0 ? (
        <EmptyState
          icon={ArrowRightLeft}
          title="Belum ada riwayat pada akun ini"
          description={
            hasActiveFilter
              ? 'Tidak ada mutasi yang sesuai filter saat ini. Coba ubah kata kunci atau rentang tanggal.'
              : `Catat transaksi pertama menggunakan akun ${account.name} atau lakukan transfer antar-akun.`
          }
          actionLabel={hasActiveFilter ? 'Reset Filter' : undefined}
          onAction={hasActiveFilter ? resetFilters : undefined}
        />
      ) : (
        <Card className="p-0 overflow-hidden">
          <ul className="divide-y divide-[var(--border-subtle)]">
            {timelineItems.map((entry) => {
              if (entry.kind === 'transaction') {
                const { tx } = entry;
                return (
                  <li
                    key={`tx-${tx.id}`}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[var(--bg-elevated)]/40 transition-colors"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <CategoryBadge
                          name={tx.categoryName}
                          icon={tx.categoryIcon}
                          color={tx.categoryColor}
                          isArchived={tx.categoryArchived}
                          size="sm"
                        />
                        <Badge tone={tx.type === 'income' ? 'success' : 'danger'}>
                          {tx.type === 'income' ? (
                            <ArrowDownLeft className="w-3 h-3" />
                          ) : (
                            <ArrowUpRight className="w-3 h-3" />
                          )}
                          {tx.type === 'income' ? 'Pemasukan' : 'Pengeluaran'}
                        </Badge>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {formatIndonesianDate(tx.date)} •{' '}
                        {PAYMENT_METHOD_LABELS[tx.paymentMethod]}
                        {tx.note ? ` • ${tx.note}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                      <MoneyText
                        amount={tx.amount}
                        variant={tx.type}
                        showSign
                        masked={isMasked}
                        className="font-bold"
                      />
                      <Link
                        href={`/app/transactions/${tx.id}/edit`}
                        aria-label="Ubah transaksi"
                        className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors"
                      >
                        <Pencil className="w-4 h-4" />
                      </Link>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Hapus transaksi"
                        onClick={() => setDeleteTarget({ kind: 'transaction', item: tx })}
                      >
                        <Trash2 className="w-4 h-4 text-[var(--status-danger-text)]" />
                      </Button>
                    </div>
                  </li>
                );
              }

              const { transfer } = entry;
              const isIncoming = transfer.toAccountId === accountId;
              const outgoingImpact = transfer.amount + transfer.adminFee;

              return (
                <li
                  key={`tr-${transfer.id}`}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[var(--bg-elevated)]/40 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-emerald-500/15 text-[var(--accent-primary)] border border-emerald-500/30 shrink-0">
                        <ArrowRightLeft className="w-3.5 h-3.5" />
                      </span>
                      <span className="text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 flex-wrap">
                        <span>{transfer.fromAccountName}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                        <span>{transfer.toAccountName}</span>
                      </span>
                      <Badge tone={isIncoming ? 'accent' : 'warning'}>
                        {isIncoming ? 'Transfer Masuk' : 'Transfer Keluar'}
                      </Badge>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {formatIndonesianDate(transfer.date)}
                      {!isIncoming && transfer.adminFee > 0 ? (
                        <>
                          {' '}
                          • Termasuk biaya admin{' '}
                          <MoneyText amount={transfer.adminFee} masked={isMasked} size="sm" />
                        </>
                      ) : null}
                      {transfer.note ? ` • ${transfer.note}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                    <MoneyText
                      amount={isIncoming ? transfer.amount : outgoingImpact}
                      variant={isIncoming ? 'income' : 'expense'}
                      showSign
                      masked={isMasked}
                      className="font-bold"
                    />
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Hapus riwayat transfer"
                      onClick={() => setDeleteTarget({ kind: 'transfer', item: transfer })}
                    >
                      <Trash2 className="w-4 h-4 text-[var(--status-danger-text)]" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={
          deleteTarget?.kind === 'transfer'
            ? 'Hapus Riwayat Transfer?'
            : 'Hapus Transaksi?'
        }
        description={
          deleteTarget?.kind === 'transfer'
            ? `Transfer dari ${deleteTarget.item.fromAccountName} ke ${deleteTarget.item.toAccountName} sebesar ${formatIdr(deleteTarget.item.amount)} akan dihapus dan saldo kedua akun disesuaikan otomatis.`
            : deleteTarget?.kind === 'transaction'
            ? `Transaksi ${deleteTarget.item.categoryName} sebesar ${formatIdr(deleteTarget.item.amount)} pada ${formatIndonesianDate(deleteTarget.item.date)} akan dihapus permanen.`
            : ''
        }
        loading={deleting}
        onConfirm={handleConfirmDelete}
      />

      <ReconcileAccountDialog
        account={account}
        open={reconcileOpen}
        onOpenChange={setReconcileOpen}
      />
    </div>
  );
}
