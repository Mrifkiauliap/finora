'use client';

import * as React from 'react';
import Link from 'next/link';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  ArrowRightLeft,
  ChevronRight,
  Pencil,
  Plus,
  Scale,
  Trash2,
  Wallet,
} from 'lucide-react';
import { ReconcileAccountDialog } from '@/components/accounts/ReconcileAccountDialog';
import { useAppContext } from '@/components/providers/AppProviders';
import { CategoryIcon } from '@/components/shared/CategoryIcon';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { CurrencyInput } from '@/components/shared/CurrencyInput';
import { EmptyState } from '@/components/shared/EmptyState';
import { IconColorPicker } from '@/components/shared/IconColorPicker';
import { MoneyText } from '@/components/shared/MoneyText';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader, CardTitle } from '@/components/ui/Card';
import { Dialog, DialogContent } from '@/components/ui/Dialog';
import { Input, NativeSelect } from '@/components/ui/Input';
import { db } from '@/db/database';
import type { AccountTransferView, AccountType, AccountView } from '@/db/types';
import {
  ACCOUNT_ICONS,
  ACCOUNT_PRESETS,
  ACCOUNT_TYPES,
  ACCOUNT_TYPE_LABELS,
  CATEGORY_COLORS,
  MAX_IDR_AMOUNT,
  type AccountIconKey,
  type AccountPreset,
} from '@/domain/constants';
import { formatIndonesianDate, getLocalToday } from '@/domain/dates';
import { formatIdr } from '@/domain/money';
import { cn } from '@/lib/cn';
import {
  createAccount,
  createAccountTransfer,
  deleteAccountTransfer,
  deleteAccountWithStrategy,
  getAccountUsage,
  listAccountTransfers,
  listAccounts,
  setAccountArchived,
  updateAccount,
} from '@/services/accountService';

type AccountFilterTab = 'all' | 'bank' | 'e_wallet' | 'cash' | 'other' | 'archived';

