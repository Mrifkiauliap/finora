import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowUpRight,
  BarChart3,
  DatabaseBackup,
  FileSpreadsheet,
  HandCoins,
  Lock,
  PieChart,
  Repeat,
  Search,
  Tags,
  Target,
  TrendingUp,
  Wallet,
  WifiOff,
} from 'lucide-react';

export const metadata: Metadata = {
  title: 'Fitur Lengkap',
  description:
    'Kenali seluruh fitur Finora: Multi-Akun & rekonsiliasi saldo, Safe-to-Spend, Forecast 7/30/90 hari, Utang & Piutang, Impor CSV, Aksi Massal, Pencarian Global Ctrl+K, Tinjauan Bulanan, serta Backup terenkripsi AES-256-GCM.',
  alternates: { canonical: '/features' },
  openGraph: {
    title: 'Fitur Lengkap Finora',
    description:
      'Semua fitur pengelolaan keuangan pribadi yang rapi, cepat, dan menjaga penuh privasi Anda.',
    url: '/features',
  },
};

const FEATURE_MODULES = [
  {
    icon: Wallet,
    badge: 'Inti',
    title: 'Multi-Akun, Rekonsiliasi & Admin Fee',
    points: [
      'Kelola saldo terpisah untuk Bank (BSI, Bank Jago, BCA, dll.), E-Wallet (GoPay, Dana), Tunai, dan Investasi lengkap dengan riwayat per akun.',
      'Transfer saldo antar-akun dan pencatatan biaya admin transfer otomatis tanpa merusak laporan pengeluaran inti.',
      'Sesuaikan Saldo (rekonsiliasi) serta keypad kalkulator nominal (+, −, ×, ÷, 000) langsung saat mencatat transaksi.',
    ],
  },
  {
    icon: Search,
    badge: 'Produktivitas',
    title: 'Aksi Massal, Impor CSV & Pencarian Global',
    points: [
      'Tekan Ctrl+K (atau Cmd+K) untuk mencari transaksi, akun, target, hingga catatan utang secara instan.',
      'Pilih banyak transaksi sekaligus untuk hapus massal, pindah akun, atau ubah kategori dalam satu langkah.',
      'Impor mutasi bank/e-wallet dari berkas CSV lengkap dengan deteksi pemisah otomatis dan pencegah duplikat.',
    ],
  },
  {
    icon: TrendingUp,
    badge: 'Wawasan',
    title: 'Safe-to-Spend, Analitik & Forecast',
    points: [
      'Hitung dana aman dibelanjakan (Safe-to-Spend) dan Skor Kesehatan Finansial 3 pilar yang transparan di Dashboard.',
      'Proyeksi saldo 7, 30, dan 90 hari beserta simulator skenario what-if di menu Forecast.',
      'Diagram Sankey, perbandingan Pemasukan vs Pengeluaran, dan Kalender Heatmap pengeluaran harian.',
    ],
  },
  {
    icon: PieChart,
    badge: 'Kontrol',
    title: 'Anggaran Bulanan & Tinjauan Eksekutif',
    points: [
      'Atur batas pengeluaran per kategori tiap bulan beserta ambang pengingat Aman, Waspada, dan Melebihi Batas.',
      'Halaman Tinjauan Bulanan (/app/review) merangkum perbandingan bulan lalu (MoM), top 3 pengeluaran, dan hari terboros.',
      'Cetak Laporan A4 / Tinjauan Bulanan menjadi PDF rapi atau ekspor data ke CSV aman formula-injection.',
    ],
  },
  {
    icon: Repeat,
    badge: 'Otomatisasi',
    title: 'Tagihan Berulang & Deteksi Anomali',
    points: [
      'Atur jadwal pemasukan gaji, kos, atau langganan harian, mingguan, bulanan, maupun tahunan dengan end-of-month clamping.',
      'Deteksi otomatis tagihan yang jatuh tempo dalam 3 hari atau terlewat, serta lonjakan biaya tagihan >= 25%.',
      'Aksi Bayar Sekarang memperbarui pencatatan dan menggeser jadwal berikutnya secara atomik.',
    ],
  },
  {
    icon: HandCoins,
    badge: 'Perencanaan',
    title: 'Target Tabungan & Utang/Piutang',
    points: [
      'Earmark setoran Target Keuangan terpisah dari pengeluaran agar Saldo Bersih dan Saldo Tersedia selalu akurat.',
      'Kelola daftar Utang (kewajiban) dan Piutang (tagihan) lengkap dengan cicilan bertahap dan jatuh tempo.',
      'Kategori fleksibel dengan fitur arsip dan migrasi aman tanpa menghapus riwayat lama.',
    ],
  },
  {
    icon: Lock,
    badge: 'Keamanan',
    title: 'Kunci PIN Lokal & Integritas Data',
    points: [
      'Lindungi akses aplikasi di perangkat bersama memakai Kunci PIN Lokal 4–6 digit dengan auto-lock saat idle.',
      'Mode Privasi Layar satu klik menyembunyikan seluruh nominal saldo saat berada di tempat umum.',
      'Pemeriksaan & Perbaikan Otomatis Integritas Data menjaga konsistensi referensi akun, target, dan utang.',
    ],
  },
  {
    icon: DatabaseBackup,
    badge: 'Portabilitas',
    title: 'Backup AES-256-GCM & Sync P2P',
    points: [
      'Unduh cadangan JSON terverifikasi SHA-256 dengan opsi enkripsi kata sandi AES-256-GCM (.enc.json).',
      'Sinkronkan data langsung antar browser HP dan laptop via QR Code / WebRTC terenkripsi tanpa server cloud.',
      'Pratinjau isi cadangan terlebih dahulu sebelum memilih mode Merge (Gabungkan) atau Replace All.',
    ],
  },
  {
    icon: WifiOff,
    badge: 'PWA',
    title: 'Offline-First, Cepat & Tanpa Pelacakan',
    points: [
      'Pasang di layar utama ponsel atau desktop layaknya aplikasi mandiri dan tetap berjalan penuh tanpa koneksi internet.',
      'Seluruh perhitungan berlangsung lokal di IndexedDB browser Anda dengan 0 tracker dan 0 akun cloud.',
      'Mendukung mode gelap/terang ramah mata dengan kontras teks tinggi di setiap komponen.',
    ],
  },
] as const;

