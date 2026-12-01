'use client';

import * as React from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  BellRing,
  Calendar,
  CheckCircle2,
  Pencil,
  Plus,
  Repeat,
  Trash2,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { CategoryBadge } from '@/components/shared/CategoryBadge';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { CurrencyInput } from '@/components/shared/CurrencyInput';
import { EmptyState } from '@/components/shared/EmptyState';
import { MoneyText } from '@/components/shared/MoneyText';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Dialog, DialogContent } from '@/components/ui/Dialog';
import { Input, NativeSelect } from '@/components/ui/Input';
import { Switch } from '@/components/ui/Switch';
import { db } from '@/db/database';
import type {
  PaymentMethod,
  RecurringFrequency,
  RecurringRuleView,
  TransactionType,
} from '@/db/types';
import { detectBillAnomalies } from '@/domain/billAnomaly';
import {
  ACCOUNT_TYPE_ALLOWED_PAYMENT_METHODS,
  ACCOUNT_TYPE_DEFAULT_PAYMENT_METHOD,
  ACCOUNT_TYPE_LABELS,
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  RECURRING_FREQUENCY_LABELS,
} from '@/domain/constants';
import {
  extractDayOfMonth,
  formatIndonesianDate,
  getLocalToday,
  isValidCalendarDate,
  previewNextOccurrences,
} from '@/domain/dates';
import { cn } from '@/lib/cn';
import {
  createRecurringRule,
  deleteRecurringRule,
  listRecurringRules,
  materializeDueTransactions,
  payRecurringRuleNow,
  toggleRecurringRule,
  updateRecurringRule,
} from '@/services/recurringService';

