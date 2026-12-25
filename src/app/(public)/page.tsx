import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { DashboardPreviewMockup } from '@/components/public/DashboardPreviewMockup';
import { FaqAccordion, type FaqItem } from '@/components/public/FaqAccordion';

export const metadata: Metadata = {
  title: 'Finora: Buku Kas Pribadi Lokal & Terkendali',
  description:
    'Catat pemasukan dan pengeluaran Rupiah, atur anggaran bulanan, pisahkan alokasi target tabungan, dan kelola buku kas langsung di perangkat Anda tanpa daftar akun.',
  alternates: { canonical: '/' },
  openGraph: {
    title: 'Finora: Your Money, Your Control',
    description:
      'Buku kas pribadi berbasis penyimpanan lokal di perangkat Anda, tanpa registrasi akun dan tetap berjalan saat offline.',
    url: '/',
  },
};

const SUPPORTING_SPEC_MODULES = [
  {
    index: '02',
    category: 'Kontrol Belanja',
    title: 'Anggaran Bulanan & Salin Periode',
    description:
      'Tetapkan batas pengeluaran per kategori dengan ambang peringatan 50% sampai 95% yang dapat disesuaikan, lalu salin struktur anggaran bulan sebelumnya dalam satu ketukan.',
  },
  {
    index: '03',
    category: 'Kewajiban Rutin',
    title: 'Tagihan Berulang, Utang & Piutang',
    description:
      'Jadwalkan gaji, sewa kos, atau langganan dengan penyesuaian tanggal akhir bulan otomatis, pantau cicilan utang/piutang, dan deteksi kenaikan biaya tagihan sejak dini.',
  },
  {
    index: '04',
    category: 'Evaluasi, OCR & Impor',
    title: 'Pindai Struk OCR Lokal, Sankey & Mutasi CSV',
    description:
      'Pindai foto struk belanja atau screenshot transfer langsung di browser tanpa unggah ke server, impor mutasi CSV dengan pencegah duplikat, tinjau proyeksi 7/30/90 hari, hingga cetak laporan A4.',
  },
  {
    index: '05',
    category: 'Live Sync & Portabilitas',
    title: 'Live Sync 1-Klik (E2E) & Cadangan AES-256-GCM',
    description:
      'Sinkronkan transaksi secara real-time dua arah antara HP dan laptop cukup dengan Kode Sesi atau 1x pindai QR terenkripsi AES-256-GCM tanpa database cloud, atau simpan cadangan JSON SHA-256.',
  },
] as const;

const HEALTH_PILLARS = [
  { name: 'Arus Kas Bulanan', rule: 'Surplus pemasukan terhadap pengeluaran', weight: '25%' },
  { name: 'Rasio Tabungan', rule: 'Acuan porsi tabungan minimal 20% (50/30/20)', weight: '20%' },
  { name: 'Dana Darurat', rule: 'Ketahanan kas 3 sampai 6 bulan biaya pokok', weight: '20%' },
  { name: 'Beban Utang', rule: 'Kewajiban cicilan aktif di bawah batas 35%', weight: '20%' },
  { name: 'Disiplin Anggaran', rule: 'Kepatuhan belanja pada kategori beranggaran', weight: '15%' },
] as const;

const ARCHITECTURE_SPECS = [
  {
    term: 'Penyimpanan Utama',
    detail: 'FinoraDB pada IndexedDB browser lokal dengan validasi skema ketat Zod.',
  },
  {
    term: 'Lalu Lintas Data',
    detail: 'Nol server database transaksi, nol registrasi akun, dan nol skrip telemetri.',
  },
  {
    term: 'Isolasi Cache Offline',
    detail:
      'Service Worker hanya menyimpan aset antarmuka statis; data transaksi tidak pernah disalin ke CacheStorage.',
  },
  {
    term: 'Privasi Layar & PIN',
    detail:
      'Kunci PIN lokal 4-6 digit dengan penguncian otomatis saat idle serta tombol penyamar saldo satu ketukan.',
  },
] as const;

