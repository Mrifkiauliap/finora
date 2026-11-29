'use client';

import * as React from 'react';
import { Delete, Lock, ShieldAlert } from 'lucide-react';
import { FinoraLogo } from '@/components/shared/FinoraLogo';
import { TypedConfirmDialog } from '@/components/shared/TypedConfirmDialog';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { factoryResetDatabase, verifyAppPin } from '@/services/settingsService';

const MAX_PIN_LENGTH = 6;
const MIN_PIN_LENGTH = 4;
const MAX_ATTEMPTS = 5;
const COOLDOWN_SECONDS = 30;

export function PinLockOverlay({ onUnlocked }: { onUnlocked: () => void }) {
  const [pin, setPin] = React.useState('');
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [checking, setChecking] = React.useState(false);
  const [failedAttempts, setFailedAttempts] = React.useState(0);
  const [cooldownUntil, setCooldownUntil] = React.useState<number | null>(null);
  const [cooldownRemaining, setCooldownRemaining] = React.useState(0);
  const [forgotOpen, setForgotOpen] = React.useState(false);
  const [resetting, setResetting] = React.useState(false);

  React.useEffect(() => {
    if (!cooldownUntil) {
      setCooldownRemaining(0);
      return;
    }

    const updateCountdown = () => {
      const diffSec = Math.ceil((cooldownUntil - Date.now()) / 1000);
      if (diffSec <= 0) {
        setCooldownUntil(null);
        setCooldownRemaining(0);
        setFailedAttempts(0);
        setErrorMsg(null);
      } else {
        setCooldownRemaining(diffSec);
      }
    };

    updateCountdown();
    const timer = window.setInterval(updateCountdown, 500);
    return () => window.clearInterval(timer);
  }, [cooldownUntil]);

  const registerFailure = React.useCallback(
    (message = 'PIN salah. Silakan coba lagi.') => {
      const nextAttempts = failedAttempts + 1;
      setPin('');
      if (nextAttempts >= MAX_ATTEMPTS) {
        setFailedAttempts(nextAttempts);
        setCooldownUntil(Date.now() + COOLDOWN_SECONDS * 1000);
        setErrorMsg(
          `Terlalu banyak percobaan gagal. Tunggu ${COOLDOWN_SECONDS} detik sebelum mencoba lagi.`
        );
      } else {
        setFailedAttempts(nextAttempts);
        setErrorMsg(message);
      }
    },
    [failedAttempts]
  );

  const attemptVerify = React.useCallback(
    async (candidate: string, failOnMismatch: boolean) => {
      if (checking || cooldownRemaining > 0) return;
      if (candidate.length < MIN_PIN_LENGTH) {
        if (failOnMismatch) {
          setErrorMsg('Masukkan minimal 4 digit PIN.');
        }
        return;
      }

      setChecking(true);
      const res = await verifyAppPin(candidate);
      setChecking(false);

      if (!res.ok) {
        setErrorMsg(res.error.message);
        setPin('');
        return;
      }

      if (res.data.valid) {
        setPin('');
        setErrorMsg(null);
        setFailedAttempts(0);
        onUnlocked();
        return;
      }

      if (failOnMismatch) {
        registerFailure();
      }
    },
    [checking, cooldownRemaining, onUnlocked, registerFailure]
  );

  const handleAppendDigit = React.useCallback(
    (digit: string) => {
      if (checking || cooldownRemaining > 0 || pin.length >= MAX_PIN_LENGTH) return;
      const nextPin = `${pin}${digit}`;
      setPin(nextPin);
      setErrorMsg(null);

      if (nextPin.length >= MIN_PIN_LENGTH) {
        void attemptVerify(nextPin, nextPin.length === MAX_PIN_LENGTH);
      }
    },
    [attemptVerify, checking, cooldownRemaining, pin]
  );

  const handleBackspace = React.useCallback(() => {
    if (checking || cooldownRemaining > 0) return;
    setPin((prev) => prev.slice(0, -1));
    setErrorMsg(null);
  }, [checking, cooldownRemaining]);

  const handleClear = React.useCallback(() => {
    if (checking || cooldownRemaining > 0) return;
    setPin('');
    setErrorMsg(null);
  }, [checking, cooldownRemaining]);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (forgotOpen || checking || cooldownRemaining > 0) return;
      if (/^\d$/.test(e.key)) {
        e.preventDefault();
        handleAppendDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleClear();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        void attemptVerify(pin, true);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    attemptVerify,
    checking,
    cooldownRemaining,
    forgotOpen,
    handleAppendDigit,
    handleBackspace,
    handleClear,
    pin,
  ]);

  const handleResetForgotPin = async () => {
    setResetting(true);
    const res = await factoryResetDatabase('HAPUS', {
      reseedDefaultCategories: true,
    });
    setResetting(false);
    if (!res.ok) {
      setErrorMsg(res.error.message);
      return;
    }
    setForgotOpen(false);
    onUnlocked();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Kunci Aplikasi Finora"
      className="no-print fixed inset-0 z-[100] bg-[var(--bg-canvas)]/95 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="w-full max-w-sm rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--overlay-shadow)] p-6 sm:p-7 space-y-6">
        {/* Branding & Title */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center relative">
            <FinoraLogo size={48} />
            <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-[var(--accent-primary)] text-[var(--accent-foreground)] flex items-center justify-center border-2 border-[var(--bg-surface)]">
              <Lock className="w-3 h-3" aria-hidden="true" />
            </span>
          </div>
          <h1 className="text-xl font-bold text-[var(--text-primary)]">Finora Terkunci</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Masukkan PIN lokal (4–6 digit) untuk membuka catatan keuangan Anda.
          </p>
        </div>

        {/* 6-slot PIN indicator */}
        <div className="space-y-3">
          <div
            className="flex items-center justify-center gap-3"
            aria-label={`${pin.length} digit PIN dimasukkan`}
          >
            {Array.from({ length: MAX_PIN_LENGTH }).map((_, idx) => {
              const filled = idx < pin.length;
              return (
                <span
                  key={idx}
                  className={cn(
                    'w-3.5 h-3.5 rounded-full border transition-all duration-150',
                    filled
                      ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] scale-110'
                      : 'bg-[var(--bg-elevated)] border-[var(--border-control)]'
                  )}
                />
              );
            })}
          </div>

          {errorMsg ? (
            <div
              role="alert"
              className="rounded-xl bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-center text-[var(--status-danger-text)] flex items-center justify-center gap-1.5"
            >
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              <span>
                {cooldownRemaining > 0
                  ? `Tunggu ${cooldownRemaining} detik sebelum mencoba lagi.`
                  : errorMsg}
              </span>
            </div>
          ) : (
            <p className="text-[11px] text-center text-[var(--text-muted)]">
              {pin.length >= MIN_PIN_LENGTH
                ? 'Tekan Buka Kunci atau lanjutkan hingga 6 digit'
                : 'Ketik angka di keyboard atau ketuk keypad di bawah'}
            </p>
          )}
        </div>

        {/* Numeric Keypad */}
        <div className="grid grid-cols-3 gap-2.5">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              disabled={checking || cooldownRemaining > 0}
              onClick={() => handleAppendDigit(digit)}
              className="h-13 rounded-2xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-lg font-bold text-[var(--text-primary)] tabular-nums transition-colors active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              {digit}
            </button>
          ))}

          <button
            type="button"
            disabled={checking || cooldownRemaining > 0 || pin.length === 0}
            onClick={handleClear}
            className="h-13 rounded-2xl bg-[var(--bg-canvas)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-secondary)] transition-colors active:scale-95 disabled:opacity-40 cursor-pointer"
          >
            Hapus
          </button>

          <button
            type="button"
            disabled={checking || cooldownRemaining > 0}
            onClick={() => handleAppendDigit('0')}
            className="h-13 rounded-2xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-lg font-bold text-[var(--text-primary)] tabular-nums transition-colors active:scale-95 disabled:opacity-50 cursor-pointer"
          >
            0
          </button>

          <button
            type="button"
            aria-label="Hapus 1 digit"
            disabled={checking || cooldownRemaining > 0 || pin.length === 0}
            onClick={handleBackspace}
            className="h-13 rounded-2xl bg-[var(--bg-canvas)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-secondary)] transition-colors active:scale-95 disabled:opacity-40 cursor-pointer"
          >
            <Delete className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-2.5">
          <Button
            className="w-full"
            disabled={checking || cooldownRemaining > 0 || pin.length < MIN_PIN_LENGTH}
            onClick={() => void attemptVerify(pin, true)}
          >
            {checking ? 'Memverifikasi...' : 'Buka Kunci'}
          </Button>

          <div className="text-center">
            <button
              type="button"
              onClick={() => setForgotOpen(true)}
              className="text-xs text-[var(--text-secondary)] hover:text-[var(--status-danger-text)] underline-offset-4 hover:underline cursor-pointer"
            >
              Lupa PIN?
            </button>
          </div>
        </div>
      </div>

      <TypedConfirmDialog
        open={forgotOpen}
        onOpenChange={setForgotOpen}
        title="Lupa PIN? Reset Data Lokal"
        description="Karena Finora 100% lokal tanpa server atau akun cloud, PIN yang terlupa tidak dapat dipulihkan lewat email. Anda dapat menghapus data lokal agar aplikasi dapat digunakan kembali dari awal (jika punya Backup JSON, Anda bisa memulihkannya setelah reset)."
        requiredKeyword="HAPUS"
        confirmLabel="Reset & Buka Finora"
        loading={resetting}
        onConfirm={handleResetForgotPin}
      />
    </div>
  );
}
