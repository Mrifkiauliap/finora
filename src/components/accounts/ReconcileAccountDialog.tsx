'use client';

import * as React from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Scale } from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { MoneyText } from '@/components/shared/MoneyText';
import { Button } from '@/components/ui/Button';
import { Dialog, DialogContent } from '@/components/ui/Dialog';
import { Input, NativeSelect } from '@/components/ui/Input';
import { db } from '@/db/database';
import type { AccountView } from '@/db/types';
import { MAX_IDR_AMOUNT } from '@/domain/constants';
import { getLocalToday } from '@/domain/dates';
import { formatIdr } from '@/domain/money';
import { reconcileAccountBalance } from '@/services/accountService';

function parseSignedInteger(raw: string): number | null {
  const cleaned = raw.trim().replace(/[^0-9-]/g, '');
  if (!cleaned || cleaned === '-') return null;
  const isNeg = cleaned.startsWith('-');
  const digits = cleaned.replace(/-/g, '');
  if (!digits) return null;
  const num = Number(isNeg ? `-${digits}` : digits);
  if (!Number.isSafeInteger(num) || Math.abs(num) > MAX_IDR_AMOUNT) return null;
  return num;
}

export function ReconcileAccountDialog({
  account,
  open,
  onOpenChange,
  onReconciled,
}: {
  account: AccountView | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onReconciled?: () => void;
}) {
  const { isMasked, showToast } = useAppContext();
  const [actualBalanceStr, setActualBalanceStr] = React.useState('0');
  const [categoryId, setCategoryId] = React.useState('');
  const [date, setDate] = React.useState(getLocalToday());
  const [note, setNote] = React.useState('Penyesuaian saldo akun');
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  const categories = useLiveQuery(() => db.categories.toArray(), [], []);

  React.useEffect(() => {
    if (open && account) {
      setActualBalanceStr(String(account.currentBalance));
      setCategoryId('');
      setDate(getLocalToday());
      setNote('Penyesuaian saldo akun');
      setErrorMsg(null);
    }
  }, [open, account]);

  const parsedActual = parseSignedInteger(actualBalanceStr);
  const diff =
    account && parsedActual !== null ? parsedActual - account.currentBalance : null;
  const txType = diff !== null && diff !== 0 ? (diff > 0 ? 'income' : 'expense') : null;

  const matchingCategories = React.useMemo(() => {
    if (!txType) return [];
    return categories
      .filter((c) => c.type === txType && !c.isArchived)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'id-ID'));
  }, [categories, txType]);

  React.useEffect(() => {
    if (!txType || matchingCategories.length === 0) return;
    const stillValid = matchingCategories.some((c) => c.id === categoryId);
    if (!stillValid) {
      const preferredId =
        txType === 'income' ? 'cat-sys-inc-other' : 'cat-sys-exp-other';
      const preferred =
        matchingCategories.find((c) => c.id === preferredId) ?? matchingCategories[0];
      setCategoryId(preferred?.id ?? '');
    }
  }, [matchingCategories, categoryId, txType]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!account) return;
    setErrorMsg(null);

    if (parsedActual === null) {
      setErrorMsg('Masukkan nominal saldo asli yang valid (angka bulat IDR).');
      return;
    }

    if (diff === 0) {
      showToast('Saldo tercatat sudah sama persis dengan saldo asli.', 'info');
      onOpenChange(false);
      return;
    }

    setSaving(true);
    const res = await reconcileAccountBalance({
      accountId: account.id,
      actualBalance: parsedActual,
      categoryId: categoryId || undefined,
      date,
      note,
    });
    setSaving(false);

    if (!res.ok) {
      setErrorMsg(res.error.message);
      return;
    }

    if (!res.data.adjusted) {
      showToast('Saldo tercatat sudah sama persis dengan saldo asli.', 'info');
    } else {
      const absDiff = Math.abs(res.data.diff);
      showToast(
        res.data.diff > 0
          ? `Saldo ${account.name} disesuaikan (+${formatIdr(absDiff)}).`
          : `Saldo ${account.name} disesuaikan (-${formatIdr(absDiff)}).`
      );
    }

    onOpenChange(false);
    onReconciled?.();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={account ? `Sesuaikan Saldo • ${account.name}` : 'Sesuaikan Saldo Akun'}
        description="Cocokkan saldo Finora dengan saldo nyata di m-banking, e-wallet, atau dompet tunai. Selisih akan dicatat otomatis sebagai transaksi penyesuaian."
      >
        {account ? (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <Scale className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                <span>Saldo Tercatat Saat Ini</span>
              </div>
              <MoneyText
                amount={account.currentBalance}
                variant="balance"
                masked={isMasked}
                className="font-bold"
              />
            </div>

            <div>
              <label
                htmlFor="reconcile-actual"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
              >
                Saldo Asli Sekarang (Rp)
              </label>
              <Input
                id="reconcile-actual"
                inputMode="numeric"
                value={actualBalanceStr}
                onChange={(e) =>
                  setActualBalanceStr(e.target.value.replace(/[^0-9-]/g, ''))
                }
                placeholder="Contoh: 250000"
              />
              {parsedActual !== null ? (
                <p className="text-[11px] text-[var(--text-secondary)] mt-1 tabular-nums">
                  Terbaca: <strong className="text-[var(--text-primary)]">{formatIdr(parsedActual)}</strong>
                </p>
              ) : null}
            </div>

            {diff !== null ? (
              <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-3 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-secondary)]">Selisih Penyesuaian</span>
                  {diff === 0 ? (
                    <span className="font-semibold text-[var(--text-primary)]">
                      Rp 0 (Sudah Cocok)
                    </span>
                  ) : (
                    <MoneyText
                      amount={Math.abs(diff)}
                      variant={diff > 0 ? 'income' : 'expense'}
                      showSign
                      masked={isMasked}
                      size="sm"
                      className="font-bold"
                    />
                  )}
                </div>
                {diff !== 0 ? (
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    {diff > 0
                      ? 'Akan dicatat sebagai transaksi Pemasukan penyesuaian.'
                      : 'Akan dicatat sebagai transaksi Pengeluaran penyesuaian.'}
                  </p>
                ) : null}
              </div>
            ) : null}

            {diff !== null && diff !== 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="reconcile-category"
                    className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                  >
                    Kategori Penyesuaian
                  </label>
                  <NativeSelect
                    id="reconcile-category"
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                  >
                    {matchingCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </NativeSelect>
                </div>

                <div>
                  <label
                    htmlFor="reconcile-date"
                    className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                  >
                    Tanggal Penyesuaian
                  </label>
                  <Input
                    id="reconcile-date"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="reconcile-note"
                    className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                  >
                    Catatan
                  </label>
                  <Input
                    id="reconcile-note"
                    value={note}
                    maxLength={200}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Contoh: Selisih biaya admin / uang tunai terselip"
                  />
                </div>
              </div>
            ) : null}

            {errorMsg ? (
              <p
                role="alert"
                className="rounded-xl bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-[var(--status-danger-text)]"
              >
                {errorMsg}
              </p>
            ) : null}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={saving}
              >
                Batal
              </Button>
              <Button type="submit" disabled={saving || parsedActual === null}>
                {saving
                  ? 'Menyimpan...'
                  : diff === 0
                  ? 'Tutup'
                  : 'Simpan Penyesuaian'}
              </Button>
            </div>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