const WORKFLOW_STAGES = [
  {
    step: '01',
    title: 'Buka ruang kerja langsung',
    detail:
      'Tekan Open My Finance untuk masuk ke /app. Kategori pemasukan dan pengeluaran Rupiah umum langsung siap dipakai tanpa verifikasi email.',
  },
  {
    step: '02',
    title: 'Atur akun atau impor CSV',
    detail:
      'Masukkan saldo awal rekening bank, dompet digital, atau uang tunai, atau impor riwayat mutasi CSV dari rekening Anda.',
  },
  {
    step: '03',
    title: 'Catat kas, pindai struk & target',
    detail:
      'Gunakan keypad kalkulator atau Pindai Struk OCR lokal untuk mencatat harian, lalu sisihkan tabungan ke Target Keuangan tanpa mengacaukan laporan biaya.',
  },
  {
    step: '04',
    title: 'Live Sync & cadangkan mandiri',
    detail:
      'Aktifkan Live Sync 1-klik untuk sinkronisasi otomatis HP-Laptop terenkripsi E2E, tinjau laporan bulanan, dan unduh cadangan JSON berkala.',
  },
] as const;

const FAQ_ITEMS: FaqItem[] = [
  {
    question: 'Apakah saya harus membuat akun atau login untuk memakai Finora?',
    answer:
      'Tidak perlu. Anda bisa langsung menekan tombol Open My Finance untuk mulai mencatat. Kategori pemasukan dan pengeluaran umum sudah disiapkan secara lokal sejak pertama kali dibuka.',
  },
  {
    question: 'Di mana data transaksi keuangan saya disimpan?',
    answer:
      'Seluruh catatan keuangan disimpan langsung di database IndexedDB pada browser perangkat Anda sendiri. Data transaksi tidak disimpan di server cloud dan tidak dibaca oleh pihak ketiga.',
  },
  {
    question: 'Apakah Finora tetap bisa digunakan saat tidak ada internet?',
    answer:
      'Ya. Setelah halaman aplikasi dimuat pertama kali, Finora dapat dipasang sebagai PWA dan tetap berfungsi penuh untuk mencatat transaksi, mengecek anggaran, memindai struk OCR lokal, hingga mengekspor berkas saat luring.',
  },
  {
    question: 'Bagaimana cara menyinkronkan data antara ponsel dan laptop?',
    answer:
      'Buka menu Live Sync di /app/sync, tekan "Jalankan Live Sync (Jadi Host)" di perangkat utama, lalu pindai QR 1 kali atau masukkan Kode Sesi di perangkat kedua. Setiap transaksi langsung tersinkron dua arah secara real-time dengan enkripsi End-to-End AES-256-GCM. Tersedia juga Transfer Manual Offline (QR 2 arah) serta Backup JSON.',
  },
  {
    question: 'Apa perbedaan Saldo Bersih dan Saldo Tersedia di Finora?',
    answer:
      'Saldo Bersih adalah total seluruh saldo akun Anda dari selisih pemasukan dan pengeluaran riil. Saldo Tersedia adalah dana yang benar-benar bebas dibelanjakan setelah dikurangi alokasi dana yang sudah Anda sisihkan ke Target Keuangan aktif.',
  },
  {
    question: 'Apa yang terjadi jika saya menghapus data situs browser?',
    answer:
      'Karena Finora tidak menyimpan salinan data Anda di server cloud, membersihkan penyimpanan situs browser atau memakai jendela penyamaran (Incognito) akan menghapus catatan yang belum dicadangkan. Unduh berkas Backup JSON secara rutin ke folder penyimpanan pribadi Anda.',
  },
];

