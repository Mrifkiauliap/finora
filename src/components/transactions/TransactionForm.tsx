'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { subDays, format } from 'date-fns';
import { db } from '@/db/database';
import type { PaymentMethod, TransactionRecord, TransactionType } from '@/db/types';
import {
  ACCOUNT_TYPE_ALLOWED_PAYMENT_METHODS,
  ACCOUNT_TYPE_DEFAULT_PAYMENT_METHOD,
  ACCOUNT_TYPE_LABELS,
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
} from '@/domain/constants';
import { getLocalToday } from '@/domain/dates';
import { calculateAccountBalances } from '@/domain/financeCalculators';
import { formatIdr } from '@/domain/money';
import type { ParsedReceiptResult } from '@/domain/receiptParser';
import {
  createExpenseWithOptionalAdminFee,
  updateTransaction,
} from '@/services/transactionService';
import { useAppContext } from '@/components/providers/AppProviders';
import { CategoryIcon } from '@/components/shared/CategoryIcon';
import { CurrencyInput } from '@/components/shared/CurrencyInput';
import { MoneyText } from '@/components/shared/MoneyText';
import { ReceiptScannerPanel } from '@/components/transactions/ReceiptScannerPanel';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input, NativeSelect, Textarea } from '@/components/ui/Input';
import { cn } from '@/lib/cn';