export default function RecurringPage() {
  const { bootstrapReady, isMasked, showToast, cappedRuleIds } = useAppContext();
  const [filterStatus, setFilterStatus] = React.useState<'all' | 'active' | 'paused'>('all');

  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingRule, setEditingRule] = React.useState<RecurringRuleView | null>(null);
  const [rType, setRType] = React.useState<TransactionType>('expense');
  const [rAmount, setRAmount] = React.useState<number | null>(null);
  const [rCategoryId, setRCategoryId] = React.useState('');
  const [rAccountId, setRAccountId] = React.useState('');
  const [rPayment, setRPayment] = React.useState<PaymentMethod>('bank_transfer');
  const [rFreq, setRFreq] = React.useState<RecurringFrequency>('monthly');
  const [rInterval, setRInterval] = React.useState<number>(1);
  const [rStartDate, setRStartDate] = React.useState(getLocalToday());
  const [rEndDate, setREndDate] = React.useState('');
  const [rNote, setRNote] = React.useState('');
  const [formErr, setFormErr] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  const [deleteTarget, setDeleteTarget] = React.useState<RecurringRuleView | null>(null);

  React.useEffect(() => {
    if (!bootstrapReady) return;
    void materializeDueTransactions();
  }, [bootstrapReady]);

  const categories = useLiveQuery(() => db.categories.toArray(), [], []);
  const accounts = useLiveQuery(() => db.accounts.toArray(), [], []);
  const transactions = useLiveQuery(() => db.transactions.toArray(), [], []);
  const rawRecurringRules = useLiveQuery(() => db.recurringTransactions.toArray(), [], []);

  const rulesState = useLiveQuery(async () => {
    if (!bootstrapReady) return null;
    const res = await listRecurringRules();
    return res.ok ? res.data : [];
  }, [bootstrapReady]);

  const activeCategoriesForType = React.useMemo(() => {
    return categories
      .filter((c) => c.type === rType && !c.isArchived)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [categories, rType]);

  const availableAccounts = React.useMemo(() => {
    return accounts
      .filter((a) => !a.isArchived || (editingRule && editingRule.accountId === a.id))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'id-ID'));
  }, [accounts, editingRule]);

  const selectedRecAccount = React.useMemo(
    () => availableAccounts.find((a) => a.id === rAccountId),
    [availableAccounts, rAccountId]
  );

  const allowedRecPaymentMethods = React.useMemo(
    () =>
      selectedRecAccount
        ? ACCOUNT_TYPE_ALLOWED_PAYMENT_METHODS[selectedRecAccount.type]
        : PAYMENT_METHODS,
    [selectedRecAccount]
  );

  React.useEffect(() => {
    if (activeCategoriesForType.length === 0) return;
    if (!activeCategoriesForType.some((c) => c.id === rCategoryId)) {
      setRCategoryId(activeCategoriesForType[0]?.id ?? '');
    }
  }, [activeCategoriesForType, rCategoryId]);

  React.useEffect(() => {
    if (availableAccounts.length === 0) return;
    if (!availableAccounts.some((a) => a.id === rAccountId)) {
      const first = availableAccounts[0];
      if (first) {
        setRAccountId(first.id);
      }
    }
  }, [availableAccounts, rAccountId]);

  const previewDates = React.useMemo(() => {
    if (!isValidCalendarDate(rStartDate)) return [];
    const safeEnd = rEndDate && isValidCalendarDate(rEndDate) ? rEndDate : null;
    if (safeEnd && safeEnd < rStartDate) return [];
    return previewNextOccurrences(
      {
        frequency: rFreq,
        interval: Math.max(1, rInterval || 1),
        anchorDay: rFreq === 'monthly' ? extractDayOfMonth(rStartDate) : null,
        startDate: rStartDate,
        endDate: safeEnd,
      },
      3
    );
  }, [rFreq, rInterval, rStartDate, rEndDate]);

  const filteredRules = React.useMemo(() => {
    const list = rulesState ?? [];
    if (filterStatus === 'active') return list.filter((r) => r.isActive);
    if (filterStatus === 'paused') return list.filter((r) => !r.isActive);
    return list;
  }, [rulesState, filterStatus]);

  const openCreate = () => {
    setEditingRule(null);
    setRType('expense');
    setRAmount(null);
    setRCategoryId('');
    const defaultAcc = availableAccounts[0];
    setRAccountId(defaultAcc?.id ?? '');
    setRPayment(
      defaultAcc ? ACCOUNT_TYPE_DEFAULT_PAYMENT_METHOD[defaultAcc.type] : 'bank_transfer'
    );
    setRFreq('monthly');
    setRInterval(1);
    setRStartDate(getLocalToday());
    setREndDate('');
    setRNote('');
    setFormErr(null);
    setModalOpen(true);
  };

  const openEdit = (r: RecurringRuleView) => {
    setEditingRule(r);
    setRType(r.type);
    setRAmount(r.amount);
    setRCategoryId(r.categoryId);
    setRAccountId(r.accountId);
    setRPayment(r.paymentMethod);
    setRFreq(r.frequency);
    setRInterval(r.interval);
    setRStartDate(r.startDate);
    setREndDate(r.endDate ?? '');
    setRNote(r.note);
    setFormErr(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr(null);
    if (!rAmount || rAmount <= 0) {
      setFormErr('Nominal harus lebih dari Rp 0.');
      return;
    }
    if (!rAccountId) {
      setFormErr('Pilih akun untuk transaksi berulang.');
      return;
    }

    setSaving(true);
    const payload = {
      type: rType,
      amount: rAmount,
      categoryId: rCategoryId,
      accountId: rAccountId,
      note: rNote.trim(),
      paymentMethod: rPayment,
      frequency: rFreq,
      interval: rInterval,
      startDate: rStartDate,
      endDate: rEndDate ? rEndDate : null,
    };

    const res = editingRule
      ? await updateRecurringRule(editingRule.id, payload)
      : await createRecurringRule(payload);

    if (!res.ok) {
      setSaving(false);
      setFormErr(res.error.message);
      return;
    }

    await materializeDueTransactions();
    setSaving(false);
    setModalOpen(false);
    showToast(editingRule ? 'Aturan berulang diperbarui.' : 'Aturan berulang dibuat.');
  };

  const handleToggle = async (r: RecurringRuleView, nextActive: boolean) => {
    const res = await toggleRecurringRule(r.id, nextActive);
    if (!res.ok) {
      showToast(res.error.message, 'error');
      return;
    }
    if (nextActive) {
      await materializeDueTransactions();
    }
    showToast(nextActive ? 'Aturan diaktifkan.' : 'Aturan dijeda.');
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const res = await deleteRecurringRule(deleteTarget.id);
    setDeleteTarget(null);
    if (!res.ok) {
      showToast(res.error.message, 'error');
      return;
    }
    showToast('Aturan berulang dihapus. Transaksi masa lalu tetap aman.');
  };

  const handlePayNow = async (rule: RecurringRuleView) => {
    const res = await payRecurringRuleNow(rule.id);
    if (!res.ok) {
      showToast(res.error.message, 'error');
      return;
    }
    showToast(
      `Transaksi ${rule.categoryName} dicatat. Jadwal berikutnya: ${formatIndonesianDate(
        res.data.nextRunDate
      )}.`
    );
  };

  const subscriptionSummary = React.useMemo(() => {
    const rules = rulesState ?? [];
    const toMonthlyMultiplier = (freq: RecurringFrequency, interval: number) => {
      const safeInt = Math.max(1, interval);
      switch (freq) {
        case 'daily':
          return 30 / safeInt;
        case 'weekly':
          return 4.33 / safeInt;
        case 'monthly':
          return 1 / safeInt;
        case 'yearly':
          return 1 / (12 * safeInt);
      }
    };

    let monthlyExpense = 0;
    let monthlyIncome = 0;
    let activeBillsCount = 0;

    for (const r of rules) {
      if (!r.isActive) continue;
      const mult = toMonthlyMultiplier(r.frequency, r.interval);
      if (r.type === 'expense') {
        monthlyExpense += Math.round(r.amount * mult);
        activeBillsCount += 1;
      } else {
        monthlyIncome += Math.round(r.amount * mult);
      }
    }

    return {
      monthlyExpense,
      yearlyExpense: monthlyExpense * 12,
      monthlyIncome,
      activeBillsCount,
    };
  }, [rulesState]);

  const billAnomalies = React.useMemo(() => {
    if (!bootstrapReady) return [];
    return detectBillAnomalies({
      transactions,
      recurringRules: rawRecurringRules,
      categories,
      today: getLocalToday(),
    });
  }, [bootstrapReady, categories, rawRecurringRules, transactions]);

  const loading = !bootstrapReady || rulesState === undefined;

  return (
    <div className="space-y-6">
      {/* Subscription & Bill Summary Strip */}
      {!loading && (rulesState?.length ?? 0) > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card className="p-4">
            <p className="text-xs text-[var(--text-secondary)]">
              Est. Tagihan &amp; Langganan / Bulan
            </p>
            <MoneyText
              amount={subscriptionSummary.monthlyExpense}
              variant="expense"
              masked={isMasked}
              size="lg"
              className="mt-1 block"
            />
            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
              {subscriptionSummary.activeBillsCount} tagihan pengeluaran aktif
            </p>
          </Card>

          <Card className="p-4">
            <p className="text-xs text-[var(--text-secondary)]">
              Est. Beban Tahunan
            </p>
            <MoneyText
              amount={subscriptionSummary.yearlyExpense}
              variant="balance"
              masked={isMasked}
              size="lg"
              className="mt-1 block"
            />
            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
              Proyeksi 12 bulan berjalan
            </p>
          </Card>

          <Card className="p-4">
            <p className="text-xs text-[var(--text-secondary)]">
              Est. Pemasukan Rutin / Bulan
            </p>
            <MoneyText
              amount={subscriptionSummary.monthlyIncome}
              variant="income"
              masked={isMasked}
              size="lg"
              className="mt-1 block"
            />
            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
              Dari aturan pemasukan aktif
            </p>
          </Card>
        </div>
      ) : null}
      {cappedRuleIds.length > 0 ? (
        <div
          role="status"
          className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-4 flex items-start gap-3 text-xs sm:text-sm text-[var(--status-warning)]"
        >
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <p>
            Beberapa aturan berulang mencapai batas aman 366 generasi sekaligus. Periksa tanggal mulai aturan Anda jika jadwal terlalu jauh di masa lalu.
          </p>
        </div>
      ) : null}

      {!loading && billAnomalies.length > 0 ? (
        <Card className="p-4 border-amber-500/35 bg-amber-500/5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
              <BellRing className="w-4 h-4 text-[var(--status-warning)]" aria-hidden="true" />
              <span>Deteksi Anomali Tagihan &amp; Jatuh Tempo</span>
            </div>
            <Badge tone="warning">{billAnomalies.length} Peringatan</Badge>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {billAnomalies.slice(0, 4).map((item) => (
              <div
                key={item.id}
                className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-3 flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Badge tone={item.severity === 'danger' ? 'danger' : 'warning'}>
                      {item.kind === 'upcoming_due' ? 'Jatuh Tempo' : 'Lonjakan'}
                    </Badge>
                    <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                      {item.title}
                    </p>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)] mt-1">
                    {isMasked ? 'Nominal disembunyikan saat mode privasi aktif.' : item.description}
                  </p>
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
        </Card>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-1 gap-1">
          {(
            [
              ['all', 'Semua'],
              ['active', 'Aktif'],
              ['paused', 'Dijeda'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setFilterStatus(val)}
              className={cn(
                'px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium cursor-pointer',
                filterStatus === val
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-foreground)] font-semibold'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <Button onClick={openCreate}>
          <Plus className="w-4 h-4" />
          Tambah Jadwal Berulang
        </Button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-pulse">
          <Card className="h-44" />
          <Card className="h-44" />
        </div>
      ) : filteredRules.length === 0 ? (
        <EmptyState
          icon={Repeat}
          title="Belum ada transaksi berulang"
          description="Otomatiskan pencatatan gaji bulanan, sewa kos, atau tagihan internet secara lokal setiap kali Anda membuka Finora."
          actionLabel="+ Buat Aturan Berulang"
          onAction={openCreate}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredRules.map((rule) => (
            <Card key={rule.id} className="flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <CategoryBadge
                    name={rule.categoryName}
                    icon={rule.categoryIcon}
                    color={rule.categoryColor}
                  />
                  <div className="flex items-center gap-2.5">
                    <Badge tone={rule.isActive ? 'success' : 'neutral'}>
                      {rule.isActive ? 'Aktif' : 'Dijeda'}
                    </Badge>
                    <Switch
                      checked={rule.isActive}
                      onCheckedChange={(checked) => void handleToggle(rule, checked)}
                      aria-label={`Aktifkan transaksi berulang ${rule.categoryName}`}
                    />
                  </div>
                </div>

                <div className="flex items-baseline justify-between gap-2">
                  <MoneyText
                    amount={rule.amount}
                    variant={rule.type}
                    showSign
                    masked={isMasked}
                    size="lg"
                  />
                  <span className="text-xs text-[var(--text-secondary)]">
                    Setiap {rule.interval} {RECURRING_FREQUENCY_LABELS[rule.frequency]}
                  </span>
                </div>

                {rule.note ? (
                  <p className="text-xs text-[var(--text-secondary)] truncate">{rule.note}</p>
                ) : null}

                <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between text-[var(--text-secondary)]">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                      Jadwal Berikutnya:
                    </span>
                    <span className="font-semibold text-[var(--text-primary)]">
                      {rule.isActive ? formatIndonesianDate(rule.nextRunDate) : '—'}
                    </span>
                  </div>
                  {rule.lastGeneratedDate ? (
                    <div className="flex items-center justify-between text-[var(--text-secondary)]">
                      <span>Terakhir Dicatat:</span>
                      <span>{formatIndonesianDate(rule.lastGeneratedDate)}</span>
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>
                  {rule.accountName} • {PAYMENT_METHOD_LABELS[rule.paymentMethod]}
                </span>
                <div className="flex items-center gap-1">
                  {rule.isActive ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      title="Catat pembayaran sekarang & geser ke jadwal berikutnya"
                      onClick={() => void handlePayNow(rule)}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                      Catat Sekarang
                    </Button>
                  ) : null}
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Ubah aturan ${rule.categoryName}`}
                    onClick={() => openEdit(rule)}
                  >
                    <Pencil className="w-4 h-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Hapus aturan ${rule.categoryName}`}
                    onClick={() => setDeleteTarget(rule)}
                  >
                    <Trash2 className="w-4 h-4 text-[var(--status-danger-text)]" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Modal Create / Edit */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent title={editingRule ? 'Ubah Jadwal Berulang' : 'Buat Jadwal Berulang'}>
          <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
            {formErr ? (
              <div
                role="alert"
                className="rounded-lg bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-[var(--status-danger-text)]"
              >
                {formErr}
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => setRType('expense')}
                className={cn(
                  'h-9 rounded-lg text-sm font-semibold cursor-pointer',
                  rType === 'expense'
                    ? 'bg-[var(--danger-solid)] text-white'
                    : 'text-[var(--text-secondary)]'
                )}
              >
                Pengeluaran
              </button>
              <button
                type="button"
                onClick={() => setRType('income')}
                className={cn(
                  'h-9 rounded-lg text-sm font-semibold cursor-pointer',
                  rType === 'income'
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-foreground)]'
                    : 'text-[var(--text-secondary)]'
                )}
              >
                Pemasukan
              </button>
            </div>

            <CurrencyInput
              id="rec-amount"
              label="Nominal (IDR)"
              value={rAmount}
              onChange={setRAmount}
              required
            />

            <div className="space-y-1.5">
              <label htmlFor="rec-acc" className="block text-sm font-medium">
                Akun / Dompet
              </label>
              <NativeSelect
                id="rec-acc"
                value={rAccountId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setRAccountId(nextId);
                  const chosen = availableAccounts.find((a) => a.id === nextId);
                  if (chosen) {
                    const allowed = ACCOUNT_TYPE_ALLOWED_PAYMENT_METHODS[chosen.type];
                    if (!editingRule || !allowed.includes(rPayment)) {
                      setRPayment(ACCOUNT_TYPE_DEFAULT_PAYMENT_METHOD[chosen.type]);
                    }
                  }
                }}
              >
                {availableAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({ACCOUNT_TYPE_LABELS[acc.type]})
                    {acc.isArchived ? ' (Arsip)' : ''}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className={cn('grid grid-cols-1 gap-3', allowedRecPaymentMethods.length > 1 ? 'sm:grid-cols-2' : '')}>
              <div className="space-y-1.5">
                <label htmlFor="rec-cat" className="block text-sm font-medium">
                  Kategori
                </label>
                <NativeSelect
                  id="rec-cat"
                  value={rCategoryId}
                  onChange={(e) => setRCategoryId(e.target.value)}
                >
                  {activeCategoriesForType.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              {allowedRecPaymentMethods.length > 1 ? (
                <div className="space-y-1.5">
                  <label htmlFor="rec-pay" className="block text-sm font-medium">
                    Metode
                  </label>
                  <NativeSelect
                    id="rec-pay"
                    value={rPayment}
                    onChange={(e) => setRPayment(e.target.value as PaymentMethod)}
                  >
                    {allowedRecPaymentMethods.map((pm) => (
                      <option key={pm} value={pm}>
                        {PAYMENT_METHOD_LABELS[pm]}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
              ) : null}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="rec-freq" className="block text-sm font-medium">
                  Frekuensi
                </label>
                <NativeSelect
                  id="rec-freq"
                  value={rFreq}
                  onChange={(e) => setRFreq(e.target.value as RecurringFrequency)}
                >
                  <option value="daily">Harian</option>
                  <option value="weekly">Mingguan</option>
                  <option value="monthly">Bulanan</option>
                  <option value="yearly">Tahunan</option>
                </NativeSelect>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="rec-int" className="block text-sm font-medium">
                  Interval
                </label>
                <Input
                  id="rec-int"
                  type="number"
                  min={1}
                  max={365}
                  value={rInterval}
                  onChange={(e) => setRInterval(Math.max(1, Number(e.target.value)))}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="rec-start" className="block text-sm font-medium">
                  Tanggal Mulai
                </label>
                <Input
                  id="rec-start"
                  type="date"
                  value={rStartDate}
                  onChange={(e) => setRStartDate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="rec-end" className="block text-sm font-medium">
                  Berakhir (Opsional)
                </label>
                <Input
                  id="rec-end"
                  type="date"
                  value={rEndDate}
                  onChange={(e) => setREndDate(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="rec-note" className="block text-sm font-medium">
                Catatan
              </label>
              <Input
                id="rec-note"
                maxLength={500}
                value={rNote}
                onChange={(e) => setRNote(e.target.value)}
                placeholder="Contoh: Sewa kos bulanan"
              />
            </div>

            {previewDates.length > 0 ? (
              <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-3 text-xs space-y-1">
                <p className="font-semibold text-[var(--text-primary)]">
                  Pratinjau 3 Jadwal Terdekat:
                </p>
                <p className="text-[var(--text-secondary)]">
                  {previewDates.map((d) => formatIndonesianDate(d)).join(' → ')}
                </p>
              </div>
            ) : null}

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setModalOpen(false)}>
                Batal
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Menyimpan...' : 'Simpan Aturan'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Hapus Aturan Berulang?"
        description="Aturan jadwal otomatis ini akan dihapus. Seluruh transaksi yang sudah terbuat di masa lalu TIDAK akan terhapus."
        onConfirm={handleDelete}
      />
    </div>
  );
}