export default function FeaturesPage() {
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-12">
      <div className="max-w-3xl space-y-4">
        <span className="inline-block px-3 py-1 rounded-full bg-[var(--brand-subtle)] border border-[var(--brand-soft)] text-[var(--accent-primary)] text-xs font-semibold">
          Fitur Produk Finora
        </span>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[var(--text-primary)]">
          Semua yang Anda butuhkan untuk mengelola keuangan pribadi secara{' '}
          <span className="text-[var(--accent-primary)]">
            akurat dan privat
          </span>
        </h1>
        <p className="text-base text-[var(--text-secondary)] leading-relaxed">
          Setiap fitur Finora dirancang agar ringan dipakai di ponsel maupun laptop, jelas dalam perhitungan Rupiah, dan sepenuhnya menjadi milik Anda.
        </p>
        <div className="pt-2">
          <Link
            href="/app"
            className="inline-flex items-center gap-2 h-11 px-6 rounded-full bg-[var(--accent-primary)] text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)] font-semibold text-sm transition-colors shadow-xs"
          >
            <span>Open My Finance</span>
            <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {FEATURE_MODULES.map((mod) => {
          const Icon = mod.icon;
          return (
            <section
              key={mod.title}
              className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 flex flex-col gap-4 shadow-[var(--card-shadow)]"
            >
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-[var(--brand-subtle)] border border-[var(--brand-soft)] text-[var(--accent-primary)] flex items-center justify-center">
                  <Icon className="w-5 h-5" aria-hidden="true" />
                </div>
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                  {mod.badge}
                </span>
              </div>
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">{mod.title}</h2>
              <ul className="space-y-2 text-sm text-[var(--text-secondary)]">
                {mod.points.map((pt) => (
                  <li key={pt} className="leading-relaxed">
                    • {pt}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
