'use client';

import * as React from 'react';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { cn } from '@/lib/cn';

const idrFormatter = new Intl.NumberFormat('id-ID');

function formatIdr(amount: number): string {
  return `Rp ${idrFormatter.format(Math.round(amount))}`;
}

const INCOME_PRESETS = [
  { label: 'Rp 5 jt', value: 5_000_000 },
  { label: 'Rp 8,5 jt', value: 8_500_000 },
  { label: 'Rp 15 jt', value: 15_000_000 },
  { label: 'Rp 25 jt', value: 25_000_000 },
] as const;

type PreviewTab = 'ledger' | 'simulator';

/**
 * Pratinjau buku kas ilustrasi dan kalkulator alokasi 50/30/20 interaktif
 * tanpa ketergantungan IndexedDB pada rute publik.
 */
export function DashboardPreviewMockup() {
  const [activeTab, setActiveTab] = React.useState<PreviewTab>('ledger');
  const [monthlyIncome, setMonthlyIncome] = React.useState<number>(8_500_000);
  const [emergencyMonths, setEmergencyMonths] = React.useState<3 | 6>(6);

  const ledgerTabRef = React.useRef<HTMLButtonElement>(null);
  const simulatorTabRef = React.useRef<HTMLButtonElement>(null);

  const needsAmount = Math.round(monthlyIncome * 0.5);
  const flexibleAmount = Math.round(monthlyIncome * 0.3);
  const savingsAmount = monthlyIncome - needsAmount - flexibleAmount;
  const dailySafeAllowance = Math.floor(flexibleAmount / 30);
  const emergencyTarget = needsAmount * emergencyMonths;

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const next: PreviewTab = activeTab === 'ledger' ? 'simulator' : 'ledger';
      setActiveTab(next);
      if (next === 'ledger') {
        ledgerTabRef.current?.focus();
      } else {
        simulatorTabRef.current?.focus();
      }
    }
  };

  return (
    <div className="mx-auto w-full max-w-[560px]">
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden shadow-[var(--card-shadow)]">
        {/* Top Ledger Header & Mode Switcher */}
        <div className="px-5 py-3.5 bg-[var(--bg-elevated)]/60 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-mono font-semibold text-[var(--text-primary)]">
              FINORA LEDGER
            </span>
            <span className="text-[var(--text-muted)]" aria-hidden="true">
              /
            </span>
            <span className="text-[var(--text-secondary)]">Pratinjau Ilustrasi</span>
          </div>

          <div
            role="tablist"
            aria-label="Mode pratinjau buku kas"
            onKeyDown={handleTabKeyDown}
            className="inline-flex rounded-[10px] bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-1"
          >
            <button
              ref={ledgerTabRef}
              id="preview-tab-ledger"
              type="button"
              role="tab"
              aria-selected={activeTab === 'ledger'}
              aria-controls="preview-panel-ledger"
              tabIndex={activeTab === 'ledger' ? 0 : -1}
              onClick={() => setActiveTab('ledger')}
              className={cn(
                'min-h-11 px-3.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer',
                activeTab === 'ledger'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              Buku Kas
            </button>
            <button
              ref={simulatorTabRef}
              id="preview-tab-simulator"
              type="button"
              role="tab"
              aria-selected={activeTab === 'simulator'}
              aria-controls="preview-panel-simulator"
              tabIndex={activeTab === 'simulator' ? 0 : -1}
              onClick={() => setActiveTab('simulator')}
              className={cn(
                'min-h-11 px-3.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer',
                activeTab === 'simulator'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              Simulasi 50/30/20
            </button>
          </div>
        </div>

        {activeTab === 'ledger' ? (
          <div
            id="preview-panel-ledger"
            role="tabpanel"
            aria-labelledby="preview-tab-ledger"
            className="divide-y divide-[var(--border-subtle)]"
          >
            {/* Primary Focal Metric: Saldo Tersedia vs Teralokasi */}
            <div className="p-5 sm:p-6 space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-xs font-medium text-[var(--text-secondary)]">
                  Saldo Tersedia (Bebas Pakai)
                </p>
                <span className="font-mono text-xs tabular-nums text-[var(--status-success)] font-semibold">
                  Rasio tabungan 20,0%
                </span>
              </div>
              <p className="text-2xl sm:text-3xl font-bold tracking-tight tabular-nums text-[var(--text-primary)]">
                Rp 14.260.000
              </p>
              <div className="pt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--text-secondary)] tabular-nums">
                <span>
                  Saldo Bersih:{' '}
                  <strong className="font-semibold text-[var(--text-primary)]">
                    Rp 19.260.000
                  </strong>
                </span>
                <span className="text-[var(--text-muted)]" aria-hidden="true">
                  ·
                </span>
                <span>
                  Disisihkan ke Target:{' '}
                  <strong className="font-semibold text-[var(--text-primary)]">
                    Rp 5.000.000
                  </strong>
                </span>
              </div>
            </div>

            {/* Monthly Cashflow Pair */}
            <div className="grid grid-cols-2 divide-x divide-[var(--border-subtle)] bg-[var(--bg-canvas)]/50">
              <div className="p-4 sm:px-6">
                <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                  <span>Pemasukan</span>
                  <ArrowDownLeft
                    className="w-3.5 h-3.5 text-[var(--status-success)]"
                    aria-hidden="true"
                  />
                </div>
                <p className="mt-1 text-base sm:text-lg font-bold tabular-nums text-[var(--status-success)]">
                  +Rp 8.500.000
                </p>
              </div>
              <div className="p-4 sm:px-6">
                <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                  <span>Pengeluaran</span>
                  <ArrowUpRight
                    className="w-3.5 h-3.5 text-[var(--status-danger-text)]"
                    aria-hidden="true"
                  />
                </div>
                <p className="mt-1 text-base sm:text-lg font-bold tabular-nums text-[var(--status-danger-text)]">
                  -Rp 3.240.000
                </p>
              </div>
            </div>

            {/* Budget Utilization Bar */}
            <div className="px-5 sm:px-6 py-4 space-y-2">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="font-medium text-[var(--text-primary)]">
                  Anggaran Makanan &amp; Minuman
                </span>
                <span className="tabular-nums text-[var(--text-secondary)]">
                  <strong className="font-semibold text-[var(--text-primary)]">
                    Rp 1.280.000
                  </strong>{' '}
                  / Rp 2.000.000 (64%)
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                <div className="h-full w-[64%] rounded-full bg-[var(--accent-graphic)]" />
              </div>
            </div>

            {/* Structured Ledger Entries */}
            <div className="px-5 sm:px-6 py-4 space-y-2.5">
              <p className="text-xs font-medium text-[var(--text-secondary)]">
                Mutasi Terakhir
              </p>
              <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] text-xs">
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-[var(--text-primary)] truncate">
                      Makan Siang Harian
                    </p>
                    <p className="text-[var(--text-secondary)] mt-0.5">
                      Hari Ini · QRIS · Bank Jago
                    </p>
                  </div>
                  <span className="font-semibold tabular-nums text-[var(--status-danger-text)] shrink-0">
                    -Rp 38.000
                  </span>
                </div>

                <div className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-[var(--text-primary)] truncate">
                      Proyek Desain Antarmuka
                    </p>
                    <p className="text-[var(--text-secondary)] mt-0.5">
                      Kemarin · Transfer · BCA
                    </p>
                  </div>
                  <span className="font-semibold tabular-nums text-[var(--status-success)] shrink-0">
                    +Rp 2.500.000
                  </span>
                </div>

                <div className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-[var(--text-primary)] truncate">
                      Alokasi Dana Darurat
                    </p>
                    <p className="text-[var(--text-secondary)] mt-0.5">
                      Target Tabungan · Tidak dihitung pengeluaran
                    </p>
                  </div>
                  <span className="font-semibold tabular-nums text-[var(--accent-primary)] shrink-0">
                    Rp 1.000.000
                  </span>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div
            id="preview-panel-simulator"
            role="tabpanel"
            aria-labelledby="preview-tab-simulator"
            className="p-5 sm:p-6 space-y-5"
          >
            <div className="space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <label
                  htmlFor="finora-income-simulator"
                  className="text-xs font-medium text-[var(--text-secondary)]"
                >
                  Pemasukan Bulanan Bersih
                </label>
                <span className="text-lg sm:text-xl font-bold tabular-nums text-[var(--text-primary)]">
                  {formatIdr(monthlyIncome)}
                </span>
              </div>

              <input
                id="finora-income-simulator"
                type="range"
                min={2_000_000}
                max={30_000_000}
                step={500_000}
                value={monthlyIncome}
                onChange={(e) => setMonthlyIncome(Number(e.target.value))}
                className="w-full h-2 rounded-lg bg-[var(--bg-elevated)] accent-[var(--accent-primary)] cursor-pointer"
              />

              <div className="grid grid-cols-4 gap-2">
                {INCOME_PRESETS.map((preset) => {
                  const selected = monthlyIncome === preset.value;
                  return (
                    <button
                      key={preset.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setMonthlyIncome(preset.value)}
                      className={cn(
                        'min-h-11 px-2 rounded-lg border text-xs font-semibold tabular-nums transition-colors cursor-pointer',
                        selected
                          ? 'bg-[var(--bg-elevated)] border-[var(--accent-primary)] text-[var(--accent-primary)]'
                          : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      )}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs">
              <div className="p-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-[var(--text-primary)]">
                    50% Kebutuhan Pokok &amp; Tagihan
                  </p>
                  <p className="text-[var(--text-secondary)] mt-0.5">
                    Tempat tinggal, makan harian, transportasi, utilitas
                  </p>
                </div>
                <span className="font-bold tabular-nums text-sm text-[var(--text-primary)] shrink-0">
                  {formatIdr(needsAmount)}
                </span>
              </div>

              <div className="p-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-[var(--text-primary)]">
                    30% Ruang Belanja Fleksibel
                  </p>
                  <p className="text-[var(--text-secondary)] mt-0.5 tabular-nums">
                    Estimasi Safe-to-Spend: {formatIdr(dailySafeAllowance)} / hari
                  </p>
                </div>
                <span className="font-bold tabular-nums text-sm text-[var(--text-primary)] shrink-0">
                  {formatIdr(flexibleAmount)}
                </span>
              </div>

              <div className="p-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-[var(--accent-primary)]">
                    20% Alokasi Tabungan &amp; Target
                  </p>
                  <p className="text-[var(--text-secondary)] mt-0.5">
                    Disisihkan ke Target Keuangan tanpa dicatat sebagai biaya
                  </p>
                </div>
                <span className="font-bold tabular-nums text-sm text-[var(--accent-primary)] shrink-0">
                  {formatIdr(savingsAmount)}
                </span>
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5">
                <p className="text-[var(--text-secondary)]">
                  Acuan Dana Darurat ({emergencyMonths}x kebutuhan pokok)
                </p>
                <p className="text-sm font-bold tabular-nums text-[var(--text-primary)]">
                  {formatIdr(emergencyTarget)}
                </p>
              </div>
              <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5">
                {([3, 6] as const).map((months) => (
                  <button
                    key={months}
                    type="button"
                    aria-pressed={emergencyMonths === months}
                    onClick={() => setEmergencyMonths(months)}
                    className={cn(
                      'min-h-11 px-3 rounded-md text-xs font-semibold tabular-nums transition-colors cursor-pointer',
                      emergencyMonths === months
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    )}
                  >
                    {months} Bulan
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
