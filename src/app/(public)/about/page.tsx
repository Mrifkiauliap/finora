import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Tentang Finora',
  description:
    'Mengenal tujuan dan prinsip arsitektur Finora dalam menyediakan buku kas pribadi lokal yang jelas, presisi untuk Rupiah, dan menjaga penuh privasi pengguna.',
  alternates: { canonical: '/about' },
  openGraph: {
    title: 'Tentang Finora: Your Money, Your Control',
    description:
      'Buku kas keuangan pribadi berbasis penyimpanan lokal dengan kendali data sepenuhnya di tangan Anda.',
    url: '/about',
  },
};

const USER_PROFILES = [
  {
    index: '01',
    role: 'Mahasiswa & Perantau',
    detail:
      'Memantau uang saku bulanan, sewa kos rutin, dan tabungan jangka pendek secara cepat dari layar ponsel tanpa formulir pendaftaran.',
  },
  {
    index: '02',
    role: 'Karyawan Bulanan',
    detail:
      'Membagi alokasi gaji ke pos kebutuhan pokok, anggaran makan harian, tagihan berulang, dan progres dana darurat yang terpisah dari biaya.',
  },
  {
    index: '03',
    role: 'Pekerja Lepas (Freelancer)',
    detail:
      'Mencatat pemasukan proyek yang tidak tetap lintas rekening, menguji proyeksi kas 30/90 hari, dan mengekspor laporan mandiri.',
  },
  {
    index: '04',
    role: 'Pengguna Peduli Privasi',
    detail:
      'Menginginkan ruang kerja keuangan modern yang tidak meminta alamat email, tidak memasang pelacak iklan, dan tidak mengunggah mutasi ke cloud.',
  },
] as const;

const PRODUCT_COMMITMENTS = [
  {
    code: '01',
    title: 'Tanpa akun & tanpa pelacakan',
    description:
      'Aplikasi langsung dapat digunakan tanpa membuat akun, tanpa login, dan tanpa skrip analitik pihak ketiga.',
  },
  {
    code: '02',
    title: 'Penyimpanan lokal di perangkat sendiri',
    description:
      'Seluruh riwayat transaksi, anggaran, dan target disimpan di IndexedDB browser pada perangkat yang Anda pakai.',
  },
  {
    code: '03',
    title: 'Tetap berfungsi saat offline',
    description:
      'Arsitektur PWA memungkinkan pencatatan harian dan pemeriksaan sisa anggaran tetap berjalan walau koneksi terputus.',
  },
  {
    code: '04',
    title: 'Portabilitas & Live Sync E2E',
    description:
      'Sinkronkan HP dan laptop secara real-time lewat Live Sync 1-klik terenkripsi AES-256-GCM, pindai struk OCR lokal, atau unduh cadangan JSON & CSV kapan saja.',
  },
  {
    code: '05',
    title: 'Presisi perhitungan Rupiah',
    description:
      'Seluruh nominal dihitung sebagai integer Rupiah bulat dan memisahkan alokasi tabungan dari pengeluaran riil.',
  },
  {
    code: '06',
    title: 'Nyaman di ponsel maupun desktop',
    description:
      'Navigasi bawah satu tangan di layar ponsel berpadu dengan pintasan papan ketik lengkap saat dibuka di komputer.',
  },
] as const;

export default function AboutPage() {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-14">
      <header className="max-w-3xl space-y-4 pb-10 border-b border-[var(--border-subtle)]">
        <p className="text-xs font-mono text-[var(--text-secondary)]">
          Finora · Tentang &amp; Prinsip Produk
        </p>
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight leading-tight text-[var(--text-primary)]">
          Catatan keuangan pribadi seharusnya tetap menjadi milik Anda sendiri.
        </h1>
        <p className="text-base leading-relaxed text-[var(--text-secondary)]">
          Finora (<strong className="font-semibold text-[var(--text-primary)]">Your Money, Your Control</strong>)
          berangkat dari kebutuhan sederhana: untuk mencatat makan siang, alokasi gaji bulanan, atau
          target dana darurat, Anda tidak perlu menyerahkan riwayat transaksi pribadi ke server
          pihak lain.
        </p>
      </header>

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-4 space-y-2">
          <p className="font-mono text-xs text-[var(--text-secondary)]">01 / Konteks Pengguna</p>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Untuk siapa Finora dirancang?
          </h2>
          <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
            Dibuat bagi siapa pun yang membutuhkan buku kas Rupiah harian yang rapi tanpa kerumitan
            administrasi akun.
          </p>
        </div>

        <div className="lg:col-span-8 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden grid grid-cols-1 sm:grid-cols-2 divide-y divide-[var(--border-subtle)]">
          {USER_PROFILES.map((profile, idx) => (
            <div
              key={profile.index}
              className={`p-5 sm:p-6 space-y-2 ${
                idx % 2 === 1 ? 'sm:border-l sm:border-[var(--border-subtle)]' : ''
              } ${idx < 2 ? 'sm:border-b sm:border-[var(--border-subtle)]' : ''}`}
            >
              <span className="font-mono text-xs font-semibold tabular-nums text-[var(--accent-primary)]">
                {profile.index}
              </span>
              <h3 className="text-base font-semibold text-[var(--text-primary)]">{profile.role}</h3>
              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                {profile.detail}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start pt-10 border-t border-[var(--border-subtle)]">
        <div className="lg:col-span-4 space-y-2">
          <p className="font-mono text-xs text-[var(--text-secondary)]">02 / Komitmen Teknis</p>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Enam prinsip buku kas Finora
          </h2>
          <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
            Setiap keputusan desain dan penyimpanan diukur dari kejelasan angka serta kedaulatan
            data pengguna.
          </p>
        </div>

        <ol className="lg:col-span-8 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)] overflow-hidden">
          {PRODUCT_COMMITMENTS.map((item) => (
            <li
              key={item.code}
              className="p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-baseline"
            >
              <div className="sm:col-span-5 flex items-baseline gap-3">
                <span className="font-mono text-xs font-semibold tabular-nums text-[var(--accent-primary)] shrink-0">
                  {item.code}
                </span>
                <h3 className="text-sm sm:text-base font-semibold text-[var(--text-primary)]">
                  {item.title}
                </h3>
              </div>
              <p className="sm:col-span-7 text-sm leading-relaxed text-[var(--text-secondary)]">
                {item.description}
              </p>
            </li>
          ))}
        </ol>
      </section>

      <div className="pt-6 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-3">
        <Link
          href="/app"
          className="inline-flex items-center gap-2 min-h-11 px-6 rounded-[10px] bg-[var(--accent-primary)] text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)] font-semibold text-sm transition-colors"
        >
          <span>Open My Finance</span>
          <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
        </Link>
        <Link
          href="/privacy"
          className="inline-flex items-center min-h-11 px-5 rounded-[10px] bg-[var(--bg-surface)] border border-[var(--border-control)] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors"
        >
          Baca Kebijakan Privasi
        </Link>
      </div>
    </div>
  );
}