export function TransactionForm({
  mode,
  initialTransaction,
  defaultAccountId,
  autoOpenScanner = false,
  onSaved,
}: {
  mode: 'create' | 'edit';
  initialTransaction?: TransactionRecord;
  defaultAccountId?: string;
  autoOpenScanner?: boolean;
  onSaved?: () => void;
}) {
  const router = useRouter();
  const { showToast, isMasked } = useAppContext();

  const [type, setType] = React.useState<TransactionType>(
    initialTransaction?.type ?? 'expense'
  );
  const [amount, setAmount] = React.useState<number | null>(
    initialTransaction?.amount ?? null
  );
  const [categoryId, setCategoryId] = React.useState<string>(
    initialTransaction?.categoryId ?? ''
  );
  const [accountId, setAccountId] = React.useState<string>(
    initialTransaction?.accountId ?? ''
  );
  const [date, setDate] = React.useState<string>(
    initialTransaction?.date ?? getLocalToday()
  );
  const [paymentMethod, setPaymentMethod] = React.useState<PaymentMethod>(
    initialTransaction?.paymentMethod ?? 'cash'
  );
  const [paymentManuallySet, setPaymentManuallySet] = React.useState(mode === 'edit');
  const appliedDefaultAccountRef = React.useRef(false);
  const [adminFee, setAdminFee] = React.useState<number | null>(null);
  const [note, setNote] = React.useState<string>(initialTransaction?.note ?? '');
  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[]>>({});

  const allCategories = useLiveQuery(() => db.categories.toArray(), [], []);
  const allAccounts = useLiveQuery(() => db.accounts.toArray(), [], []);
  const allTransactions = useLiveQuery(() => db.transactions.toArray(), [], []);
  const allTransfers = useLiveQuery(() => db.accountTransfers.toArray(), [], []);

  const accountBalances = React.useMemo(
    () => calculateAccountBalances(allAccounts, allTransactions, allTransfers),
    [allAccounts, allTransactions, allTransfers]
  );

  const availableCategories = React.useMemo(() => {
    return allCategories
      .filter((c) => {
        if (c.type !== type) return false;
        if (!c.isArchived) return true;
        return mode === 'edit' && initialTransaction?.categoryId === c.id;
      })
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'id-ID'));
  }, [allCategories, type, mode, initialTransaction?.categoryId]);

  const availableAccounts = React.useMemo(() => {
    return allAccounts
      .filter((a) => {
        if (!a.isArchived) return true;
        return mode === 'edit' && initialTransaction?.accountId === a.id;
      })
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'id-ID'));
  }, [allAccounts, mode, initialTransaction?.accountId]);

  React.useEffect(() => {
    if (availableCategories.length === 0) return;
    const stillValid = availableCategories.some((c) => c.id === categoryId);
    if (!stillValid) {
      setCategoryId(availableCategories[0]?.id ?? '');
    }
  }, [availableCategories, categoryId]);

  React.useEffect(() => {
    if (availableAccounts.length === 0) return;

    if (mode === 'create' && defaultAccountId && !appliedDefaultAccountRef.current) {
      const preferred = availableAccounts.find((a) => a.id === defaultAccountId);
      if (preferred) {
        appliedDefaultAccountRef.current = true;
        setAccountId(preferred.id);
        if (!paymentManuallySet) {
          setPaymentMethod(ACCOUNT_TYPE_DEFAULT_PAYMENT_METHOD[preferred.type]);
        }
        return;
      }
    }

    const stillValid = availableAccounts.some((a) => a.id === accountId);
    if (!stillValid) {
      const firstAcc = availableAccounts[0];
      if (firstAcc) {
        setAccountId(firstAcc.id);
        if (!paymentManuallySet) {
          setPaymentMethod(ACCOUNT_TYPE_DEFAULT_PAYMENT_METHOD[firstAcc.type]);
        }
      }
    }
  }, [availableAccounts, accountId, paymentManuallySet, mode, defaultAccountId]);

  const selectedAccount = React.useMemo(
    () => availableAccounts.find((a) => a.id === accountId),
    [availableAccounts, accountId]
  );

  const selectedAccountBalance = React.useMemo(() => {
    if (!selectedAccount) return 0;
    return (
      accountBalances.get(selectedAccount.id)?.currentBalance ??
      selectedAccount.initialBalance
    );
  }, [selectedAccount, accountBalances]);

  const showAdminFeeOption =
    mode === 'create' &&
    type === 'expense' &&
    (paymentMethod === 'bank_transfer' || paymentMethod === 'e_wallet');

  const effectiveAdminFee = showAdminFeeOption && adminFee && adminFee > 0 ? adminFee : 0;

  const projectedAccountBalance = React.useMemo(() => {
    if (!selectedAccount || !amount || amount <= 0) return null;
    const nextDelta = type === 'income' ? amount : -(amount + effectiveAdminFee);
    if (mode === 'edit' && initialTransaction && initialTransaction.accountId === selectedAccount.id) {
      const oldDelta =
        initialTransaction.type === 'income'
          ? initialTransaction.amount
          : -initialTransaction.amount;
      return selectedAccountBalance - oldDelta + nextDelta;
    }
    return selectedAccountBalance + nextDelta;
  }, [
    selectedAccount,
    selectedAccountBalance,
    amount,
    effectiveAdminFee,
    type,
    mode,
    initialTransaction,
  ]);

  const allowedPaymentMethods = React.useMemo(
    () =>
      selectedAccount
        ? ACCOUNT_TYPE_ALLOWED_PAYMENT_METHODS[selectedAccount.type]
        : PAYMENT_METHODS,
    [selectedAccount]
  );

  const handleAccountSelect = (nextAccountId: string) => {
    setAccountId(nextAccountId);
    setFieldErrors((prev) => ({ ...prev, accountId: [] }));
    const chosen = availableAccounts.find((a) => a.id === nextAccountId);
    if (chosen) {
      const allowed = ACCOUNT_TYPE_ALLOWED_PAYMENT_METHODS[chosen.type];
      if (!paymentManuallySet || !allowed.includes(paymentMethod)) {
        setPaymentMethod(ACCOUNT_TYPE_DEFAULT_PAYMENT_METHOD[chosen.type]);
      }
    }
  };

  const handleTypeChange = (nextType: TransactionType) => {
    if (nextType === type) return;
    setType(nextType);
    setCategoryId('');
    setFieldErrors((prev) => ({ ...prev, categoryId: [] }));
  };

  const handleApplyScannedReceipt = (
    parsed: ParsedReceiptResult,
    meta: { confidence: number; engineLabel: string }
  ) => {
    setFormError(null);
    setFieldErrors({});

    const filled: string[] = [];
    setType(parsed.type);

    if (parsed.amount !== null && parsed.amount > 0) {
      setAmount(parsed.amount);
      filled.push(`nominal ${formatIdr(parsed.amount)}`);
    }

    if (parsed.date) {
      setDate(parsed.date);
      filled.push('tanggal');
    }

    let nextMethod: PaymentMethod | null = parsed.suggestedPaymentMethod;
    if (parsed.suggestedAccountId) {
      const targetAcc = availableAccounts.find((a) => a.id === parsed.suggestedAccountId);
      if (targetAcc) {
        setAccountId(targetAcc.id);
        const allowed = ACCOUNT_TYPE_ALLOWED_PAYMENT_METHODS[targetAcc.type];
        if (!nextMethod || !allowed.includes(nextMethod)) {
          nextMethod = ACCOUNT_TYPE_DEFAULT_PAYMENT_METHOD[targetAcc.type];
        }
        setPaymentMethod(nextMethod);
        setPaymentManuallySet(true);
        filled.push(`akun ${targetAcc.name}`);
      }
    } else if (nextMethod) {
      const currentAcc = availableAccounts.find((a) => a.id === accountId);
      const allowed = currentAcc
        ? ACCOUNT_TYPE_ALLOWED_PAYMENT_METHODS[currentAcc.type]
        : PAYMENT_METHODS;
      if (allowed.includes(nextMethod)) {
        setPaymentMethod(nextMethod);
        setPaymentManuallySet(true);
      }
    }

    if (parsed.type === 'expense' && parsed.adminFee && parsed.adminFee > 0) {
      setAdminFee(parsed.adminFee);
      filled.push(`admin ${formatIdr(parsed.adminFee)}`);
    } else if (parsed.adminFee === null) {
      setAdminFee(null);
    }

    if (parsed.suggestedCategoryId) {
      const cat = allCategories.find(
        (c) =>
          c.id === parsed.suggestedCategoryId &&
          c.type === parsed.type &&
          !c.isArchived
      );
      if (cat) {
        setCategoryId(cat.id);
        filled.push(`kategori ${cat.name}`);
      }
    } else if (parsed.type !== type) {
      setCategoryId('');
    }

    if (parsed.suggestedNote) {
      setNote(parsed.suggestedNote);
    }

    if (filled.length > 0) {
      showToast(
        `Struk terbaca (${Math.round(meta.confidence * 100)}%): ${filled.join(', ')}. Silakan periksa sebelum simpan.`
      );
    } else {
      showToast(
        'Teks struk terbaca, namun nominal belum teridentifikasi. Silakan isi manual dari teks OCR.'
      );
    }
  };

  const submitInternal = async (addAnother: boolean) => {
    setFormError(null);
    setFieldErrors({});

    if (amount === null || amount <= 0) {
      setFieldErrors({ amount: ['Nominal transaksi wajib lebih dari Rp 0.'] });
      return;
    }
    if (!categoryId) {
      setFieldErrors({ categoryId: ['Pilih kategori transaksi.'] });
      return;
    }
    if (!accountId) {
      setFieldErrors({ accountId: ['Pilih akun atau dompet transaksi.'] });
      return;
    }

    setSubmitting(true);
    const payload = {
      type,
      amount,
      categoryId,
      accountId,
      date,
      note: note.trim(),
      paymentMethod,
    };

    const res =
      mode === 'create'
        ? await createExpenseWithOptionalAdminFee({
            ...payload,
            adminFee: effectiveAdminFee,
          })
        : await updateTransaction(initialTransaction!.id, payload);

    setSubmitting(false);

    if (!res.ok) {
      setFormError(res.error.message);
      if (res.error.fieldErrors) setFieldErrors(res.error.fieldErrors);
      return;
    }

    showToast(
      mode === 'create'
        ? effectiveAdminFee > 0
          ? `Transaksi + biaya admin ${formatIdr(effectiveAdminFee)} berhasil disimpan.`
          : 'Transaksi berhasil disimpan.'
        : 'Transaksi berhasil diperbarui.'
    );

    if (addAnother && mode === 'create') {
      setAmount(null);
      setAdminFee(null);
      setNote('');
      return;
    }

    if (onSaved) {
      onSaved();
    } else {
      router.push('/app/transactions');
    }
  };

  const today = getLocalToday();
  const yesterday = format(subDays(new Date(), 1), 'yyyy-MM-dd');

  return (
    <Card className="max-w-xl mx-auto">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitInternal(false);
        }}
        className="space-y-5"
      >
        {formError ? (
          <div
            role="alert"
            className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-sm text-[var(--status-danger-text)]"
          >
            {formError}
          </div>
        ) : null}

        {mode === 'create' ? (
          <ReceiptScannerPanel
            accounts={availableAccounts}
            categories={allCategories}
            currentAmount={amount}
            defaultExpanded={autoOpenScanner}
            onParsed={handleApplyScannedReceipt}
            onSelectAmount={(val) => {
              setAmount(val);
              setFieldErrors((prev) => ({ ...prev, amount: [] }));
            }}
            onSelectNote={(val) => {
              setNote(val);
              setFieldErrors((prev) => ({ ...prev, note: [] }));
            }}
          />
        ) : null}

        {/* Segmented Type Control */}
        <div>
          <span className="block text-sm font-medium text-[var(--text-primary)] mb-2">
            Tipe Transaksi
          </span>
          <div
            role="group"
            aria-label="Pilih tipe transaksi"
            className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)]"
          >
            <button
              type="button"
              aria-pressed={type === 'expense'}
              onClick={() => handleTypeChange('expense')}
              className={cn(
                'min-h-[44px] sm:min-h-0 h-10 rounded-lg text-sm font-semibold transition-[background-color,color,transform] duration-150 active:scale-[0.985] cursor-pointer',
                type === 'expense'
                  ? 'bg-[var(--danger-solid)] text-white shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]/60'
              )}
            >
              Pengeluaran
            </button>
            <button
              type="button"
              aria-pressed={type === 'income'}
              onClick={() => handleTypeChange('income')}
              className={cn(
                'min-h-[44px] sm:min-h-0 h-10 rounded-lg text-sm font-semibold transition-[background-color,color,transform] duration-150 active:scale-[0.985] cursor-pointer',
                type === 'income'
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-foreground)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]/60'
              )}
            >
              Pemasukan
            </button>
          </div>
        </div>

        <CurrencyInput
          id="tx-amount"
          label="Nominal (IDR)"
          value={amount}
          onChange={setAmount}
          error={fieldErrors.amount?.[0]}
          placeholder="Contoh: 35.000"
          required
        />

        {/* Account Picker */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="tx-account"
              className="block text-sm font-medium text-[var(--text-primary)]"
            >
              Akun / Dompet <span className="text-[var(--status-danger-text)]">*</span>
            </label>
            <Link
              href="/app/accounts"
              className="text-xs font-medium text-[var(--accent-primary)] hover:underline"
            >
              Kelola Akun
            </Link>
          </div>
          <NativeSelect
            id="tx-account"
            value={accountId}
            onChange={(e) => handleAccountSelect(e.target.value)}
            hasError={Boolean(fieldErrors.accountId?.[0])}
          >
            {availableAccounts.map((acc) => {
              const bal =
                accountBalances.get(acc.id)?.currentBalance ?? acc.initialBalance;
              return (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ({ACCOUNT_TYPE_LABELS[acc.type]}):{' '}
                  {isMasked ? 'Rp •••••••' : formatIdr(bal)}
                  {acc.isArchived ? ' (Arsip)' : ''}
                </option>
              );
            })}
          </NativeSelect>
          {selectedAccount ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] px-3 py-2 text-xs">
              <span className="text-[var(--text-secondary)]">
                Saldo {selectedAccount.name}:{' '}
                <MoneyText
                  amount={selectedAccountBalance}
                  variant="balance"
                  masked={isMasked}
                  size="sm"
                  className="font-semibold"
                />
              </span>
              {projectedAccountBalance !== null ? (
                <span className="text-[var(--text-secondary)]">
                  Estimasi akhir:{' '}
                  <MoneyText
                    amount={projectedAccountBalance}
                    variant={projectedAccountBalance < 0 ? 'expense' : 'balance'}
                    masked={isMasked}
                    size="sm"
                    className="font-semibold"
                  />
                </span>
              ) : null}
            </div>
          ) : null}
          {fieldErrors.accountId?.[0] ? (
            <p className="text-xs text-[var(--status-danger-text)]">
              {fieldErrors.accountId[0]}
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {availableAccounts.slice(0, 6).map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  aria-pressed={accountId === acc.id}
                  onClick={() => handleAccountSelect(acc.id)}
                  className={cn(
                    'inline-flex items-center gap-1.5 min-h-9 sm:min-h-7 px-3 sm:px-2.5 py-1 rounded-full text-xs border transition-colors active:scale-95 cursor-pointer',
                    accountId === acc.id
                      ? 'bg-[var(--brand-subtle)] border-[var(--accent-primary)] text-[var(--accent-primary)] font-semibold'
                      : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                  )}
                >
                  <CategoryIcon name={acc.icon} className="w-3 h-3" />
                  {acc.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Category Picker */}
        <div className="space-y-1.5">
          <label
            htmlFor="tx-category"
            className="block text-sm font-medium text-[var(--text-primary)]"
          >
            Kategori <span className="text-[var(--status-danger-text)]">*</span>
          </label>
          <NativeSelect
            id="tx-category"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            hasError={Boolean(fieldErrors.categoryId?.[0])}
          >
            {availableCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.isArchived ? ' (Arsip)' : ''}
              </option>
            ))}
          </NativeSelect>
          {fieldErrors.categoryId?.[0] ? (
            <p className="text-xs text-[var(--status-danger-text)]">
              {fieldErrors.categoryId[0]}
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {availableCategories.slice(0, 6).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={categoryId === c.id}
                  onClick={() => setCategoryId(c.id)}
                  className={cn(
                    'inline-flex items-center gap-1.5 min-h-9 sm:min-h-7 px-3 sm:px-2.5 py-1 rounded-full text-xs border transition-colors active:scale-95 cursor-pointer',
                    categoryId === c.id
                      ? 'bg-[var(--brand-subtle)] border-[var(--accent-primary)] text-[var(--accent-primary)] font-semibold'
                      : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                  )}
                >
                  <CategoryIcon name={c.icon} className="w-3 h-3" />
                  {c.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Date + Quick Chips */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="tx-date"
              className="block text-sm font-medium text-[var(--text-primary)]"
            >
              Tanggal <span className="text-[var(--status-danger-text)]">*</span>
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-pressed={date === today}
                onClick={() => setDate(today)}
                className={cn(
                  'min-h-8 sm:min-h-6 px-2.5 py-0.5 rounded-full text-xs border transition-colors active:scale-95 cursor-pointer',
                  date === today
                    ? 'bg-[var(--brand-subtle)] border-[var(--accent-primary)] text-[var(--accent-primary)] font-semibold'
                    : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                )}
              >
                Hari Ini
              </button>
              <button
                type="button"
                aria-pressed={date === yesterday}
                onClick={() => setDate(yesterday)}
                className={cn(
                  'min-h-8 sm:min-h-6 px-2.5 py-0.5 rounded-full text-xs border transition-colors active:scale-95 cursor-pointer',
                  date === yesterday
                    ? 'bg-[var(--brand-subtle)] border-[var(--accent-primary)] text-[var(--accent-primary)] font-semibold'
                    : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                )}
              >
                Kemarin
              </button>
            </div>
          </div>
          <Input
            id="tx-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            hasError={Boolean(fieldErrors.date?.[0])}
          />
          {fieldErrors.date?.[0] ? (
            <p className="text-xs text-[var(--status-danger-text)]">
              {fieldErrors.date[0]}
            </p>
          ) : null}
        </div>

        {/* Payment Method (only shown when selected account supports multiple methods, e.g. Bank) */}
        {allowedPaymentMethods.length > 1 ? (
          <div className="space-y-1.5">
            <label
              htmlFor="tx-payment"
              className="block text-sm font-medium text-[var(--text-primary)]"
            >
              Metode Pembayaran
            </label>
            <NativeSelect
              id="tx-payment"
              value={paymentMethod}
              onChange={(e) => {
                setPaymentManuallySet(true);
                setPaymentMethod(e.target.value as PaymentMethod);
              }}
            >
              {allowedPaymentMethods.map((pm) => (
                <option key={pm} value={pm}>
                  {PAYMENT_METHOD_LABELS[pm]}
                </option>
              ))}
            </NativeSelect>
          </div>
        ) : null}

        {/* Optional Transfer Admin Fee (for bank_transfer / e_wallet expense) */}
        {showAdminFeeOption ? (
          <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                Biaya Admin Transfer (Opsional)
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { label: 'Gratis', val: null },
                  { label: 'BI-FAST Rp 2.500', val: 2500 },
                  { label: 'Online Rp 6.500', val: 6500 },
                ].map((preset) => {
                  const isChosen =
                    preset.val === null ? !adminFee : adminFee === preset.val;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      aria-pressed={isChosen}
                      onClick={() => setAdminFee(preset.val)}
                      className={cn(
                        'min-h-8 sm:min-h-7 px-2.5 py-1 rounded-full text-[11px] border transition-colors active:scale-95 cursor-pointer',
                        isChosen
                          ? 'bg-[var(--brand-subtle)] border-[var(--accent-primary)] text-[var(--accent-primary)] font-semibold'
                          : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                      )}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <CurrencyInput
              id="tx-admin-fee"
              label="Nominal Biaya Admin (IDR)"
              value={adminFee}
              onChange={setAdminFee}
              placeholder="0 (otomatis dicatat ke Tagihan & Utilitas)"
            />

            {effectiveAdminFee > 0 && amount && amount > 0 ? (
              <p className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                Total terpotong dari {selectedAccount?.name ?? 'akun'}:{' '}
                <strong className="text-[var(--text-primary)]">
                  {formatIdr(amount + effectiveAdminFee)}
                </strong>{' '}
                (termasuk admin {formatIdr(effectiveAdminFee)} sebagai transaksi terpisah).
              </p>
            ) : null}
          </div>
        ) : null}

        {/* Note */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="tx-note"
              className="block text-sm font-medium text-[var(--text-primary)]"
            >
              Catatan (Opsional)
            </label>
            <span className="text-xs tabular-nums text-[var(--text-secondary)]">
              {note.length}/500
            </span>
          </div>
          <Textarea
            id="tx-note"
            rows={3}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Contoh: Makan siang bersama tim, transfer gaji, dll."
            hasError={Boolean(fieldErrors.note?.[0])}
          />
          {fieldErrors.note?.[0] ? (
            <p className="text-xs text-[var(--status-danger-text)]">
              {fieldErrors.note[0]}
            </p>
          ) : null}
        </div>

        <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <Button variant="outline" onClick={() => router.back()} disabled={submitting}>
            Batal
          </Button>
          <div className="flex flex-col sm:flex-row gap-2.5">
            {mode === 'create' ? (
              <Button
                variant="secondary"
                disabled={submitting}
                onClick={() => void submitInternal(true)}
              >
                Simpan & Tambah Lagi
              </Button>
            ) : null}
            <Button type="submit" disabled={submitting}>
              {submitting
                ? 'Menyimpan...'
                : mode === 'create'
                  ? 'Simpan Transaksi'
                  : 'Simpan Perubahan'}
            </Button>
          </div>
        </div>
      </form>
    </Card>
  );
}
