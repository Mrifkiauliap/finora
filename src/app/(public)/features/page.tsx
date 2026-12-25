import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Fitur Lengkap',
  description:
    'Rincian seluruh modul Finora: Multi-Akun & rekonsiliasi saldo, Safe-to-Spend, Skor Kesehatan 5 Pilar, Forecast 7/30/90 hari, Utang & Piutang, Impor CSV, Pencarian Global Ctrl+K, serta Backup AES-256-GCM.',
  alternates: { canonical: '/features' },
  openGraph: {
    title: 'Fitur Lengkap Finora',
    description:
      'Direktori modul pengelolaan keuangan pribadi berbasis penyimpanan lokal di perangkat Anda.',
    url: '/features',
  },
};

interface LedgerFeatureModule {
  code: string;
  routeHint: string;
  title: string;
  summary: string;
  specs: readonly string[];
}

interface LedgerFeatureGroup {
  id: string;
  index: string;
  heading: string;
  brief: string;
  modules: readonly LedgerFeatureModule[];
}

const FEATURE_GROUPS: readonly LedgerFeatureGroup[] = [
  {
    id: 'pencatatan-kas',
    index: '01',
    heading: 'Pencatatan & Kas Harian',
    brief:
      'Fondasi buku kas untuk mencatat saldo lintas rekening, merapikan mutasi dalam jumlah banyak, dan mengotomatiskan jadwal pembayaran rutin.',
    modules: [
      {
        code: '01.1',
        routeHint: '/app/accounts',
        title: 'Multi-Akun, Transfer Antar-Rekening & Rekonsiliasi',
        summary:
          'Pisahkan saldo rekening Bank (BCA, BSI, Bank Jago, Mandiri), E-Wallet (GoPay, Dana), Tunai, hingga Investasi beserta riwayat mutasi masing-masing.',
        specs: [
          'Transfer saldo antar-akun dengan pencatatan biaya admin terpisah agar total pengeluaran inti tetap akurat.',
          'Fitur Sesuaikan Saldo (rekonsiliasi) saat saldo nyata di dompet berbeda dengan catatan.',
          'Keypad kalkulator nominal (+, -, x, /, 000) langsung pada formulir transaksi.',
        ],
      },
      {
        code: '01.2',
        routeHint: '/app/transactions · Ctrl+K',
        title: 'Pindai Struk OCR Lokal, Pencarian Global & Impor CSV',
        summary:
          'Catat belanja lebih cepat dengan pemindaian struk di perangkat sendiri dan kelola ratusan mutasi tanpa berpindah banyak halaman.',
        specs: [
          'Pindai foto struk belanja atau screenshot transfer langsung di browser dengan model OCR lokal (ONNX) tanpa unggah ke server.',
          'Pintasan Ctrl+K (atau Cmd+K) mencari transaksi, akun, target tabungan, dan catatan utang seketika.',
          'Aksi massal serta impor berkas CSV mutasi bank/e-wallet dengan deteksi pemisah otomatis dan pencegah duplikat.',
        ],
      },
      {
        code: '01.3',
        routeHint: '/app/recurring',
        title: 'Tagihan Berulang & Deteksi Kenaikan Biaya',
        summary:
          'Jadwalkan pemasukan gaji, uang kos, atau langganan harian, mingguan, bulanan, maupun tahunan secara lokal.',
        specs: [
          'Penyesuaian otomatis tanggal akhir bulan (end-of-month clamping) agar jadwal tanggal 31 tidak meleset.',
          'Pengingat tagihan jatuh tempo dalam 3 hari atau terlewat, beserta penanda lonjakan biaya >= 25%.',
          'Tombol Bayar Sekarang mencatat transaksi sekaligus memajukan tanggal eksekusi berikutnya secara atomik.',
        ],
      },
    ],
  },
  {
    id: 'wawasan-proyeksi',
    index: '02',
    heading: 'Wawasan, Anggaran & Proyeksi',
    brief:
      'Alat ukur deterministik untuk membedakan uang bebas belanja dari tabungan terikat, mengevaluasi pola konsumsi, dan memproyeksikan kas ke depan.',
    modules: [
      {
        code: '02.1',
        routeHint: '/app · /app/forecast',
        title: 'Safe-to-Spend, Skor Kesehatan 5 Pilar & Forecast',
        summary:
          'Ketahui batas belanja aman sisa bulan berjalan dan uji ketahanan saldo sebelum mengambil keputusan pengeluaran besar.',
        specs: [
          'Safe-to-Spend mengurangi Saldo Tersedia dengan tagihan rutin sisa bulan aktif lalu membaginya per hari.',
          'Skor Kesehatan Keuangan 5 pilar transparan: Arus Kas (25%), Tabungan 50/30/20 (20%), Dana Darurat (20%), Beban Utang (20%), dan Anggaran (15%).',
          'Proyeksi saldo 7, 30, dan 90 hari ke depan dilengkapi simulator skenario what-if di halaman Forecast.',
        ],
      },
      {
        code: '02.2',
        routeHint: '/app/budgets · /app/review',
        title: 'Anggaran Bulanan, Analitik Sankey & Laporan A4',
        summary:
          'Tetapkan batas belanja per kategori dan tinjau ringkasan eksekutif setiap akhir bulan.',
        specs: [
          'Ambang peringatan anggaran fleksibel (50% sampai 95%) dengan status Aman, Waspada, dan Melebihi Batas.',
          'Diagram alur kas Sankey, Kalender Heatmap pengeluaran harian, serta halaman Tinjauan Bulanan perbandingan bulan lalu.',
          'Cetak laporan rapi ukuran A4/PDF atau ekspor tabel CSV yang telah disanitasi dari formula injection.',
        ],
      },
      {
        code: '02.3',
        routeHint: '/app/goals · /app/debts',
        title: 'Target Tabungan Anti-Double-Counting & Utang/Piutang',
        summary:
          'Sisihkan dana tujuan masa depan dan catat kewajiban cicilan tanpa mencampurnya sebagai biaya konsumsi.',
        specs: [
          'Setoran maupun penarikan Target Keuangan tercatat pada alokasi khusus sehingga Saldo Bersih dan Saldo Tersedia selalu konsisten.',
          'Pencatatan Utang (kewajiban bayar) dan Piutang (tagihan masuk) lengkap dengan riwayat pembayaran bertahap.',
          'Pengelolaan kategori fleksibel dengan pengarsipan aman dan pemindahan transaksi lama sebelum kategori dihapus.',
        ],
      },
    ],
  },
  {
    id: 'privasi-portabilitas',
    index: '03',
    heading: 'Privasi, Keamanan & Portabilitas',
    brief:
      'Kendali penuh atas penyimpanan lokal, pengamanan akses di perangkat bersama, dan kebebasan membawa maupun menyinkronkan data tanpa akun cloud.',
    modules: [
      {
        code: '03.1',
        routeHint: '/app/settings',
        title: 'Kunci PIN Lokal, Penyamaran Saldo & Reset Selektif',
        summary:
          'Perlindungan praktis di perangkat bersama serta kendali bersih untuk merawat database lokal Anda.',
        specs: [
          'Kunci PIN lokal 4-6 digit dengan penguncian otomatis saat idle serta tombol penyamar saldo satu ketukan.',
          'Hapus Transaksi Saja memungkinkan pembersihan riwayat transaksi tanpa menghapus akun, kategori, anggaran, target, tagihan berulang, maupun utang.',
          'Pemeriksa integritas database otomatis memverifikasi konsistensi referensi akun, kategori, target, dan utang.',
        ],
      },
      {
        code: '03.2',
        routeHint: '/app/sync · /app/settings/backup',
        title: 'Live Sync 1-Klik (E2E) & Cadangan JSON AES-256-GCM',
        summary:
          'Sinkronkan HP dan laptop secara real-time langsung dari browser tanpa terminal maupun database cloud.',
        specs: [
          'Live Sync 1-Klik (Mode Host & Gabung) menghubungkan HP dan laptop lewat Kode Sesi atau 1x pindai QR dengan enkripsi End-to-End AES-256-GCM dan auto-reconnect.',
          'Transfer Manual Offline (QR 2 arah) tetap tersedia untuk pemindahan data tanpa server perantara sama sekali.',
          'Unduh cadangan JSON terverifikasi checksum SHA-256 dengan opsi enkripsi kata sandi AES-256-GCM (.enc.json) serta pratinjau Merge/Replace.',
        ],
      },
      {
        code: '03.3',
        routeHint: 'PWA · IndexedDB',
        title: 'Arsitektur Offline-First Tanpa Pelacakan',
        summary:
          'Dirancang bekerja mandiri di dalam browser modern dengan pemisahan ketat antara aset statis dan data finansial.',
        specs: [
          'Dapat dipasang ke layar utama ponsel maupun desktop layaknya aplikasi bawaan dan tetap jalan tanpa internet.',
          'Service Worker tidak pernah menyimpan data transaksi atau cadangan di dalam CacheStorage.',
          'Kalibrasi kontras warna terpisah untuk Mode Terang dan Mode Gelap agar nyaman dibaca lama.',
        ],
      },
    ],
  },
];