export default function AccountsPage() {
  const { bootstrapReady, isMasked, showToast } = useAppContext();
  const [filterTab, setFilterTab] = React.useState<AccountFilterTab>('all');

  // Create / Edit Account Modal
  const [accountModalOpen, setAccountModalOpen] = React.useState(false);
  const [editingAccount, setEditingAccount] = React.useState<AccountView | null>(null);
  const [accName, setAccName] = React.useState('');
  const [accType, setAccType] = React.useState<AccountType>('bank');
  const [accProvider, setAccProvider] = React.useState('');
  const [accInitialBalanceStr, setAccInitialBalanceStr] = React.useState('0');
  const [accIcon, setAccIcon] = React.useState<AccountIconKey>('landmark');
  const [accColor, setAccColor] = React.useState<string>(CATEGORY_COLORS[0]);
  const [accNote, setAccNote] = React.useState('');
  const [accFormError, setAccFormError] = React.useState<string | null>(null);
  const [savingAccount, setSavingAccount] = React.useState(false);

  // Transfer Modal
  const [transferModalOpen, setTransferModalOpen] = React.useState(false);
  const [fromAccountId, setFromAccountId] = React.useState('');
  const [toAccountId, setToAccountId] = React.useState('');
  const [transferAmount, setTransferAmount] = React.useState<number | null>(null);
  const [transferAdminFee, setTransferAdminFee] = React.useState<number | null>(null);
  const [transferDate, setTransferDate] = React.useState(getLocalToday());
  const [transferNote, setTransferNote] = React.useState('');
  const [transferError, setTransferError] = React.useState<string | null>(null);
  const [savingTransfer, setSavingTransfer] = React.useState(false);

  // Delete Account Modal
  const [deleteTarget, setDeleteTarget] = React.useState<AccountView | null>(null);
  const [usageInfo, setUsageInfo] = React.useState<{
    transactionsCount: number;
    recurringCount: number;
    transfersCount: number;
    totalRefs: number;
  } | null>(null);
  const [reassignAccountId, setReassignAccountId] = React.useState('');
  const [deletingAccount, setDeletingAccount] = React.useState(false);

  // Delete Transfer Confirmation
  const [deleteTransferTarget, setDeleteTransferTarget] =
    React.useState<AccountTransferView | null>(null);

  // Account Reconciliation Modal
  const [reconcileTarget, setReconcileTarget] = React.useState<AccountView | null>(null);

  const reactiveTick = useLiveQuery(
    () =>
      Promise.all([
        db.accounts.count(),
        db.accountTransfers.count(),
        db.transactions.count(),
      ]),
    [],
    [0, 0, 0]
  );

  const dataState = useLiveQuery(async () => {
    if (!bootstrapReady) return null;
    const [accRes, trRes] = await Promise.all([
      listAccounts({ includeArchived: true }),
      listAccountTransfers(),
    ]);
    return {
      accounts: accRes.ok ? accRes.data : [],
      transfers: trRes.ok ? trRes.data : [],
    };
  }, [bootstrapReady, reactiveTick]);

  const allAccounts = React.useMemo(() => dataState?.accounts ?? [], [dataState?.accounts]);
  const transfers = React.useMemo(() => dataState?.transfers ?? [], [dataState?.transfers]);

  const activeAccounts = React.useMemo(
    () => allAccounts.filter((a) => !a.isArchived),
    [allAccounts]
  );
  const archivedAccounts = React.useMemo(
    () => allAccounts.filter((a) => a.isArchived),
    [allAccounts]
  );

  const totalActiveBalance = React.useMemo(
    () => activeAccounts.reduce((sum, acc) => sum + acc.currentBalance, 0),
    [activeAccounts]
  );

  const filteredAccounts = React.useMemo(() => {
    if (filterTab === 'archived') return archivedAccounts;
    if (filterTab === 'all') return activeAccounts;
    if (filterTab === 'other') {
      return activeAccounts.filter(
        (a) => a.type === 'credit_card' || a.type === 'investment' || a.type === 'other'
      );
    }
    return activeAccounts.filter((a) => a.type === filterTab);
  }, [activeAccounts, archivedAccounts, filterTab]);

  const openCreateAccount = () => {
    setEditingAccount(null);
    setAccName('');
    setAccType('bank');
    setAccProvider('');
    setAccInitialBalanceStr('0');
    setAccIcon('landmark');
    setAccColor(CATEGORY_COLORS[0]);
    setAccNote('');
    setAccFormError(null);
    setAccountModalOpen(true);
  };

  const openEditAccount = (acc: AccountView) => {
    setEditingAccount(acc);
    setAccName(acc.name);
    setAccType(acc.type);
    setAccProvider(acc.provider);
    setAccInitialBalanceStr(String(acc.initialBalance));
    setAccIcon(
      (ACCOUNT_ICONS.includes(acc.icon as AccountIconKey)
        ? acc.icon
        : 'wallet') as AccountIconKey
    );
    setAccColor(acc.color);
    setAccNote(acc.note);
    setAccFormError(null);
    setAccountModalOpen(true);
  };

  const applyPreset = (preset: AccountPreset) => {
    setAccName(preset.name);
    setAccType(preset.type);
    setAccProvider(preset.provider);
    setAccIcon(preset.icon);
    setAccColor(preset.color);
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setAccFormError(null);

    const trimmedBalance = accInitialBalanceStr.trim();
    const parsedBalance = trimmedBalance === '' ? 0 : Number(trimmedBalance);
    if (
      !Number.isFinite(parsedBalance) ||
      !Number.isSafeInteger(parsedBalance) ||
      parsedBalance < -MAX_IDR_AMOUNT ||
      parsedBalance > MAX_IDR_AMOUNT
    ) {
      setAccFormError(
        'Saldo awal harus berupa bilangan bulat IDR yang valid (tanpa desimal/titik).'
      );
      return;
    }

    setSavingAccount(true);
    const payload = {
      name: accName,
      type: accType,
      provider: accProvider,
      initialBalance: parsedBalance,
      icon: accIcon,
      color: accColor,
      note: accNote,
    };

    const res = editingAccount
      ? await updateAccount(editingAccount.id, payload)
      : await createAccount(payload);

    setSavingAccount(false);
    if (!res.ok) {
      setAccFormError(res.error.message);
      return;
    }

    setAccountModalOpen(false);
    showToast(
      editingAccount ? 'Akun berhasil diperbarui.' : 'Akun baru berhasil ditambahkan.'
    );
  };

  const handleToggleArchive = async (acc: AccountView, nextArchived: boolean) => {
    const res = await setAccountArchived(acc.id, nextArchived);
    if (!res.ok) {
      showToast(res.error.message, 'error');
      return;
    }
    showToast(
      nextArchived
        ? `Akun "${acc.name}" diarsipkan.`
        : `Akun "${acc.name}" diaktifkan kembali.`
    );
  };

  const openDeleteFlow = async (acc: AccountView) => {
    const res = await getAccountUsage(acc.id);
    if (!res.ok) {
      showToast(res.error.message, 'error');
      return;
    }
    setUsageInfo(res.data);
    const candidates = activeAccounts.filter((a) => a.id !== acc.id);
    setReassignAccountId(candidates[0]?.id ?? '');
    setDeleteTarget(acc);
  };

  const handleExecuteDelete = async () => {
    if (!deleteTarget || !usageInfo) return;
    setDeletingAccount(true);

    const res =
      usageInfo.totalRefs === 0
        ? await deleteAccountWithStrategy(deleteTarget.id, { mode: 'direct' })
        : await deleteAccountWithStrategy(deleteTarget.id, {
            mode: 'reassign',
            targetAccountId: reassignAccountId,
          });

    setDeletingAccount(false);
    if (!res.ok) {
      showToast(res.error.message, 'error');
      return;
    }
    setDeleteTarget(null);
    showToast('Akun berhasil dihapus dengan aman.');
  };

  const openTransferModal = (defaultFromId?: string) => {
    if (activeAccounts.length < 2) {
      showToast('Tambahkan minimal 2 akun aktif untuk melakukan transfer.', 'info');
      return;
    }
    const firstId = defaultFromId ?? activeAccounts[0]!.id;
    const secondId =
      activeAccounts.find((a) => a.id !== firstId)?.id ?? activeAccounts[1]!.id;
    setFromAccountId(firstId);
    setToAccountId(secondId);
    setTransferAmount(null);
    setTransferAdminFee(null);
    setTransferDate(getLocalToday());
    setTransferNote('');
    setTransferError(null);
    setTransferModalOpen(true);
  };

  const handleSaveTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setTransferError(null);

    if (!transferAmount || transferAmount <= 0) {
      setTransferError('Nominal transfer harus lebih dari Rp 0.');
      return;
    }
    if (fromAccountId === toAccountId) {
      setTransferError('Akun asal dan akun tujuan tidak boleh sama.');
      return;
    }

    setSavingTransfer(true);
    const res = await createAccountTransfer({
      fromAccountId,
      toAccountId,
      amount: transferAmount,
      adminFee: transferAdminFee ?? 0,
      date: transferDate,
      note: transferNote,
    });
    setSavingTransfer(false);

    if (!res.ok) {
      setTransferError(res.error.message);
      return;
    }

    setTransferModalOpen(false);
    showToast('Transfer antar-akun berhasil dicatat.');
  };

  const handleConfirmDeleteTransfer = async () => {
    if (!deleteTransferTarget) return;
    const res = await deleteAccountTransfer(deleteTransferTarget.id);
    setDeleteTransferTarget(null);
    if (!res.ok) {
      showToast(res.error.message, 'error');
      return;
    }
    showToast('Riwayat transfer berhasil dihapus.');
  };

  const loading = !bootstrapReady || dataState === undefined || dataState === null;

  return (
    <div className="space-y-6">
      {/* Top Summary & Actions */}
      <Card className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--text-secondary)]">
            Total Saldo Semua Akun Aktif ({activeAccounts.length} akun)
          </p>
          <MoneyText
            amount={totalActiveBalance}
            variant="balance"
            masked={isMasked}
            size="hero"
            className="mt-1 block"
          />
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Mencakup saldo awal, pemasukan, pengeluaran, serta transfer antar-akun.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Button variant="secondary" onClick={() => openTransferModal()}>
            <ArrowRightLeft className="w-4 h-4" />
            Transfer Antar-Akun
          </Button>
          <Button onClick={openCreateAccount}>
            <Plus className="w-4 h-4" />
            Tambah Akun
          </Button>
        </div>
      </Card>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-1 gap-1">
          {(
            [
              ['all', `Semua (${activeAccounts.length})`],
              ['bank', 'Bank'],
              ['e_wallet', 'E-Wallet'],
              ['cash', 'Tunai'],
              ['other', 'Lainnya'],
              ['archived', `Arsip (${archivedAccounts.length})`],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              aria-pressed={filterTab === val}
              onClick={() => setFilterTab(val)}
              className={cn(
                'min-h-10 sm:min-h-0 px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors active:scale-[0.985] cursor-pointer',
                filterTab === val
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-foreground)] font-semibold shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]/60'
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Account Cards Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
          <Card className="h-48" />
          <Card className="h-48" />
          <Card className="h-48" />
        </div>
      ) : filteredAccounts.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title={
            filterTab === 'archived'
              ? 'Belum ada akun yang diarsipkan'
              : 'Belum ada akun di kategori ini'
          }
          description={
            filterTab === 'archived'
              ? 'Akun yang Anda arsipkan akan tampil di sini dan histori transaksinya tetap aman.'
              : 'Tambahkan rekening bank (mis. BSI, Bank Jago) atau e-wallet (mis. GoPay, Dana) untuk mulai melacak saldo tiap akun.'
          }
          actionLabel={filterTab === 'archived' ? undefined : '+ Tambah Akun'}
          onAction={filterTab === 'archived' ? undefined : openCreateAccount}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredAccounts.map((acc) => (
            <Card
              key={acc.id}
              className="flex flex-col justify-between gap-4 hover:border-[var(--border-strong)] hover:shadow-[var(--card-shadow-hover)] transition-[border-color,box-shadow] duration-150"
            >
              <Link
                href={`/app/accounts/${acc.id}`}
                className="block space-y-3 group rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-surface)]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border border-white/10"
                      style={{
                        backgroundColor: `${acc.color}20`,
                        color: acc.color,
                      }}
                    >
                      <CategoryIcon name={acc.icon} className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h3 className="text-base font-bold text-[var(--text-primary)] group-hover:text-[var(--accent-primary)] transition-colors truncate">
                          {acc.name}
                        </h3>
                        {acc.isArchived ? <Badge tone="neutral">Arsip</Badge> : null}
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] truncate">
                        {ACCOUNT_TYPE_LABELS[acc.type]}
                        {acc.provider && acc.provider !== acc.name
                          ? ` • ${acc.provider}`
                          : ''}
                      </p>
                    </div>
                  </div>
                  <ChevronRight
                    className="w-4 h-4 text-[var(--text-muted)] group-hover:text-[var(--accent-primary)] group-hover:translate-x-0.5 transition-all shrink-0 mt-1"
                    aria-hidden="true"
                  />
                </div>

                <div>
                  <p className="text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                    Saldo Saat Ini
                  </p>
                  <MoneyText
                    amount={acc.currentBalance}
                    variant="balance"
                    masked={isMasked}
                    size="lg"
                    className="mt-0.5 block font-bold"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-2.5 text-xs">
                  <div>
                    <span className="text-[var(--text-secondary)] block">Pemasukan</span>
                    <MoneyText
                      amount={acc.totalIncome}
                      variant="income"
                      masked={isMasked}
                      size="sm"
                      className="font-semibold"
                    />
                  </div>
                  <div>
                    <span className="text-[var(--text-secondary)] block">Pengeluaran</span>
                    <MoneyText
                      amount={acc.totalExpense}
                      variant="expense"
                      masked={isMasked}
                      size="sm"
                      className="font-semibold"
                    />
                  </div>
                </div>

                {acc.note ? (
                  <p className="text-xs text-[var(--text-secondary)] truncate">{acc.note}</p>
                ) : null}
              </Link>

              <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
                <Link
                  href={`/app/accounts/${acc.id}`}
                  className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--accent-primary)] tabular-nums inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  {acc.transactionCount} transaksi • Riwayat →
                </Link>
                <div className="flex items-center gap-0.5 shrink-0">
                  {!acc.isArchived ? (
                    <Button
                      size="icon"
                      variant="ghost"
                      title="Sesuaikan saldo asli"
                      aria-label={`Sesuaikan saldo akun ${acc.name}`}
                      onClick={() => setReconcileTarget(acc)}
                    >
                      <Scale className="w-4 h-4 text-[var(--accent-primary)]" />
                    </Button>
                  ) : null}
                  {!acc.isArchived && activeAccounts.length >= 2 ? (
                    <Button
                      size="icon"
                      variant="ghost"
                      title="Transfer dari akun ini"
                      aria-label={`Transfer dari akun ${acc.name}`}
                      onClick={() => openTransferModal(acc.id)}
                    >
                      <ArrowRightLeft className="w-4 h-4 text-[var(--accent-primary)]" />
                    </Button>
                  ) : null}
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Ubah akun ${acc.name}`}
                    onClick={() => openEditAccount(acc)}
                  >
                    <Pencil className="w-4 h-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    title={acc.isArchived ? 'Aktifkan akun' : 'Arsipkan akun'}
                    aria-label={
                      acc.isArchived
                        ? `Aktifkan akun ${acc.name}`
                        : `Arsipkan akun ${acc.name}`
                    }
                    onClick={() => void handleToggleArchive(acc, !acc.isArchived)}
                  >
                    {acc.isArchived ? (
                      <ArchiveRestore className="w-4 h-4 text-[var(--accent-primary)]" />
                    ) : (
                      <Archive className="w-4 h-4" />
                    )}
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    title="Hapus akun"
                    aria-label={`Hapus akun ${acc.name}`}
                    onClick={() => void openDeleteFlow(acc)}
                  >
                    <Trash2 className="w-4 h-4 text-[var(--status-danger-text)]" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Transfer History Section */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Riwayat Transfer Antar-Akun</CardTitle>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Pemindahan saldo antar-akun tidak dihitung sebagai pengeluaran atau pemasukan (anti-double counting).
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={() => openTransferModal()}>
            <ArrowRightLeft className="w-3.5 h-3.5" />
            Transfer Baru
          </Button>
        </CardHeader>

        {transfers.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-subtle)] py-8 px-4 text-center text-sm text-[var(--text-secondary)]">
            Belum ada riwayat transfer antar-akun. Gunakan tombol{' '}
            <strong className="text-[var(--text-primary)]">Transfer Antar-Akun</strong> saat
            top up e-wallet atau memindahkan saldo antar bank.
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border-subtle)]">
            {transfers.map((tr) => (
              <li
                key={tr.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                    <span>{tr.fromAccountName}</span>
                    <ArrowRight
                      className="w-3.5 h-3.5 text-[var(--accent-primary)]"
                      aria-hidden="true"
                    />
                    <span>{tr.toAccountName}</span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {formatIndonesianDate(tr.date)}
                    {tr.adminFee > 0 ? (
                      <>
                        {' '}
                        • Biaya admin:{' '}
                        <MoneyText amount={tr.adminFee} masked={isMasked} size="sm" />
                      </>
                    ) : null}
                    {tr.note ? ` • ${tr.note}` : ''}
                  </p>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <MoneyText
                    amount={tr.amount}
                    variant="neutral"
                    masked={isMasked}
                    className="font-bold"
                  />
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Hapus riwayat transfer"
                    onClick={() => setDeleteTransferTarget(tr)}
                  >
                    <Trash2 className="w-4 h-4 text-[var(--status-danger-text)]" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Modal Create / Edit Account */}
      <Dialog open={accountModalOpen} onOpenChange={setAccountModalOpen}>
        <DialogContent
          title={editingAccount ? 'Ubah Akun' : 'Tambah Akun Baru'}
          description="Atur akun bank, e-wallet, tunai, atau dompet lainnya."
        >
          <form onSubmit={(e) => void handleSaveAccount(e)} className="space-y-4">
            {!editingAccount ? (
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[var(--text-secondary)]">
                  Preset Cepat Bank & E-Wallet Indonesia
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {ACCOUNT_PRESETS.map((preset) => (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() => applyPreset(preset)}
                      className={cn(
                        'px-2.5 py-1 rounded-full text-xs border transition-colors cursor-pointer',
                        accName === preset.name
                          ? 'bg-emerald-500/15 border-[var(--accent-primary)] text-[var(--accent-primary)] font-semibold'
                          : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      )}
                    >
                      {preset.name}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {accFormError ? (
              <div
                role="alert"
                className="rounded-lg bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-[var(--status-danger-text)]"
              >
                {accFormError}
              </div>
            ) : null}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="acc-name" className="block text-sm font-medium">
                  Nama Akun <span className="text-[var(--status-danger-text)]">*</span>
                </label>
                <Input
                  id="acc-name"
                  maxLength={50}
                  value={accName}
                  onChange={(e) => setAccName(e.target.value)}
                  placeholder="Contoh: BSI / Bank Jago / GoPay"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="acc-type" className="block text-sm font-medium">
                  Tipe Akun
                </label>
                <NativeSelect
                  id="acc-type"
                  value={accType}
                  onChange={(e) => setAccType(e.target.value as AccountType)}
                >
                  {ACCOUNT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {ACCOUNT_TYPE_LABELS[t]}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="acc-provider" className="block text-sm font-medium">
                  Nama Penyedia (Opsional)
                </label>
                <Input
                  id="acc-provider"
                  maxLength={50}
                  value={accProvider}
                  onChange={(e) => setAccProvider(e.target.value)}
                  placeholder="Contoh: Bank Syariah Indonesia"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="acc-balance" className="block text-sm font-medium">
                  Saldo Awal (IDR)
                </label>
                <Input
                  id="acc-balance"
                  type="number"
                  step={1}
                  value={accInitialBalanceStr}
                  onChange={(e) => setAccInitialBalanceStr(e.target.value)}
                  placeholder="0"
                />
              </div>
            </div>

            <IconColorPicker
              icons={ACCOUNT_ICONS}
              selectedIcon={accIcon}
              onSelectIcon={(ic) => setAccIcon(ic as AccountIconKey)}
              selectedColor={accColor}
              onSelectColor={setAccColor}
              previewLabel={accName.trim() || 'Nama Akun'}
            />

            <div className="space-y-1.5">
              <label htmlFor="acc-note" className="block text-sm font-medium">
                Catatan (Opsional)
              </label>
              <Input
                id="acc-note"
                maxLength={250}
                value={accNote}
                onChange={(e) => setAccNote(e.target.value)}
                placeholder="Contoh: Rekening gaji utama atau kantong belanja"
              />
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <Button variant="outline" onClick={() => setAccountModalOpen(false)}>
                Batal
              </Button>
              <Button type="submit" disabled={savingAccount}>
                {savingAccount ? 'Menyimpan...' : 'Simpan Akun'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Transfer Antar-Akun */}
      <Dialog open={transferModalOpen} onOpenChange={setTransferModalOpen}>
        <DialogContent
          title="Transfer Antar-Akun"
          description="Pindahkan saldo antar bank, e-wallet, atau tunai tanpa memengaruhi laporan pengeluaran."
        >
          <form onSubmit={(e) => void handleSaveTransfer(e)} className="space-y-4">
            {transferError ? (
              <div
                role="alert"
                className="rounded-lg bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-[var(--status-danger-text)]"
              >
                {transferError}
              </div>
            ) : null}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="tr-from" className="block text-sm font-medium">
                  Dari Akun
                </label>
                <NativeSelect
                  id="tr-from"
                  value={fromAccountId}
                  onChange={(e) => setFromAccountId(e.target.value)}
                >
                  {activeAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}: {isMasked ? 'Rp •••••••' : formatIdr(a.currentBalance)}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="tr-to" className="block text-sm font-medium">
                  Ke Akun
                </label>
                <NativeSelect
                  id="tr-to"
                  value={toAccountId}
                  onChange={(e) => setToAccountId(e.target.value)}
                >
                  {activeAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}: {isMasked ? 'Rp •••••••' : formatIdr(a.currentBalance)}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            </div>

            {(() => {
              const fromAcc = activeAccounts.find((a) => a.id === fromAccountId);
              const toAcc = activeAccounts.find((a) => a.id === toAccountId);
              if (!fromAcc || !toAcc) return null;
              const fee = transferAdminFee ?? 0;
              const amt = transferAmount ?? 0;
              const afterFrom = fromAcc.currentBalance - amt - fee;
              const afterTo = toAcc.currentBalance + amt;
              return (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3 text-xs">
                  <div>
                    <span className="text-[var(--text-secondary)] block">
                      Saldo {fromAcc.name}
                    </span>
                    <MoneyText
                      amount={fromAcc.currentBalance}
                      variant="balance"
                      masked={isMasked}
                      size="sm"
                      className="font-semibold"
                    />
                    {amt > 0 ? (
                      <span className="block mt-0.5 text-[var(--text-secondary)]">
                        Sisa:{' '}
                        <MoneyText
                          amount={afterFrom}
                          variant={afterFrom < 0 ? 'expense' : 'neutral'}
                          masked={isMasked}
                          size="sm"
                          className="font-semibold"
                        />
                      </span>
                    ) : null}
                  </div>
                  <div>
                    <span className="text-[var(--text-secondary)] block">
                      Saldo {toAcc.name}
                    </span>
                    <MoneyText
                      amount={toAcc.currentBalance}
                      variant="balance"
                      masked={isMasked}
                      size="sm"
                      className="font-semibold"
                    />
                    {amt > 0 ? (
                      <span className="block mt-0.5 text-[var(--text-secondary)]">
                        Menjadi:{' '}
                        <MoneyText
                          amount={afterTo}
                          variant="income"
                          masked={isMasked}
                          size="sm"
                          className="font-semibold"
                        />
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })()}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <CurrencyInput
                id="tr-amount"
                label="Nominal Transfer (IDR)"
                value={transferAmount}
                onChange={setTransferAmount}
                required
              />
              <CurrencyInput
                id="tr-fee"
                label="Biaya Admin (Opsional)"
                value={transferAdminFee}
                onChange={setTransferAdminFee}
                placeholder="0"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="tr-date" className="block text-sm font-medium">
                  Tanggal
                </label>
                <Input
                  id="tr-date"
                  type="date"
                  value={transferDate}
                  onChange={(e) => setTransferDate(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="tr-note" className="block text-sm font-medium">
                  Catatan (Opsional)
                </label>
                <Input
                  id="tr-note"
                  maxLength={500}
                  value={transferNote}
                  onChange={(e) => setTransferNote(e.target.value)}
                  placeholder="Contoh: Top up GoPay"
                />
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <Button variant="outline" onClick={() => setTransferModalOpen(false)}>
                Batal
              </Button>
              <Button type="submit" disabled={savingTransfer}>
                {savingTransfer ? 'Memproses...' : 'Simpan Transfer'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Safe Delete / Reassign Account Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <DialogContent
          title={`Hapus Akun "${deleteTarget?.name ?? ''}"?`}
          description={
            usageInfo && usageInfo.totalRefs > 0
              ? `Akun ini masih direferensikan oleh ${usageInfo.transactionsCount} transaksi, ${usageInfo.recurringCount} jadwal berulang, dan ${usageInfo.transfersCount} riwayat transfer.`
              : 'Akun ini belum digunakan di catatan mana pun dan aman dihapus langsung.'
          }
        >
          {deleteTarget && usageInfo ? (
            <div className="space-y-4">
              {usageInfo.totalRefs > 0 ? (
                <>
                  <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-3.5 text-xs text-[var(--text-secondary)]">
                    Pilih akun tujuan untuk memindahkan histori transaksi/jadwal, atau pilih{' '}
                    <strong>Arsipkan</strong> agar histori lama tetap tercatat atas akun ini.
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="reassign-acc" className="block text-sm font-medium">
                      Pindahkan Referensi ke Akun:
                    </label>
                    <NativeSelect
                      id="reassign-acc"
                      value={reassignAccountId}
                      onChange={(e) => setReassignAccountId(e.target.value)}
                    >
                      {activeAccounts
                        .filter((a) => a.id !== deleteTarget.id)
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} ({ACCOUNT_TYPE_LABELS[a.type]})
                          </option>
                        ))}
                    </NativeSelect>
                  </div>
                </>
              ) : null}

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setDeleteTarget(null)}>
                  Batal
                </Button>
                {usageInfo.totalRefs > 0 && !deleteTarget.isArchived ? (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      const target = deleteTarget;
                      setDeleteTarget(null);
                      void handleToggleArchive(target, true);
                    }}
                  >
                    Arsipkan Saja
                  </Button>
                ) : null}
                <Button
                  variant="destructive"
                  disabled={
                    deletingAccount ||
                    activeAccounts.filter((a) => a.id !== deleteTarget.id).length === 0 ||
                    (usageInfo.totalRefs > 0 && !reassignAccountId)
                  }
                  onClick={() => void handleExecuteDelete()}
                >
                  {deletingAccount
                    ? 'Memproses...'
                    : usageInfo.totalRefs > 0
                      ? 'Pindahkan & Hapus'
                      : 'Hapus Permanen'}
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTransferTarget)}
        onOpenChange={(open) => !open && setDeleteTransferTarget(null)}
        title="Hapus Riwayat Transfer?"
        description={
          deleteTransferTarget
            ? `Transfer dari ${deleteTransferTarget.fromAccountName} ke ${deleteTransferTarget.toAccountName} akan dihapus dan saldo kedua akun akan disesuaikan kembali.`
            : ''
        }
        onConfirm={handleConfirmDeleteTransfer}
      />

      <ReconcileAccountDialog
        account={reconcileTarget}
        open={Boolean(reconcileTarget)}
        onOpenChange={(open) => {
          if (!open) setReconcileTarget(null);
        }}
      />
    </div>
  );
}
