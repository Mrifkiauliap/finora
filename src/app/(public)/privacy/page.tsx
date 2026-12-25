import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Kebijakan Privasi',
  description:
    'Komitmen privasi Finora: data keuangan disimpan langsung di perangkat Anda sendiri tanpa akun, tanpa pelacakan, serta panduan menjaga cadangan data secara berkala.',
  alternates: { canonical: '/privacy' },
  openGraph: {
    title: 'Kebijakan Privasi Finora',
    description:
      'Seluruh catatan keuangan Anda tersimpan lokal di browser perangkat Anda tanpa akun cloud maupun pelacak analitik.',
    url: '/privacy',
  },
};

export default function PrivacyPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-10">
      <header className="space-y-4 pb-8 border-b border-[var(--border-subtle)]">
        <p className="text-xs font-mono text-[var(--text-secondary)]">
          Finora · Kebijakan Privasi &amp; Penyimpanan Lokal
        </p>
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight leading-tight text-[var(--text-primary)]">
          Kepemilikan data penuh di perangkat Anda sendiri.
        </h1>
        <p className="text-base leading-relaxed text-[var(--text-secondary)]">
          Finora dirancang agar catatan finansial pribadi tetap berada di bawah kendali Anda. Kami
          tidak menyediakan akun cloud dan tidak mengoperasikan server database pengguna, sehingga
          kami tidak mengumpulkan, membaca, atau menyimpan riwayat transaksi Anda.
        </p>
      </header>

      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] overflow-hidden text-sm leading-relaxed text-[var(--text-secondary)]">
        <section className="p-6 sm:p-8 grid grid-cols-1 sm:grid-cols-12 gap-3 sm:gap-6">
          <div className="sm:col-span-4 space-y-1">
            <span className="font-mono text-xs font-semibold tabular-nums text-[var(--accent-primary)]">
              Pasal 01
            </span>
            <h2 className="text-base sm:text-lg font-semibold text-[var(--text-primary)]">
              Penyimpanan Lokal di Perangkat
            </h2>
          </div>
          <div className="sm:col-span-8 space-y-2">
            <p>
              Seluruh transaksi, saldo akun, kategori, anggaran bulanan, target tabungan, jadwal
              berulang, catatan utang/piutang, serta preferensi tampilan disimpan secara lokal di
              IndexedDB pada browser perangkat yang sedang Anda gunakan.
            </p>
          </div>
        </section>

        <section className="p-6 sm:p-8 grid grid-cols-1 sm:grid-cols-12 gap-3 sm:gap-6">
          <div className="sm:col-span-4 space-y-1">
            <span className="font-mono text-xs font-semibold tabular-nums text-[var(--accent-primary)]">
              Pasal 02
            </span>
            <h2 className="text-base sm:text-lg font-semibold text-[var(--text-primary)]">
              Tanpa Akun, Server Data, dan Pelacak
            </h2>
          </div>
          <div className="sm:col-span-8 space-y-2">
            <p>
              Finora tidak meminta pembuatan akun, tidak mengirim mutasi keuangan ke server
              eksternal, dan tidak memasang skrip analitik, telemetri, maupun cookie pelacak iklan.
              Pada mode PWA offline, Service Worker hanya menyimpan aset antarmuka aplikasi dan
              tidak pernah menyalin data transaksi ke CacheStorage.
            </p>
          </div>
        </section>

        <section className="p-6 sm:p-8 grid grid-cols-1 sm:grid-cols-12 gap-3 sm:gap-6">
          <div className="sm:col-span-4 space-y-1">
            <span className="font-mono text-xs font-semibold tabular-nums text-[var(--accent-primary)]">
              Pasal 03
            </span>
            <h2 className="text-base sm:text-lg font-semibold text-[var(--text-primary)]">
              Sifat Penyimpanan Browser &amp; Backup
            </h2>
          </div>
          <div className="sm:col-span-8">
            <ul className="space-y-3">
              <li className="flex items-baseline gap-2.5">
                <span
                  aria-hidden="true"
                  className="font-mono text-xs text-[var(--accent-primary)] shrink-0"
                >
                  01
                </span>
                <span>
                  Penyimpanan browser terikat pada perangkat dan profil browser yang sedang dipakai.
                  Untuk menyinkronkan data antar ponsel dan laptop tanpa database cloud, gunakan{' '}
                  <strong className="font-semibold text-[var(--text-primary)]">
                    Live Sync Otomatis (Terenkripsi E2E)
                  </strong>{' '}
                  yang mengenkripsi setiap paket data dengan AES-256-GCM sebelum meninggalkan browser
                  dan meneruskannya lewat saluran WebSocket sementara (tanpa penyimpanan/retain,
                  topik ter-hash SHA-256, dan server perantara tidak pernah menerima Kode Sesi
                  maupun isi transaksi Anda), atau gunakan{' '}
                  <strong className="font-semibold text-[var(--text-primary)]">
                    Transfer Manual Offline (QR 2 Arah)
                  </strong>{' '}
                  serta berkas{' '}
                  <strong className="font-semibold text-[var(--text-primary)]">
                    Backup &amp; Restore
                  </strong>
                  .
                </span>
              </li>
              <li className="flex items-baseline gap-2.5">
                <span
                  aria-hidden="true"
                  className="font-mono text-xs text-[var(--accent-primary)] shrink-0"
                >
                  02
                </span>
                <span>
                  Saat mengunduh berkas cadangan, aktifkan opsi{' '}
                  <strong className="font-semibold text-[var(--text-primary)]">
                    Enkripsi Kata Sandi (AES-256-GCM)
                  </strong>{' '}
                  agar berkas tersimpan dalam format terenkripsi (
                  <code className="font-mono text-xs text-[var(--text-primary)]">.enc.json</code>).
                  Tanpa kata sandi, berkas cadangan JSON bersifat teks biasa sehingga wajib disimpan
                  di ruang penyimpanan pribadi yang aman.
                </span>
              </li>
              <li className="flex items-baseline gap-2.5">
                <span
                  aria-hidden="true"
                  className="font-mono text-xs text-[var(--accent-primary)] shrink-0"
                >
                  03
                </span>
                <span>
                  Membuka aplikasi di jendela penyamaran (Incognito/Private) atau menghapus data
                  situs pada pengaturan browser akan menghapus catatan lokal yang belum dicadangkan.
                  Simpan cadangan berkala untuk mencegah kehilangan data.
                </span>
              </li>
            </ul>
          </div>
        </section>

        <section className="p-6 sm:p-8 grid grid-cols-1 sm:grid-cols-12 gap-3 sm:gap-6">
          <div className="sm:col-span-4 space-y-1">
            <span className="font-mono text-xs font-semibold tabular-nums text-[var(--accent-primary)]">
              Pasal 04
            </span>
            <h2 className="text-base sm:text-lg font-semibold text-[var(--text-primary)]">
              Kunci PIN, Privasi Layar &amp; Hapus Data
            </h2>
          </div>
          <div className="sm:col-span-8 space-y-2">
            <p>
              Pada perangkat yang digunakan bersama orang lain, Anda dapat mengaktifkan{' '}
              <strong className="font-semibold text-[var(--text-primary)]">Kunci PIN Lokal</strong>{' '}
              (4 sampai 6 digit dengan penguncian otomatis saat idle), menyamarkan seluruh nominal
              saldo lewat tombol mata di bilah atas aplikasi, menghapus riwayat transaksi saja tanpa
              menghapus konfigurasi lainnya, atau menghapus seluruh data lokal secara permanen kapan
              saja melalui menu{' '}
              <strong className="font-semibold text-[var(--text-primary)]">Pengaturan</strong>.
            </p>
          </div>
        </section>
      </div>

      <div className="pt-2 flex flex-wrap items-center gap-3">
        <Link
          href="/app"
          className="inline-flex items-center gap-2 min-h-11 px-6 rounded-[10px] bg-[var(--accent-primary)] text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)] font-semibold text-sm transition-colors"
        >
          <span>Open My Finance</span>
          <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
        </Link>
        <Link
          href="/app/settings/backup"
          className="inline-flex items-center min-h-11 px-5 rounded-[10px] bg-[var(--bg-surface)] border border-[var(--border-control)] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors"
        >
          Buka Menu Backup &amp; Restore
        </Link>
      </div>
    </div>
  );
}