export default function FeaturesPage() {
  return (
    <div>
      {/* Page Header */}
      <section className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-6">
          <div className="max-w-3xl space-y-4">
            <p className="text-xs font-mono text-[var(--text-secondary)]">
              Finora · Direktori Modul &amp; Spesifikasi
            </p>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight leading-tight text-[var(--text-primary)]">
              Seluruh modul pencatatan, proyeksi, dan cadangan lokal dalam satu ruang kerja.
            </h1>
            <p className="text-base leading-relaxed text-[var(--text-secondary)]">
              Setiap fitur Finora beroperasi langsung di perangkat Anda dengan perhitungan Rupiah
              integer bulat, tanpa registrasi akun, dan siap dipakai di ponsel maupun desktop.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <nav
              aria-label="Navigasi kelompok fitur"
              className="flex flex-wrap items-center gap-2 text-xs sm:text-sm"
            >
              {FEATURE_GROUPS.map((group) => (
                <a
                  key={group.id}
                  href={`#${group.id}`}
                  className="inline-flex items-center gap-2 min-h-11 px-3.5 rounded-[10px] bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-control)] font-medium transition-colors"
                >
                  <span className="font-mono text-xs tabular-nums text-[var(--accent-primary)] font-semibold">
                    {group.index}
                  </span>
                  <span>{group.heading}</span>
                </a>
              ))}
            </nav>

            <Link
              href="/app"
              className="inline-flex items-center gap-2 min-h-11 px-5 rounded-[10px] bg-[var(--accent-primary)] text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)] font-semibold text-sm transition-colors shrink-0"
            >
              <span>Open My Finance</span>
              <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* Grouped Asymmetric Ledger Sections */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 divide-y divide-[var(--border-subtle)]">
        {FEATURE_GROUPS.map((group) => (
          <section
            key={group.id}
            id={group.id}
            className="py-14 sm:py-20 scroll-mt-20 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start"
          >
            <div className="lg:col-span-4 space-y-3 lg:sticky lg:top-24">
              <p className="font-mono text-xs font-semibold tabular-nums text-[var(--accent-primary)]">
                Kelompok {group.index}
              </p>
              <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                {group.heading}
              </h2>
              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">{group.brief}</p>
            </div>

            <div className="lg:col-span-8 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)] overflow-hidden">
              {group.modules.map((mod) => (
                <article key={mod.code} className="p-6 sm:p-7 space-y-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="flex items-baseline gap-3">
                      <span className="font-mono text-xs font-semibold tabular-nums text-[var(--accent-primary)]">
                        {mod.code}
                      </span>
                      <h3 className="text-lg font-semibold text-[var(--text-primary)]">
                        {mod.title}
                      </h3>
                    </div>
                    <span className="font-mono text-xs text-[var(--text-secondary)]">
                      {mod.routeHint}
                    </span>
                  </div>

                  <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                    {mod.summary}
                  </p>

                  <ul className="space-y-2 pt-2 border-t border-[var(--border-subtle)] text-sm text-[var(--text-secondary)]">
                    {mod.specs.map((spec) => (
                      <li key={spec} className="flex items-baseline gap-2.5 leading-relaxed">
                        <span
                          aria-hidden="true"
                          className="font-mono text-xs text-[var(--accent-primary)] shrink-0"
                        >
                          +
                        </span>
                        <span>{spec}</span>
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
