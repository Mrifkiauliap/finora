import Link from 'next/link';
import { FinoraLogo } from '@/components/shared/FinoraLogo';

export function PublicFooter() {
  return (
    <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 pb-10 border-b border-[var(--border-subtle)]">
          <div className="lg:col-span-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <FinoraLogo size={32} className="rounded-lg" />
              <span className="text-base font-bold tracking-tight text-[var(--text-primary)]">
                Finora
              </span>
            </div>
            <p className="text-sm leading-relaxed text-[var(--text-secondary)] max-w-md">
              Buku kas dan perencana keuangan pribadi berbasis penyimpanan lokal. Seluruh catatan
              transaksi, anggaran, dan target tabungan tetap berada di browser perangkat Anda
              tanpa registrasi akun maupun pelacak analitik.
            </p>
            <dl className="grid grid-cols-3 gap-3 pt-2 max-w-md border-t border-[var(--border-subtle)] text-xs">
              <div>
                <dt className="text-[var(--text-secondary)]">Penyimpanan</dt>
                <dd className="font-semibold text-[var(--text-primary)] mt-0.5">IndexedDB Lokal</dd>
              </div>
              <div>
                <dt className="text-[var(--text-secondary)]">Presisi</dt>
                <dd className="font-semibold text-[var(--text-primary)] tabular-nums mt-0.5">
                  Integer IDR
                </dd>
              </div>
              <div>
                <dt className="text-[var(--text-secondary)]">Cadangan</dt>
                <dd className="font-semibold text-[var(--text-primary)] tabular-nums mt-0.5">
                  AES-256-GCM
                </dd>
              </div>
            </dl>
          </div>

          <div className="lg:col-span-6 grid grid-cols-2 gap-8 lg:pl-8 lg:border-l lg:border-[var(--border-subtle)]">
            <div className="space-y-3">
              <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                Ruang Kerja Aplikasi
              </h3>
              <ul className="space-y-2 text-sm text-[var(--text-secondary)]">
                <li>
                  <Link
                    href="/app"
                    className="inline-flex items-center min-h-11 sm:min-h-9 hover:text-[var(--text-primary)] transition-colors"
                  >
                    Open My Finance
                  </Link>
                </li>
                <li>
                  <Link
                    href="/app/transactions/import"
                    className="inline-flex items-center min-h-11 sm:min-h-9 hover:text-[var(--text-primary)] transition-colors"
                  >
                    Impor Mutasi CSV
                  </Link>
                </li>
                <li>
                  <Link
                    href="/app/settings/backup"
                    className="inline-flex items-center min-h-11 sm:min-h-9 hover:text-[var(--text-primary)] transition-colors"
                  >
                    Backup &amp; Restore JSON
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                Dokumentasi Publik
              </h3>
              <ul className="space-y-2 text-sm text-[var(--text-secondary)]">
                <li>
                  <Link
                    href="/features"
                    className="inline-flex items-center min-h-11 sm:min-h-9 hover:text-[var(--text-primary)] transition-colors"
                  >
                    Rincian Fitur
                  </Link>
                </li>
                <li>
                  <Link
                    href="/about"
                    className="inline-flex items-center min-h-11 sm:min-h-9 hover:text-[var(--text-primary)] transition-colors"
                  >
                    Tentang Finora
                  </Link>
                </li>
                <li>
                  <Link
                    href="/privacy"
                    className="inline-flex items-center min-h-11 sm:min-h-9 hover:text-[var(--text-primary)] transition-colors"
                  >
                    Kebijakan Privasi
                  </Link>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
          <p>© {new Date().getFullYear()} Finora. Your Money, Your Control.</p>
          <p className="font-mono text-[var(--text-secondary)]">
            0 Server Akun · 0 Pelacak · Rupiah (IDR)
          </p>
        </div>
      </div>
    </footer>
  );
}