export default function LandingPage() {
  return (
    <div>
      {/* 1. Asymmetric Swiss Ledger Hero */}
      <section className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 pb-14 sm:pt-16 sm:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-10 items-start">
            <div className="lg:col-span-6 space-y-6 lg:pt-2">
              <p className="text-xs font-mono text-[var(--text-secondary)]">
                Finora · Buku Kas Pribadi Lokal (IDR)
              </p>

              <h1 className="text-3xl sm:text-5xl font-bold tracking-tight leading-[1.12] text-[var(--text-primary)]">
                Catat arus kas Rupiah dengan tenang, langsung di perangkat Anda.
              </h1>

              <p className="text-base sm:text-lg leading-relaxed text-[var(--text-secondary)] max-w-xl">
                Finora menyimpan seluruh transaksi, anggaran bulanan, dan target tabungan di
                perangkat Anda sendiri. Buka ruang kerja tanpa formulir pendaftaran, pisahkan dana
                tabungan dari biaya harian, dan tetap mencatat saat jaringan luring.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/app"
                  className="inline-flex items-center gap-2 min-h-12 px-6 rounded-[10px] bg-[var(--accent-primary)] text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)] active:scale-[0.985] shadow-xs font-semibold text-sm sm:text-base transition-[background-color,transform] duration-150"
                >
                  <span>Open My Finance</span>
                  <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  href="/features"
                  className="inline-flex items-center min-h-12 px-6 rounded-[10px] bg-[var(--bg-canvas)] text-[var(--text-primary)] border border-[var(--border-control)] hover:bg-[var(--bg-elevated)] hover:border-[var(--text-muted)] active:scale-[0.985] font-medium text-sm sm:text-base transition-[background-color,border-color,transform] duration-150"
                >
                  Explore Features
                </Link>
              </div>

              <p className="text-xs text-[var(--text-secondary)]">
                Gratis digunakan · Tanpa akun · Berjalan di browser ponsel dan desktop
              </p>
            </div>

            <div className="lg:col-span-6">
              <DashboardPreviewMockup />
            </div>
          </div>

          {/* 4-Cell Ledger Specification Bar */}
          <div className="mt-14 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-subtle)]">
            {[
              {
                idx: '01',
                title: 'Tanpa Registrasi',
                desc: 'Masuk ke buku kas tanpa email atau kata sandi.',
              },
              {
                idx: '02',
                title: 'IndexedDB Lokal',
                desc: 'Riwayat transaksi tinggal di perangkat sendiri.',
              },
              {
                idx: '03',
                title: 'Siap Luring (PWA)',
                desc: 'Tetap mencatat dan cek anggaran tanpa sinyal.',
              },
              {
                idx: '04',
                title: 'Live Sync & Cadangan',
                desc: 'Sync real-time E2E HP-Laptop & ekspor JSON/CSV.',
              },
            ].map((spec) => (
              <div key={spec.idx} className="p-4 sm:p-5 space-y-1">
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-xs tabular-nums text-[var(--accent-primary)] font-semibold">
                    {spec.idx}
                  </span>
                  <p className="text-sm font-semibold text-[var(--text-primary)]">{spec.title}</p>
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{spec.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 2. Ledger Contrast Section: Problem vs Approach */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          <div className="lg:col-span-4 space-y-3">
            <p className="font-mono text-xs text-[var(--text-secondary)]">01 / Konteks Desain</p>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
              Mengapa pencatatan keuangan sering berhenti di minggu pertama?
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              Kebiasaan mencatat sering terputus ketika aplikasi meminta banyak langkah sebelum
              transaksi pertama, bergantung pada sinyal stabil, atau mencampur dana tabungan dengan
              pengeluaran harian.
            </p>
          </div>

          <div className="lg:col-span-8 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[var(--border-subtle)]">
            <div className="p-6 sm:p-7 space-y-4">
              <p className="text-xs font-mono text-[var(--status-danger-text)] font-semibold">
                Kendala Umum
              </p>
              <h3 className="text-base font-semibold text-[var(--text-primary)]">
                Hambatan pada aplikasi berbasis akun server
              </h3>
              <ol className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] text-sm text-[var(--text-secondary)]">
                {[
                  'Wajib membuat akun dan verifikasi email sebelum bisa mencatat satu transaksi.',
                  'Rincian pemasukan dan belanja pribadi tersimpan di server pihak luar.',
                  'Lambat dibuka atau gagal menyimpan ketika sinyal seluler sedang lemah.',
                  'Setoran tabungan dicatat sebagai biaya sehingga pengeluaran tampak membengkak.',
                ].map((item, idx) => (
                  <li key={item} className="py-3 flex items-baseline gap-3">
                    <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)] shrink-0">
                      0{idx + 1}
                    </span>
                    <span className="leading-relaxed">{item}</span>
                  </li>
                ))}
              </ol>
            </div>

            <div className="p-6 sm:p-7 space-y-4 bg-[var(--bg-surface)]">
              <p className="text-xs font-mono text-[var(--accent-primary)] font-semibold">
                Pendekatan Finora
              </p>
              <h3 className="text-base font-semibold text-[var(--text-primary)]">
                Buku kas lokal yang siap dipakai seketika
              </h3>
              <ol className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] text-sm text-[var(--text-primary)]">
                {[
                  'Buka /app dan langsung catat transaksi pertama tanpa registrasi pengguna.',
                  'Seluruh database tetap tinggal di browser perangkat Anda tanpa pelacakan.',
                  'Tetap responsif saat offline penuh berkat arsitektur penyimpanan lokal.',
                  'Alokasi Target Keuangan mengurangi Saldo Tersedia tanpa dihitung pengeluaran.',
                ].map((item, idx) => (
                  <li key={item} className="py-3 flex items-baseline gap-3">
                    <span className="font-mono text-xs tabular-nums text-[var(--accent-primary)] font-semibold shrink-0">
                      0{idx + 1}
                    </span>
                    <span className="leading-relaxed">{item}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Varied Feature Composition: Flagship 2-Col Ledger + Hairline Specification Matrix */}
      <section className="border-y border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-24 space-y-10">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <p className="font-mono text-xs text-[var(--text-secondary)]">02 / Kapabilitas Inti</p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
                Perhitungan Rupiah presisi, dari kas harian hingga evaluasi bulanan
              </h2>
            </div>
            <Link
              href="/features"
              className="inline-flex items-center min-h-11 text-sm font-semibold text-[var(--accent-primary)] hover:underline shrink-0"
            >
              Lihat rincian seluruh modul
            </Link>
          </div>

          {/* Flagship Highlight (Asymmetric 2-Column Ledger Sheet) */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] overflow-hidden grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-subtle)]">
            <div className="lg:col-span-6 p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div className="space-y-3">
                <div className="flex items-center gap-2.5 text-xs font-mono">
                  <span className="font-semibold text-[var(--accent-primary)]">01</span>
                  <span className="text-[var(--text-muted)]" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-[var(--text-secondary)]">Modul Utama</span>
                </div>
                <h3 className="text-xl sm:text-2xl font-bold text-[var(--text-primary)]">
                  Multi-Akun, Safe-to-Spend &amp; Skor Kesehatan 5 Pilar
                </h3>
                <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
                  Pisahkan saldo rekening bank (BCA, BSI, Bank Jago, Mandiri), dompet digital
                  (GoPay, Dana), hingga uang tunai. Transfer antar-akun beserta biaya admin tercatat
                  rapi tanpa mendistorsi pengeluaran riil.
                </p>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-2">
                <p className="text-xs font-mono text-[var(--text-secondary)]">
                  Rumus Dana Aman Belanja (Safe-to-Spend)
                </p>
                <p className="text-xs sm:text-sm font-mono font-semibold text-[var(--text-primary)] leading-relaxed">
                  Safe-to-Spend = Saldo Tersedia - Tagihan Rutin Sisa Bulan Ini
                </p>
                <p className="text-xs text-[var(--text-secondary)]">
                  Dibagi sisa hari kalender bulan berjalan agar Anda tahu batas belanja harian yang
                  aman sebelum gajian berikutnya.
                </p>
              </div>
            </div>

            <div className="lg:col-span-6 p-6 sm:p-8 space-y-4">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  Bobot Transparan Skor Kesehatan Keuangan
                </p>
                <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                  Total 100%
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                Dihitung secara deterministik di perangkat Anda mengacu pada prinsip arus kas sehat,
                aturan 50/30/20, serta pedoman dana darurat dan rasio utang.
              </p>

              <div className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)] text-xs sm:text-sm">
                {HEALTH_PILLARS.map((pillar) => (
                  <div
                    key={pillar.name}
                    className="py-2.5 flex items-baseline justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-[var(--text-primary)]">
                        {pillar.name}
                      </span>
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5">{pillar.rule}</p>
                    </div>
                    <span className="font-mono font-bold tabular-nums text-[var(--accent-primary)] shrink-0">
                      {pillar.weight}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Supporting Modules: 2x2 Hairline Specification Grid */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] overflow-hidden grid grid-cols-1 md:grid-cols-2 divide-y divide-[var(--border-subtle)]">
            {SUPPORTING_SPEC_MODULES.map((mod, idx) => (
              <div
                key={mod.index}
                className={`p-6 sm:p-7 space-y-2.5 ${
                  idx % 2 === 1 ? 'md:border-l md:border-[var(--border-subtle)]' : ''
                } ${idx < 2 ? 'md:border-b md:border-[var(--border-subtle)]' : ''}`}
              >
                <div className="flex items-center gap-2 text-xs font-mono">
                  <span className="font-semibold tabular-nums text-[var(--accent-primary)]">
                    {mod.index}
                  </span>
                  <span className="text-[var(--text-muted)]" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-[var(--text-secondary)]">{mod.category}</span>
                </div>
                <h3 className="text-base sm:text-lg font-semibold text-[var(--text-primary)]">
                  {mod.title}
                </h3>
                <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                  {mod.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Architecture Transparency & 4-Stage Real Workflow */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-24 space-y-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          <div className="lg:col-span-5 space-y-4">
            <p className="font-mono text-xs text-[var(--text-secondary)]">
              03 / Arsitektur Privasi &amp; PWA
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
              Data keuangan tinggal di perangkat sendiri, siap dipasang sebagai aplikasi
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--text-secondary)]">
              Finora tidak memiliki server penyimpan catatan transaksi pengguna. Anda dapat memasang
              Finora ke layar utama ponsel atau desktop agar terbuka cepat satu tangan, bahkan saat
              dalam penerbangan atau di area minim sinyal.
            </p>
            <div>
              <Link
                href="/privacy"
                className="inline-flex items-center min-h-11 text-sm font-semibold text-[var(--accent-primary)] hover:underline"
              >
                Baca Kebijakan Privasi Finora
              </Link>
            </div>
          </div>

          <div className="lg:col-span-7 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
            <div className="px-5 sm:px-6 py-3.5 bg-[var(--bg-elevated)]/60 border-b border-[var(--border-subtle)] flex items-center justify-between">
              <span className="text-xs font-mono font-semibold text-[var(--text-primary)]">
                Ringkasan Teknis Penyimpanan &amp; Keamanan
              </span>
              <span className="text-xs font-mono text-[var(--text-secondary)]">Local-Only</span>
            </div>
            <dl className="divide-y divide-[var(--border-subtle)] text-sm">
              {ARCHITECTURE_SPECS.map((row) => (
                <div
                  key={row.term}
                  className="px-5 sm:px-6 py-4 grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4"
                >
                  <dt className="sm:col-span-4 font-semibold text-[var(--text-primary)]">
                    {row.term}
                  </dt>
                  <dd className="sm:col-span-8 text-[var(--text-secondary)] leading-relaxed">
                    {row.detail}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>

        {/* 4-Stage Practical Workflow (Non-template 4 stages, hairline editorial columns) */}
        <div className="pt-12 border-t border-[var(--border-subtle)] space-y-8">
          <div className="max-w-2xl space-y-2">
            <p className="font-mono text-xs text-[var(--text-secondary)]">04 / Alur Pemakaian</p>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              Empat tahap mengelola buku kas tanpa akun
            </h2>
          </div>

          <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {WORKFLOW_STAGES.map((stage) => (
              <li
                key={stage.step}
                className="pt-4 border-t-2 border-[var(--border-subtle)] space-y-2"
              >
                <span className="font-mono text-xs font-semibold tabular-nums text-[var(--accent-primary)]">
                  Tahap {stage.step}
                </span>
                <h3 className="text-base font-semibold text-[var(--text-primary)]">
                  {stage.title}
                </h3>
                <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                  {stage.detail}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* 5. Asymmetric Editorial FAQ */}
      <section className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
            <div className="lg:col-span-4 space-y-3">
              <p className="font-mono text-xs text-[var(--text-secondary)]">05 / Tanya Jawab</p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
                Pertanyaan yang sering diajukan
              </h2>
              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                Penjelasan praktis mengenai penyimpanan browser lokal, pemisahan saldo tabungan, dan
                cara mencadangkan data antar perangkat.
              </p>
            </div>

            <div className="lg:col-span-8">
              <FaqAccordion items={FAQ_ITEMS} />
            </div>
          </div>
        </div>
      </section>

      {/* 6. Calm Horizontal Closing Bar */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-16">
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
              Mulai buku kas pribadi Anda hari ini.
            </h2>
            <p className="text-sm sm:text-base text-[var(--text-secondary)]">
              Langsung terbuka di browser, gratis digunakan, dan seluruh riwayat transaksi berada di
              bawah kendali Anda sendiri.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link
              href="/app"
              className="inline-flex items-center gap-2 min-h-12 px-6 rounded-[10px] bg-[var(--accent-primary)] text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)] active:scale-[0.985] shadow-xs font-semibold text-sm sm:text-base transition-[background-color,transform] duration-150"
            >
              <span>Open My Finance</span>
              <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </Link>
            <Link
              href="/features"
              className="inline-flex items-center min-h-12 px-6 rounded-[10px] bg-[var(--bg-canvas)] text-[var(--text-primary)] border border-[var(--border-control)] hover:bg-[var(--bg-elevated)] hover:border-[var(--text-muted)] active:scale-[0.985] font-medium text-sm sm:text-base transition-[background-color,border-color,transform] duration-150"
            >
              Explore Features
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
