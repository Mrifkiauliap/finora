'use client';

import * as React from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  HandCoins,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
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
import type { DebtDirection, DebtView } from '@/db/types';
import { formatIndonesianDate, getLocalToday } from '@/domain/dates';
import { formatIdr } from '@/domain/money';
import { cn } from '@/lib/cn';
import {
  createDebt,
  deleteDebt,
  listDebts,
  recordDebtPayment,
  updateDebt,
} from '@/services/debtService';

type DebtTab = 'all' | 'payable' | 'receivable' | 'settled';

export default function DebtsPage() {
  const { bootstrapReady, isMasked, showToast } = useAppContext();
  const [filterTab, setFilterTab] = React.useState<DebtTab>('all');

  // Create / Edit Debt Modal
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingDebt, setEditingDebt] = React.useState<DebtView | null>(null);
  const [personName, setPersonName] = React.useState('');
  const [direction, setDirection] = React.useState<DebtDirection>('payable');
  const [totalAmount, setTotalAmount] = React.useState<number | null>(null);
  const [dueDate, setDueDate] = React.useState('');
  const [note, setNote] = React.useState('');
  const [formErr, setFormErr] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  // Record Payment Modal
  const [payTarget, setPayTarget] = React.useState<DebtView | null>(null);
  const [payAmount, setPayAmount] = React.useState<number | null>(null);
  const [payDate, setPayDate] = React.useState(getLocalToday());
  const [syncToAccount, setSyncToAccount] = React.useState(true);
  const [payAccountId, setPayAccountId] = React.useState('');
  const [payNote, setPayNote] = React.useState('');
  const [payErr, setPayErr] = React.useState<string | null>(null);
  const [paying, setPaying] = React.useState(false);

  const [deleteTarget, setDeleteTarget] = React.useState<DebtView | null>(null);

  const dbTick = useLiveQuery(
    async () => {
      const [debts, payments, acc] = await Promise.all([
        db.debts.count(),
        db.debtPayments.count(),
        db.accounts.count(),
      ]);
      return `${debts}-${payments}-${acc}`;
    },
    [],
    ''
  );

  const accounts = useLiveQuery(() => db.accounts.toArray(), [], []);
  const activeAccounts = React.useMemo(
    () =>
      accounts
        .filter((a) => !a.isArchived)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'id-ID')),
    [accounts]
  );

  const debtsState = useLiveQuery(async () => {
    if (!bootstrapReady) return null;
    const res = await listDebts();
    return res.ok ? res.data : null;
  }, [bootstrapReady, dbTick]);

  const openCreate = () => {
    setEditingDebt(null);
    setPersonName('');
    setDirection('payable');
    setTotalAmount(null);
    setDueDate('');
    setNote('');
    setFormErr(null);
    setModalOpen(true);
  };

  const openEdit = (d: DebtView) => {
    setEditingDebt(d);
    setPersonName(d.personName);
    setDirection(d.direction);
    setTotalAmount(d.totalAmount);
    setDueDate(d.dueDate ?? '');
    setNote(d.note);
    setFormErr(null);
    setModalOpen(true);
  };

  const openPaymentModal = (d: DebtView) => {
    setPayTarget(d);
    setPayAmount(d.remainingAmount);
    setPayDate(getLocalToday());
    setSyncToAccount(activeAccounts.length > 0);
    setPayAccountId(activeAccounts[0]?.id ?? '');
    setPayNote('');
    setPayErr(null);
  };

  const handleSaveDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr(null);
    if (!personName.trim()) {
      setFormErr('Nama pihak wajib diisi.');
      return;
    }
    if (!totalAmount || totalAmount <= 0) {
      setFormErr('Nominal harus lebih dari Rp 0.');
      return;
    }

    setSaving(true);
    const payload = {
      personName: personName.trim(),
      direction,
      totalAmount,
      dueDate: dueDate || null,
      note: note.trim(),
    };
    const res = editingDebt
      ? await updateDebt(editingDebt.id, payload)
      : await createDebt(payload);
    setSaving(false);

    if (!res.ok) {
      setFormErr(res.error.message);
      return;
    }

    setModalOpen(false);
    showToast(
      editingDebt
        ? 'Catatan utang/piutang diperbarui.'
        : 'Catatan utang/piutang berhasil ditambahkan.'
    );
  };

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    setPayErr(null);

    if (!payAmount || payAmount <= 0) {
      setPayErr('Nominal pembayaran harus lebih dari Rp 0.');
      return;
    }

    setPaying(true);
    const res = await recordDebtPayment({
      debtId: payTarget.id,
      amount: payAmount,
      date: payDate,
      syncToAccount,
      accountId: syncToAccount ? payAccountId : null,
      note: payNote.trim(),
    });
    setPaying(false);

    if (!res.ok) {
      setPayErr(res.error.message);
      return;
    }

    setPayTarget(null);
    showToast(
      res.data.debt.status === 'settled'
        ? 'Lunas! Catatan utang/piutang telah selesai dibayar.'
        : 'Pembayaran cicilan berhasil dicatat.'
    );
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const res = await deleteDebt(deleteTarget.id);
    setDeleteTarget(null);
    if (!res.ok) {
      showToast(res.error.message, 'error');
      return;
    }
    showToast('Catatan utang/piutang dihapus.');
  };

  const loading = !bootstrapReady || debtsState === undefined || debtsState === null;
  const items = React.useMemo(() => {
    if (!debtsState) return [];
    return debtsState.items.filter((item) => {
      if (filterTab === 'settled') return item.status === 'settled';
      if (filterTab === 'payable')
        return item.direction === 'payable' && item.status === 'open';
      if (filterTab === 'receivable')
        return item.direction === 'receivable' && item.status === 'open';
      return true;
    });
  }, [debtsState, filterTab]);

  return (
    <div className="space-y-6">
      {/* 4 KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-[var(--text-secondary)]">Utang Aktif (Kewajiban)</p>
            <ArrowUpRight className="w-4 h-4 text-[var(--status-danger-text)]" />
          </div>
          <MoneyText
            amount={debtsState?.summary.totalPayableRemaining ?? 0}
            variant="expense"
            masked={isMasked}
            size="lg"
            className="mt-1 block"
          />
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-[var(--text-secondary)]">Piutang Aktif (Tagihan)</p>
            <ArrowDownLeft className="w-4 h-4 text-[var(--status-success)]" />
          </div>
          <MoneyText
            amount={debtsState?.summary.totalReceivableRemaining ?? 0}
            variant="income"
            masked={isMasked}
            size="lg"
            className="mt-1 block"
          />
        </Card>

        <Card className="p-4">
          <p className="text-xs text-[var(--text-secondary)]">Posisi Bersih</p>
          <MoneyText
            amount={debtsState?.summary.netPosition ?? 0}
            variant={(debtsState?.summary.netPosition ?? 0) < 0 ? 'expense' : 'balance'}
            masked={isMasked}
            size="lg"
            className="mt-1 block"
          />
          <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
            Piutang minus Utang
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-[var(--text-secondary)]">Lewat Jatuh Tempo</p>
            <AlertTriangle className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-lg font-semibold tabular-nums text-[var(--text-primary)] mt-1">
            {debtsState?.summary.overdueCount ?? 0} catatan
          </p>
          <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
            Perlu segera ditindaklanjuti
          </p>
        </Card>
      </div>

      {/* Filter Tabs & Create Button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-1 gap-1">
          {(
            [
              ['all', 'Semua'],
              ['payable', 'Utang Saya'],
              ['receivable', 'Piutang'],
              ['settled', 'Lunas'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setFilterTab(val)}
              className={cn(
                'px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium cursor-pointer',
                filterTab === val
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
          Catat Utang / Piutang
        </Button>
      </div>

      {/* Debt List */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-pulse">
          <Card className="h-44" />
          <Card className="h-44" />
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={HandCoins}
          title="Belum ada catatan utang atau piutang"
          description="Catat pinjaman kepada teman/rekan atau kewajiban cicilan Anda beserta tanggal jatuh tempo dan progres pelunasannya."
          actionLabel="+ Catat Utang / Piutang"
          onAction={openCreate}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {items.map((item) => (
            <Card key={item.id} className="flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-[var(--text-primary)] truncate">
                        {item.personName}
                      </h3>
                      <Badge tone={item.direction === 'payable' ? 'danger' : 'success'}>
                        {item.direction === 'payable' ? 'Utang Saya' : 'Piutang'}
                      </Badge>
                      {item.status === 'settled' ? (
                        <Badge tone="accent">Lunas</Badge>
                      ) : item.isOverdue ? (
                        <Badge tone="warning">Jatuh Tempo</Badge>
                      ) : null}
                    </div>
                    {item.dueDate ? (
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                        Jatuh tempo: {formatIndonesianDate(item.dueDate)}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs text-[var(--text-secondary)]">Sisa</span>
                    <MoneyText
                      amount={item.remainingAmount}
                      variant={
                        item.status === 'settled'
                          ? 'neutral'
                          : item.direction === 'payable'
                          ? 'expense'
                          : 'income'
                      }
                      masked={isMasked}
                      size="lg"
                    />
                  </div>
                  <div className="h-2 w-full rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--accent-primary)] transition-all"
                      style={{ width: `${item.progressPct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] tabular-nums">
                    <span>
                      Terbayar: {isMasked ? 'Rp •••' : formatIdr(item.paidAmount)} (
                      {item.progressPct.toLocaleString('id-ID')}%)
                    </span>
                    <span>Total: {isMasked ? 'Rp •••' : formatIdr(item.totalAmount)}</span>
                  </div>
                </div>

                {item.note ? (
                  <p className="text-xs text-[var(--text-secondary)] truncate">{item.note}</p>
                ) : null}
              </div>

              <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
                {item.status === 'open' ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => openPaymentModal(item)}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                    {item.direction === 'payable' ? 'Bayar / Cicil' : 'Terima Pembayaran'}
                  </Button>
                ) : (
                  <span className="text-xs font-semibold text-[var(--status-success)] inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Sudah Lunas
                  </span>
                )}

                <div className="flex items-center gap-1">
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Ubah catatan ${item.personName}`}
                    onClick={() => openEdit(item)}
                  >
                    <Pencil className="w-4 h-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Hapus catatan ${item.personName}`}
                    onClick={() => setDeleteTarget(item)}
                  >
                    <Trash2 className="w-4 h-4 text-[var(--status-danger-text)]" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Create / Edit Debt Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent
          title={editingDebt ? 'Ubah Catatan Utang / Piutang' : 'Catat Utang / Piutang Baru'}
        >
          <form onSubmit={(e) => void handleSaveDebt(e)} className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { value: 'payable', label: 'Utang Saya (Pinjam)' },
                  { value: 'receivable', label: 'Piutang (Dipinjamkan)' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setDirection(opt.value)}
                  className={cn(
                    'h-10 rounded-xl text-xs font-semibold border transition-colors cursor-pointer',
                    direction === opt.value
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-foreground)] border-transparent'
                      : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-control)]'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div>
              <label htmlFor="debt-person" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Nama Orang / Pihak *
              </label>
              <Input
                id="debt-person"
                value={personName}
                maxLength={60}
                onChange={(e) => setPersonName(e.target.value)}
                placeholder="Contoh: Budi / Warung / Bank"
              />
            </div>

            <CurrencyInput
              id="debt-amount"
              label="Total Nominal *"
              value={totalAmount}
              onChange={setTotalAmount}
            />

            <div>
              <label htmlFor="debt-due" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Jatuh Tempo (Opsional)
              </label>
              <Input
                id="debt-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="debt-note" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Catatan (Opsional)
              </label>
              <Input
                id="debt-note"
                value={note}
                maxLength={200}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Contoh: Talangan makan siang"
              />
            </div>

            {formErr ? (
              <p
                role="alert"
                className="rounded-xl bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-[var(--status-danger-text)]"
              >
                {formErr}
              </p>
            ) : null}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Batal
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Menyimpan...' : 'Simpan'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Record Payment Dialog */}
      <Dialog open={Boolean(payTarget)} onOpenChange={(o) => !o && setPayTarget(null)}>
        <DialogContent
          title={
            payTarget?.direction === 'payable'
              ? `Bayar Utang • ${payTarget.personName}`
              : `Terima Piutang • ${payTarget?.personName ?? ''}`
          }
          description={
            payTarget
              ? `Sisa yang belum lunas: ${isMasked ? 'Rp •••' : formatIdr(payTarget.remainingAmount)}`
              : undefined
          }
        >
          {payTarget ? (
            <form onSubmit={(e) => void handleSavePayment(e)} className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[var(--text-secondary)]">Pembayaran</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setPayAmount(payTarget.remainingAmount)}
                >
                  Lunasi Sisa ({formatIdr(payTarget.remainingAmount)})
                </Button>
              </div>

              <CurrencyInput
                id="debt-pay-amt"
                label="Nominal Pembayaran *"
                value={payAmount}
                onChange={setPayAmount}
              />

              <div>
                <label htmlFor="debt-pay-date" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Tanggal Pembayaran *
                </label>
                <Input
                  id="debt-pay-date"
                  type="date"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                />
              </div>

              <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      Sinkronkan ke Saldo Akun
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      Otomatis catat sebagai transaksi{' '}
                      {payTarget.direction === 'payable' ? 'pengeluaran' : 'pemasukan'} di akun terpilih.
                    </p>
                  </div>
                  <Switch
                    aria-label="Sinkronkan pembayaran ke saldo akun"
                    checked={syncToAccount}
                    onCheckedChange={setSyncToAccount}
                  />
                </div>

                {syncToAccount ? (
                  <div>
                    <label
                      htmlFor="debt-pay-acc"
                      className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                    >
                      Pilih Akun
                    </label>
                    <NativeSelect
                      id="debt-pay-acc"
                      value={payAccountId}
                      onChange={(e) => setPayAccountId(e.target.value)}
                    >
                      {activeAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                ) : null}
              </div>

              <div>
                <label htmlFor="debt-pay-note" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Catatan (Opsional)
                </label>
                <Input
                  id="debt-pay-note"
                  value={payNote}
                  maxLength={200}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder="Contoh: Cicilan tahap 1"
                />
              </div>

              {payErr ? (
                <p
                  role="alert"
                  className="rounded-xl bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-[var(--status-danger-text)]"
                >
                  {payErr}
                </p>
              ) : null}

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setPayTarget(null)}>
                  Batal
                </Button>
                <Button type="submit" disabled={paying}>
                  {paying ? 'Menyimpan...' : 'Catat Pembayaran'}
                </Button>
              </div>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="Hapus Catatan Utang / Piutang?"
        description={
          deleteTarget
            ? `Catatan dengan ${deleteTarget.personName} sebesar ${formatIdr(deleteTarget.totalAmount)} beserta riwayat cicilannya akan dihapus.`
            : ''
        }
        onConfirm={handleDelete}
      />
    </div>
  );
}
