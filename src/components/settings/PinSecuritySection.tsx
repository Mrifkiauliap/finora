'use client';

import * as React from 'react';
import { KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader, CardTitle } from '@/components/ui/Card';
import { Dialog, DialogContent } from '@/components/ui/Dialog';
import { Input, NativeSelect } from '@/components/ui/Input';
import { isValidPinFormat } from '@/lib/pinCrypto';
import {
  disableAppPin,
  setAppPin,
  updateSettings,
} from '@/services/settingsService';

type PinModalMode = 'enable' | 'change' | 'disable' | null;

export function PinSecuritySection() {
  const { settings, isPinLockEnabled, lockAppNow, showToast } = useAppContext();

  const [pinModalMode, setPinModalMode] = React.useState<PinModalMode>(null);
  const [currentPinInput, setCurrentPinInput] = React.useState('');
  const [newPinInput, setNewPinInput] = React.useState('');
  const [confirmPinInput, setConfirmPinInput] = React.useState('');
  const [pinAutoLockDraft, setPinAutoLockDraft] = React.useState<number>(5);
  const [pinModalError, setPinModalError] = React.useState<string | null>(null);
  const [savingPin, setSavingPin] = React.useState(false);

  const openPinModal = (mode: Exclude<PinModalMode, null>) => {
    setPinModalMode(mode);
    setCurrentPinInput('');
    setNewPinInput('');
    setConfirmPinInput('');
    setPinAutoLockDraft(settings?.pinAutoLockMinutes ?? 5);
    setPinModalError(null);
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinModalError(null);

    if (pinModalMode === 'disable') {
      if (!isValidPinFormat(currentPinInput)) {
        setPinModalError('Masukkan PIN saat ini (4–6 digit angka).');
        return;
      }
      setSavingPin(true);
      const res = await disableAppPin(currentPinInput);
      setSavingPin(false);
      if (!res.ok) {
        setPinModalError(res.error.message);
        return;
      }
      setPinModalMode(null);
      showToast('Kunci PIN lokal berhasil dinonaktifkan.', 'info');
      return;
    }

    if (pinModalMode === 'change' && !isValidPinFormat(currentPinInput)) {
      setPinModalError('Masukkan PIN lama Anda (4–6 digit angka).');
      return;
    }

    if (!isValidPinFormat(newPinInput)) {
      setPinModalError('PIN baru harus berupa 4 hingga 6 digit angka.');
      return;
    }

    if (newPinInput !== confirmPinInput) {
      setPinModalError('Konfirmasi PIN baru tidak cocok.');
      return;
    }

    setSavingPin(true);
    const res = await setAppPin({
      newPin: newPinInput,
      currentPin: pinModalMode === 'change' ? currentPinInput : undefined,
      autoLockMinutes: pinModalMode === 'enable' ? pinAutoLockDraft : undefined,
    });
    setSavingPin(false);

    if (!res.ok) {
      setPinModalError(res.error.message);
      return;
    }

    const wasEnable = pinModalMode === 'enable';
    setPinModalMode(null);
    showToast(
      wasEnable
        ? 'Kunci PIN lokal berhasil diaktifkan.'
        : 'PIN lokal berhasil diperbarui.'
    );
  };

  const handleAutoLockChange = async (minutes: number) => {
    const res = await updateSettings({ pinAutoLockMinutes: minutes });
    if (!res.ok) {
      showToast(res.error.message, 'error');
      return;
    }
    showToast(
      minutes === 0
        ? 'Kunci otomatis saat idle dimatikan (hanya terkunci saat buka aplikasi).'
        : `Aplikasi akan terkunci otomatis setelah ${minutes} menit tidak aktif.`,
      'info'
    );
  };

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[var(--brand-subtle)] border border-[var(--brand-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <CardTitle>Keamanan &amp; Kunci PIN Lokal</CardTitle>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                Lindungi Finora dengan PIN 4 hingga 6 digit yang disimpan sebagai hash SHA-256 lokal di perangkat Anda.
              </p>
            </div>
          </div>
          <Badge tone={isPinLockEnabled ? 'success' : 'neutral'}>
            {isPinLockEnabled ? 'Aktif' : 'Nonaktif'}
          </Badge>
        </CardHeader>

        {!isPinLockEnabled ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-4 flex items-start gap-3">
              <ShieldCheck
                className="w-4 h-4 text-[var(--accent-primary)] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Kunci PIN bersifat opsional. Aktifkan bila Anda ingin meminta PIN setiap kali Finora dibuka atau setelah perangkat dibiarkan menganggur.
              </p>
            </div>
            <div className="flex justify-end">
              <Button className="w-full sm:w-auto" onClick={() => openPinModal('enable')}>
                <KeyRound className="w-4 h-4" aria-hidden="true" />
                Aktifkan Kunci PIN
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
              <div>
                <label
                  htmlFor="set-pin-autolock"
                  className="text-sm font-medium text-[var(--text-primary)]"
                >
                  Kunci Otomatis Saat Tidak Aktif (Idle)
                </label>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Finora akan terkunci kembali setelah tidak ada aktivitas selama durasi ini.
                </p>
              </div>
              <NativeSelect
                id="set-pin-autolock"
                value={String(settings?.pinAutoLockMinutes ?? 5)}
                onChange={(e) => void handleAutoLockChange(Number(e.target.value))}
                className="sm:w-56"
              >
                <option value="0">Hanya saat buka / muat ulang</option>
                <option value="1">Setelah 1 menit</option>
                <option value="5">Setelah 5 menit</option>
                <option value="15">Setelah 15 menit</option>
                <option value="30">Setelah 30 menit</option>
              </NativeSelect>
            </div>

            <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2">
              <Button size="sm" variant="secondary" onClick={lockAppNow}>
                <Lock className="w-4 h-4" aria-hidden="true" />
                Kunci Sekarang
              </Button>
              <Button size="sm" variant="outline" onClick={() => openPinModal('change')}>
                <KeyRound className="w-4 h-4" aria-hidden="true" />
                Ubah PIN
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-[var(--status-danger-text)] hover:bg-red-500/10"
                onClick={() => openPinModal('disable')}
              >
                Nonaktifkan PIN
              </Button>
            </div>
          </div>
        )}
      </Card>

      <Dialog
        open={pinModalMode !== null}
        onOpenChange={(open) => {
          if (!open) setPinModalMode(null);
        }}
      >
        <DialogContent
          title={
            pinModalMode === 'enable'
              ? 'Aktifkan Kunci PIN Lokal'
              : pinModalMode === 'change'
              ? 'Ubah PIN Lokal'
              : 'Nonaktifkan Kunci PIN'
          }
          description={
            pinModalMode === 'disable'
              ? 'Masukkan PIN Anda saat ini untuk menonaktifkan kunci aplikasi.'
              : 'Gunakan kombinasi 4 hingga 6 digit angka yang mudah Anda ingat.'
          }
        >
          <form onSubmit={(e) => void handlePinSubmit(e)} className="space-y-4">
            {pinModalMode === 'change' || pinModalMode === 'disable' ? (
              <div>
                <label
                  htmlFor="pin-current"
                  className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                >
                  PIN Saat Ini
                </label>
                <Input
                  id="pin-current"
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={6}
                  placeholder="4–6 digit angka"
                  value={currentPinInput}
                  onChange={(e) =>
                    setCurrentPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                />
              </div>
            ) : null}

            {pinModalMode === 'enable' || pinModalMode === 'change' ? (
              <>
                <div>
                  <label
                    htmlFor="pin-new"
                    className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                  >
                    PIN Baru (4–6 digit)
                  </label>
                  <Input
                    id="pin-new"
                    type="password"
                    inputMode="numeric"
                    autoComplete="new-password"
                    maxLength={6}
                    placeholder="Contoh: 1234 atau 123456"
                    value={newPinInput}
                    onChange={(e) =>
                      setNewPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                    }
                  />
                </div>

                <div>
                  <label
                    htmlFor="pin-confirm"
                    className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                  >
                    Ulangi PIN Baru
                  </label>
                  <Input
                    id="pin-confirm"
                    type="password"
                    inputMode="numeric"
                    autoComplete="new-password"
                    maxLength={6}
                    placeholder="Ketik ulang PIN baru"
                    value={confirmPinInput}
                    onChange={(e) =>
                      setConfirmPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                    }
                  />
                </div>
              </>
            ) : null}

            {pinModalMode === 'enable' ? (
              <div>
                <label
                  htmlFor="pin-autolock-init"
                  className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                >
                  Kunci Otomatis Saat Idle
                </label>
                <NativeSelect
                  id="pin-autolock-init"
                  value={String(pinAutoLockDraft)}
                  onChange={(e) => setPinAutoLockDraft(Number(e.target.value))}
                >
                  <option value="0">Hanya saat buka / muat ulang</option>
                  <option value="1">Setelah 1 menit</option>
                  <option value="5">Setelah 5 menit</option>
                  <option value="15">Setelah 15 menit</option>
                  <option value="30">Setelah 30 menit</option>
                </NativeSelect>
              </div>
            ) : null}

            {pinModalError ? (
              <p
                role="alert"
                className="rounded-xl bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-[var(--status-danger-text)]"
              >
                {pinModalError}
              </p>
            ) : null}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setPinModalMode(null)}
                disabled={savingPin}
              >
                Batal
              </Button>
              <Button
                type="submit"
                variant={pinModalMode === 'disable' ? 'destructive' : 'primary'}
                disabled={savingPin}
              >
                {savingPin
                  ? 'Menyimpan...'
                  : pinModalMode === 'disable'
                  ? 'Nonaktifkan PIN'
                  : 'Simpan PIN'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
