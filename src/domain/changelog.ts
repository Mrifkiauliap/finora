import { APP_CONFIG } from '@/config/app';

export type ChangelogChangeType = 'added' | 'improved' | 'fixed';

export interface ChangelogItem {
  type: ChangelogChangeType;
  title: string;
  description: string;
}

export interface ChangelogEntry {
  version: string;
  date: string;
  title: string;
  summary: string;
  highlights: string[];
  changes: ChangelogItem[];
}

export const APP_VERSION = APP_CONFIG.version;

export const CHANGELOG_CHANGE_LABELS: Record<ChangelogChangeType, string> = {
  added: 'Fitur Baru',
  improved: 'Peningkatan',
  fixed: 'Perbaikan',
};

export const CHANGELOG_ENTRIES: readonly ChangelogEntry[] = [
  {
    version: '1.6.2',
    date: '2026-12-25',
    title: 'Perbaikan Koneksi Live Sync (WSS E2E + PBKDF2 100k + Kode Sesi 16 Karakter)',
    summary:
      'Mengganti server signaling publik PeerJS yang memutus koneksi secara berulang dengan saluran WSS sementara berenkripsi PBKDF2 100.000 iterasi + AES-256-GCM dan kode sesi 16 karakter (80-bit) agar stabil lintas HP 4G dan Laptop Wi-Fi.',
    highlights: [
      'Stabil Lintas 4G & Wi-Fi',
      'Kode Sesi 16 Karakter (80-bit)',
      'PBKDF2 100k + AES-256-GCM',
      'Failover Otomatis 2 Relay',
      'Chunking Otomatis Database Besar',
    ],
    changes: [
      {
        type: 'fixed',
        title: 'Mengatasi Gagal Sambung & Request Berulang pada Live Sync',
        description:
          'Menghapus ketergantungan pada server publik PeerJS yang memutus handshake (close 1000) dan menggantinya dengan klien MQTT-over-WSS ringan tanpa dependensi eksternal (1 koneksi WebSocket stabil dengan failover otomatis HiveMQ ke EMQX).',
      },
      {
        type: 'improved',
        title: 'Penguatan Keamanan E2E: Kode 16 Karakter (80-bit) & PBKDF2 100.000 Iterasi',
        description:
          'Memperpanjang Kode Sesi menjadi 16 karakter (XXXX-XXXX-XXXX-XXXX), menurunkan topik dan kunci AES-256-GCM melalui PBKDF2-HMAC-SHA256 100.000 iterasi di browser, mengirim pesan tanpa penyimpanan (retain=false), serta memecah paket besar secara otomatis.',
      },
    ],
  },
  {
    version: '1.6.1',
    date: '2026-12-25',
    title: 'Live Sync 1-Klik Langsung di Browser (Tanpa Terminal) & Perbaikan Modal Mobile',
    summary:
      'Mengganti mode terminal menjadi tombol Jalankan & Matikan Live Sync langsung di HP maupun Laptop dengan Kode Sesi / QR 1x scan terenkripsi End-to-End AES-256-GCM, serta memperbaiki posisi seluruh modal di layar mobile.',
    highlights: [
      'Tombol Jalankan & Matikan di Browser',
      'Kode Sesi & QR 1x Scan',
      'Enkripsi E2E AES-256-GCM',
      'Auto-Reconnect & Antrean Offline',
      'Perbaikan Posisi Modal Mobile',
    ],
    changes: [
      {
        type: 'improved',
        title: 'Live Sync 1-Klik (Mode Host & Gabung) Tanpa Terminal di HP & Desktop',
        description:
          'Kini perangkat apa pun (HP, Tablet, atau Laptop) dapat langsung menekan "Jalankan Live Sync (Jadi Host)" untuk menghasilkan Kode Sesi 8 karakter dan QR 1x scan. Perangkat lain cukup memindai QR sekali untuk langsung tersinkron dua arah secara real-time tanpa git clone atau perintah terminal.',
      },
      {
        type: 'improved',
        title: 'Enkripsi End-to-End AES-256-GCM & Auto-Reconnect Otomatis',
        description:
          'Seluruh payload sinkronisasi dienkripsi langsung di browser dengan AES-256-GCM di atas WebRTC DTLS sementara data keuangan tetap 100% lokal di IndexedDB. Koneksi otomatis menyambung ulang ketika HP bangun dari layar mati atau berpindah jaringan, dan antrean offline menyusul otomatis.',
      },
      {
        type: 'fixed',
        title: 'Perbaikan Posisi Dialog, AlertDialog, dan Command Palette di Mobile',
        description:
          'Menghapus konflik ganda antara properti CSS translate Tailwind v4 dan animasi transform pada keyframe dialog sehingga seluruh modal (Pemindai QR, Konfirmasi Hapus, dan Command Palette) kembali tampil tepat di tengah layar pada semua ukuran perangkat.',
      },
      {
        type: 'improved',
        title: 'Pembaruan Halaman Publik (Beranda, Fitur, Privasi & Tentang)',
        description:
          'Memperbarui dokumentasi publik Finora agar mencakup fitur terbaru: Live Sync 1-Klik terenkripsi E2E, Pindai Struk OCR lokal di browser, serta fitur Hapus Transaksi Saja.',
      },
    ],
  },
  {
    version: '1.6.0',
    date: '2026-12-25',
    title: 'Live Sync WebSocket Real-Time via Mini Server Lokal (Tanpa Cloud)',
    summary:
      'Menghadirkan sinkronisasi otomatis dua arah antara laptop dan ponsel menggunakan mini server WebSocket lokal (npm run sync-server) dengan penyimpanan tetap di perangkat sendiri.',
    highlights: [
      'Mini Server WebSocket Lokal',
      'Live Sync Laptop <-> HP',
      'Antrean Offline Otomatis',
      'Resolusi Konflik LWW',
      'Pairing URI & QR Code',
      'Zero Cloud & Tanpa Akun',
    ],
    changes: [
      {
        type: 'added',
        title: 'Companion Mini WebSocket Sync Server (Zero-Dependency)',
        description:
          'Menambahkan skrip npm run sync-server (scripts/local-sync-server.mjs) berbasis Node.js murni tanpa dependensi tambahan. Mini server berjalan di LAN/Wi-Fi atau Tailscale pribadi, diautentikasi dengan pairing token, dan menyimpan buffer delta secara lokal di folder .finora-sync-data.',
      },
      {
        type: 'added',
        title: 'Sinkronisasi Real-Time FinoraDB & Antrean Offline',
        description:
          'Setiap perubahan transaksi, akun, kategori, anggaran, target, tagihan berulang, dan utang/piutang otomatis dikirim via WebSocket ke perangkat lain yang terhubung. Bila server sedang mati, perubahan diantrekan di localStorage dan langsung menyusul saat tersambung kembali.',
      },
      {
        type: 'improved',
        title: 'Halaman Sync Terpadu & Indikator Live Sync di Header',
        description:
          'Halaman /app/sync kini menyediakan pilihan Live Sync Otomatis (WebSocket) di samping Transfer Sekali Pakai (QR WebRTC), lengkap dengan pemindai QR Pairing URI dan indikator status koneksi aktif di bilah atas.',
      },
    ],
  },
  {
    version: '1.5.1',
    date: '2026-12-25',
    title: 'Optimasi UI/UX Menyeluruh, Pengaturan Baru & Hapus Transaksi Saja',
    summary:
      'Meningkatkan kalibrasi kontras WCAG AA, interaksi mikro, aksesibilitas keyboard, tata letak responsif Pengaturan, serta menghadirkan fitur Hapus Transaksi Saja tanpa menghapus tagihan, utang, kategori, anggaran, atau target.',
    highlights: [
      'Hapus Transaksi Saja',
      'Desain Ulang Pengaturan',
      'Kalibrasi Kontras WCAG AA',
      'Skip Link & Fokus Keyboard',
      'Animasi Overlay Halus',
      'Perbaikan Layout 1280px & Mobile',
    ],
    changes: [
      {
        type: 'added',
        title: 'Fitur Hapus Transaksi Saja di Zona Bahaya Pengaturan',
        description:
          'Menambahkan opsi Hapus Transaksi Saja berdampingan dengan Hapus Semua Data Lokal (dengan konfirmasi ketik "HAPUS TRANSAKSI" dan opsi opsional hapus transfer antar-akun). Akun & saldo awal, kategori, anggaran, target tabungan, jadwal tagihan berulang, utang/piutang, dan pengaturan tetap dipertahankan tanpa referensi yatim.',
      },
      {
        type: 'improved',
        title: 'Perombakan Tampilan Halaman Pengaturan Responsif',
        description:
          'Menata ulang halaman Pengaturan dengan ringkasan status 4 kolom, tab grid responsif (2x2 di ponsel, 4 kolom di tablet, sidebar lengket di desktop), indikator kuota penyimpanan lokal, serta kartu Zona Bahaya 2 kolom yang rapi di seluruh ukuran layar.',
      },
      {
        type: 'improved',
        title: 'Kalibrasi Token Warna, Kontras & Interaksi Mikro Anti-Slop',
        description:
          'Menyelaraskan token warna mode terang dan gelap (termasuk perbaikan kontras teks sekunder/muted dan penambahan token peringatan), custom select chevron, animasi masuk dialog/bottom-sheet/toast yang menghormati prefers-reduced-motion, indikator ambang peringatan pada kartu anggaran, serta penekanan visual pada kartu Saldo Tersedia.',
      },
      {
        type: 'fixed',
        title: 'Aksesibilitas Keyboard & Kerapian Layout Desktop/Mobile',
        description:
          'Menambahkan skip link ke konten utama, memperbaiki focus ring pada input error, kartu akun, dan diagram Sankey, mencegah pemotongan baris nominal Rp di kartu KPI, merapikan proporsi tabel Transaksi dan footer kartu Akun pada layar 1280px, serta menghapus tanda hubung panjang (em dash) di panel Scan Struk.',
      },
    ],
  },
  {
    version: '1.5.0',
    date: '2026-12-22',
    title: 'Scan Struk & Screenshot Otomatis 100% Lokal (PaddleOCR)',
    summary:
      'Menambahkan pemindai struk belanja dan tangkapan layar pembayaran berbasis PaddleOCR PP-OCRv6 yang berjalan sepenuhnya di perangkat tanpa server eksternal, lengkap dengan parser format Indonesia.',
    highlights: [
      'PaddleOCR PP-OCRv6 Lokal',
      'Upload, Kamera & Ctrl+V',
      'Parser Struk Indonesia',
      'Anti-Double Counting Admin',
      'Chip Koreksi Nominal',
      'Cache Offline On-Demand',
    ],
    changes: [
      {
        type: 'added',
        title: 'Scan Struk & Screenshot dengan PaddleOCR Lokal',
        description:
          'Fitur baru di halaman Catat Transaksi dan Ctrl+K untuk membaca struk kasir serta screenshot m-Banking/e-Wallet/QRIS melalui unggah gambar, foto kamera, tempel clipboard (Ctrl+V), atau drag & drop. Seluruh aset WASM dan model PP-OCRv6 Tiny (~6,4 MB) di-host lokal tanpa mengunggah gambar ke server.',
      },
      {
        type: 'added',
        title: 'Parser Khusus Format Struk & Pembayaran Indonesia',
        description:
          'Mendukung penggabungan baris 2D untuk struk kasir 2 kolom, pasangan label-nilai bertumpuk pada screenshot m-Banking, rekonsiliasi otomatis biaya admin transfer vs total all-in e-commerce, filter noise (NMID, token PLN, nomor HP, waktu WIB), deteksi tanggal lokal, serta pemetaan akun, metode pembayaran, dan kategori otomatis.',
      },
      {
        type: 'improved',
        title: 'Pratinjau Interaktif, Rotasi 90° & Chip Koreksi Cepat',
        description:
          'Pengguna dapat memutar foto struk miring 90° lalu memindai ulang, memilih kandidat nominal alternatif dengan satu klik, menambahkan ringkasan item ke catatan, dan meninjau teks mentah OCR. Gambar pratinjau tidak disimpan ke database.',
      },
      {
        type: 'improved',
        title: 'CSP WebAssembly Aman & Cache Offline On-Demand',
        description:
          'Menambahkan izin CSP wasm-unsafe-eval (tetap tanpa unsafe-eval di produksi) serta meng-cache aset OCR secara otomatis saat fitur pertama kali digunakan agar install awal PWA tetap ringan.',
      },
    ],
  },
  {
    version: '1.4.1',
    date: '2026-12-14',
    title: 'Tampilan Lebih Tenang, Pintasan Lebih Cepat & Resmi Open Source',
    summary:
      'Merapikan seluruh antarmuka menjadi minimalis dan bebas gaya generik, menghadirkan sidebar lipat serta panduan pintasan keyboard, halaman publik bergaya editorial, dan merilis Finora sebagai Open Source berlisensi MIT.',
    highlights: [
      'UI Minimalis Anti-Slop',
      'Sidebar Lipat dengan [',
      'Panduan Pintasan dengan ?',
      'Halaman Publik Editorial',
      'Filter Periode 1-Klik',
      'Open Source MIT',
    ],
    changes: [
      {
        type: 'improved',
        title: 'Poles UI Minimalis dengan Sidebar Lipat & Panduan Pintasan',
        description:
          'Antarmuka dibersihkan dari elemen dekoratif berlebih. Sidebar dapat dilipat dengan tombol [ dan panduan pintasan keyboard terbuka lewat tombol ?.',
      },
      {
        type: 'improved',
        title: 'Halaman Publik Editorial & Preview Interaktif',
        description:
          'Halaman publik dirancang ulang dengan tata letak editorial dan preview aplikasi interaktif agar fitur Finora mudah dipahami sebelum dipakai.',
      },
      {
        type: 'improved',
        title: 'Dashboard Lebih Tenang & Filter Periode 1-Klik di Transaksi',
        description:
          'Dashboard menampilkan informasi yang lebih ringkas, dan halaman Transaksi kini memiliki filter periode yang bisa dipilih dengan satu klik.',
      },
      {
        type: 'added',
        title: 'Rilis Open Source Berlisensi MIT',
        description:
          'Kode Finora kini terbuka di bawah lisensi MIT, lengkap dengan LICENSE dan panduan kontribusi di CONTRIBUTING.md.',
      },
    ],
  },
  {
    version: '1.4.0',
    date: '2026-12-02',
    title: 'Brankas Backup Terenkripsi, Pencarian Global, Aksi Massal & Tinjauan Bulanan',
    summary:
      'Menghadirkan keamanan cadangan data berenkripsi AES-256-GCM, pencarian global instan langsung ke data lokal lewat Ctrl+K, pengelolaan banyak transaksi sekaligus, deteksi anomali tagihan, serta halaman Tinjauan Bulanan siap cetak.',
    highlights: [
      'Backup AES-256-GCM',
      'Pencarian Global Ctrl+K',
      'Aksi Massal Transaksi',
      'Tinjauan Bulanan PDF',
      'Mode Tampilan UI',
      'Skor Kesehatan 5 Pilar',
      'Perbaikan QR Sync P2P',
      'Instal PWA di Pengaturan',
      'Integritas & Anomali Tagihan',
    ],
    changes: [
      {
        type: 'added',
        title: 'Tombol Instal Aplikasi (PWA) di Pengaturan & Optimasi PWA',
        description:
          'Menambahkan kartu Instal Aplikasi (PWA) di Pengaturan → Data & Sistem serta Ctrl+K lengkap dengan status pemasangan dan panduan iOS Safari. Mengoptimalkan manifest PWA (orientasi fleksibel + shortcut Tinjauan Bulanan), fallback cache offline rute berparameter, serta pengecekan pembaruan SW otomatis saat aplikasi kembali aktif.',
      },
      {
        type: 'improved',
        title: 'Skor Kesehatan Keuangan 5 Pilar Berbasis Standar Ekonom & Perencana Keuangan',
        description:
          'Meningkatkan indikator kesehatan dari 3 menjadi 5 pilar terukur (FinHealth, CFP/FPSB, OJK & aturan 50/30/20): Arus Kas (25%), Rasio Tabungan >= 20% (20%), Dana Darurat 3–6 bulan pengeluaran (20%), Beban Utang <= 35% (20%), dan Disiplin Anggaran (15%).',
      },
      {
        type: 'improved',
        title: 'Perbaikan QR Code Scanner, Perbesar QR & Responsif Sync P2P Mobile',
        description:
          'Menstabilkan kamera scanner agar tidak restart saat state berubah, fallback otomatis ke jsQR resolusi 1080p saat BarcodeDetector gagal membaca QR padat, tombol Ganti Kamera, fitur Pilih Foto QR dari galeri, tombol Perbesar QR kontras tinggi, auto-connect saat QR Balasan terbaca, dan tata letak tombol mobile lebih rapi.',
      },
      {
        type: 'improved',
        title: 'Mode Tampilan UI (Minimalis, Standar, Lengkap) & Optimasi Responsif Mobile',
        description:
          'Tambahan pilihan Gaya Tampilan di Pengaturan → Umum serta Cmd/Ctrl+K untuk beralih antara mode Minimalis (ringkas), Standar (default), atau Lengkap. Memperbaiki badge yang terpotong/turun baris, meniadakan tombol FAB bawah yang menutupi tombol kartu, merapikan judul header mobile, label sumbu grafik Y, serta teks What-If di halaman Forecast.',
      },
      {
        type: 'added',
        title: 'Backup Terenkripsi Kata Sandi (AES-256-GCM + PBKDF2)',
        description:
          'Saat mengekspor cadangan JSON, kini tersedia opsi enkripsi kata sandi berstandar AES-256-GCM (.enc.json) di sisi perangkat. Saat memulihkan, Finora otomatis mendeteksi berkas terenkripsi dan meminta kata sandi sebelum pratinjau.',
      },
      {
        type: 'added',
        title: 'Pencarian Global Data Lokal di Command Palette (Ctrl+K)',
        description:
          'Mengetik minimal 2 karakter di Ctrl+K kini mencari transaksi, akun & dompet, target tabungan, hingga catatan utang/piutang secara instan untuk langsung dibuka.',
      },
      {
        type: 'added',
        title: 'Aksi Massal di Daftar Transaksi',
        description:
          'Pilih beberapa atau seluruh transaksi di halaman aktif (desktop maupun mobile) untuk hapus massal, pindah akun, atau ubah kategori dalam satu transaksi atomik.',
      },
      {
        type: 'added',
        title: 'Tinjauan Keuangan Bulanan (/app/review) & Deteksi Anomali Tagihan',
        description:
          'Halaman ringkasan eksekutif 1 halaman siap cetak PDF berisi perbandingan bulan lalu (MoM), 3 pilar Skor Kesehatan Finansial, top 3 kategori pengeluaran, hari terboros, serta deteksi jatuh tempo mendesak atau lonjakan tagihan >= 25%.',
      },
      {
        type: 'added',
        title: 'Pemeriksaan & Perbaikan Otomatis Integritas Data',
        description:
          'Tersedia fitur Pemeriksaan Integritas Data di Pengaturan → Data & Sistem untuk mendeteksi referensi akun/kategori yatim serta sinkronisasi saldo target/utang dan memperbaikinya otomatis secara atomik.',
      },
    ],
  },
  {
    version: '1.3.1',
    date: '2026-12-02',
    title: 'Biaya Admin Transfer Pengeluaran, UX Mobile Lebih Gesit & Optimasi Kinerja',
    summary:
      'Menambahkan dukungan biaya admin transfer langsung pada pencatatan pengeluaran, memperhalus UX mobile dan pintasan desktop, memangkas query IndexedDB ganda, serta menambahkan paginasi pada halaman Changelog.',
    highlights: [
      'Admin Fee Transfer',
      'FAB Quick-Add Mobile',
      'Swipe Kartu Akun',
      'Shortcut N Desktop',
      'Paginasi Changelog',
      'Optimasi Kinerja',
    ],
    changes: [
      {
        type: 'added',
        title: 'Biaya Admin Opsional pada Pengeluaran Transfer',
        description:
          'Saat mencatat pengeluaran lewat Transfer Bank atau E-Wallet, kini tersedia pilihan biaya admin (Gratis, BI-FAST Rp 2.500, Online Rp 6.500, atau nominal kustom) yang otomatis dicatat terpisah ke kategori Tagihan & Utilitas secara atomik.',
      },
      {
        type: 'improved',
        title: 'Pengalaman Mobile & Desktop Lebih Gesit + Paginasi Changelog',
        description:
          'Menambahkan tombol cepat (+ FAB) di mobile, posisi toast di atas agar tidak bertabrakan dengan navigasi bawah, strip Saldo per Akun yang dapat digeser horizontal di HP, ringkasan filter transaksi responsif, pintasan keyboard global N di desktop, serta paginasi di halaman Changelog.',
      },
      {
        type: 'improved',
        title: 'Optimasi Kinerja & Pengurangan Query IndexedDB',
        description:
          'Mememoisasi AppContextValue agar perubahan toast tidak me-render ulang seluruh halaman, menghapus query count() ganda pada useLiveQuery di 5 halaman, serta lazy-loading grafik Dashboard via next/dynamic.',
      },
    ],
  },
  {
    version: '1.3.0',
    date: '2026-11-29',
    title: 'Kendali Penuh Arus Kas: Safe-to-Spend, Forecast, Utang & Impor CSV',
    summary:
      'Pembaruan menyeluruh yang merapikan navigasi menjadi 4 kelompok serta menghadirkan Safe-to-Spend, Financial Health Score, Forecast 7/30/90 hari, Impor CSV, Penyesuaian Saldo Akun, Ringkasan Tagihan/Langganan, dan Utang & Piutang (FinoraDB v3).',
    highlights: [
      'Safe-to-Spend & Health Score',
      'Forecast 7/30/90 Hari',
      'Impor CSV Anti-Duplikat',
      'Penyesuaian Saldo Akun',
      'Utang & Piutang (FinoraDB v3)',
      'Tagihan & Langganan',
    ],
    changes: [
      {
        type: 'added',
        title: 'Safe-to-Spend & Skor Kesehatan Keuangan di Dashboard',
        description:
          'Menghitung dana aman dibelanjakan setelah menyisihkan jadwal tagihan berulang sisa bulan berjalan beserta batas harian, serta Skor Kesehatan Keuangan transparan (40% Arus Kas, 30% Disiplin Anggaran, 30% Performa Tabungan).',
      },
      {
        type: 'added',
        title: 'Forecast Keuangan 7/30/90 Hari (/app/forecast)',
        description:
          'Memproyeksikan kurva saldo ke depan berdasarkan saldo akun aktif, rata-rata belanja 30 hari terakhir, dan jadwal berulang, dilengkapi Prediksi Anggaran Habis, Kewajiban Mendatang, dan Simulator Skenario interaktif.',
      },
      {
        type: 'added',
        title: 'Impor Transaksi CSV (/app/transactions/import)',
        description:
          'Unggah file CSV mutasi atau ekspor aplikasi lain dengan deteksi pemisah otomatis (, / ;), pemetaan kolom fleksibel, pratinjau validasi, dan pencegahan baris duplikat.',
      },
      {
        type: 'added',
        title: 'Penyesuaian Saldo Akun (Account Reconciliation)',
        description:
          'Cocokkan saldo Finora dengan saldo nyata di m-banking, e-wallet, atau tunai melalui tombol Sesuaikan Saldo pada kartu akun maupun halaman detail akun.',
      },
      {
        type: 'added',
        title: 'Catatan Utang & Piutang (/app/debts): FinoraDB v3',
        description:
          'Lacak utang dan piutang per pihak, tanggal jatuh tempo, progres pelunasan, cicilan bertahap dengan opsi sinkronisasi otomatis ke saldo akun, serta dukungan penuh Backup JSON & Sync P2P.',
      },
      {
        type: 'added',
        title: 'Ringkasan Tagihan & Langganan + Tombol Catat Sekarang',
        description:
          'Halaman Tagihan & Berulang (/app/recurring) kini menampilkan estimasi total tagihan bulanan & tahunan serta tombol cepat Catat Sekarang.',
      },
      {
        type: 'improved',
        title: 'Arsitektur Navigasi 4 Kelompok',
        description:
          'Sidebar dan menu seluler kini ditata ke dalam kelompok Utama, Wawasan Keuangan (Analitik, Forecast, Laporan), Perencanaan (Anggaran, Target, Tagihan & Berulang, Utang & Piutang, Kalender), dan Pengelolaan.',
      },
      {
        type: 'fixed',
        title: 'Pemindai QR Kamera Laptop (jsQR) & Dialog Lupa PIN',
        description:
          'Menambahkan decoder jsQR berbasis kanvas agar pemindai QR kamera langsung berjalan di browser laptop Windows/Firefox/Safari, serta memperbaiki urutan layer dialog Lupa PIN.',
      },
    ],
  },
  {
    version: '1.2.1',
    date: '2026-11-29',
    title: 'Kunci Aplikasi PIN Lokal & Kalender Keuangan (Heatmap + Jadwal Tagihan)',
    summary:
      'Finora kini dilengkapi kunci aplikasi PIN lokal opsional dengan auto-lock idle serta halaman Kalender Keuangan untuk memantau intensitas belanja harian dan jadwal tagihan berulang dalam satu tampilan bulan.',
    highlights: [
      'Kunci PIN Lokal 4–6 Digit',
      'Auto-Lock Idle',
      'Kalender Heatmap Pengeluaran',
      'Penanda Jadwal Tagihan',
    ],
    changes: [
      {
        type: 'added',
        title: 'Kunci Aplikasi PIN Lokal (4–6 Digit + Auto-Lock)',
        description:
          'Aktifkan atau nonaktifkan kunci PIN secara opsional di Pengaturan (/app/settings). PIN disimpan sebagai hash SHA-256 + salt lokal di IndexedDB, dilengkapi auto-lock saat tidak aktif, cooldown anti-tebak, tombol kunci cepat di header/Command Palette, serta opsi reset darurat bila lupa PIN.',
      },
      {
        type: 'added',
        title: 'Kalender Keuangan (/app/calendar)',
        description:
          'Menampilkan kalender bulanan dengan heatmap intensitas pengeluaran harian, indikator pemasukan dan jadwal tagihan berulang per tanggal, kartu Hari Paling Boros, serta panel detail transaksi untuk setiap tanggal yang dipilih.',
      },
      {
        type: 'improved',
        title: 'Tata Letak Submenu Pengaturan Lebih Rapi',
        description:
          'Halaman Pengaturan (/app/settings) kini dibagi ke dalam 4 submenu terstruktur (Umum, Keamanan, Keuangan, Data & Sistem) agar lebih ringkas dan mudah diakses di desktop maupun HP.',
      },
    ],
  },
  {
    version: '1.1.2',
    date: '2026-11-29',
    title: 'Riwayat per Akun, Cetak Laporan A4 & Perbaikan Jadwal Berulang',
    summary:
      'Setiap kartu akun kini dapat dibuka untuk melihat histori mutasi transaksi dan transfernya sendiri, tampilan Cetak Laporan / PDF ditingkatkan menjadi format A4 rapi, serta bug daftar Transaksi Berulang telah diperbaiki.',
    highlights: [
      'Riwayat per Akun',
      'Cetak Laporan A4',
      'Filter Laporan per Akun',
      'Fix Transaksi Berulang',
    ],
    changes: [
      {
        type: 'added',
        title: 'Halaman Riwayat per Akun (/app/accounts/[id])',
        description:
          'Menekan kartu akun di Dashboard maupun halaman Akun & Dompet kini membuka rincian riwayat transaksi, mutasi transfer masuk/keluar, ringkasan saldo akun, serta tombol cepat Catat Transaksi dengan akun terpilih otomatis.',
      },
      {
        type: 'improved',
        title: 'Tampilan Cetak Laporan / PDF A4 Eksekutif (/app/reports)',
        description:
          'Ditambahkan filter per akun, kop laporan cetak, konversi otomatis ke mode terang yang kontras saat dicetak, ringkasan komposisi kategori & posisi saldo akun aktif, catatan tabel penuh tanpa terpotong, dan baris total arus kas.',
      },
      {
        type: 'fixed',
        title: 'Perbaikan Daftar Transaksi Berulang Tidak Tampil',
        description:
          'Mengatasi kegagalan query Dexie pada pengurutan field createdAt yang tidak terindeks sehingga jadwal transaksi berulang yang sudah dibuat kini langsung tampil di /app/recurring.',
      },
    ],
  },
  {
    version: '1.1.1',
    date: '2026-11-29',
    title: 'Pratinjau Saldo Real-Time, Metode Kontekstual & Urutan Kategori',
    summary:
      'Pembaruan patch UX agar pencatatan transaksi, transfer antar-akun, dan pengelolaan kategori terasa lebih cepat, jelas, dan bebas ambigu.',
    highlights: [
      'Pratinjau Saldo Real-Time',
      'Metode Bayar Kontekstual',
      'Urutan Kategori Fleksibel',
    ],
    changes: [
      {
        type: 'added',
        title: 'Tampilan Saldo Tersedia & Estimasi Akhir saat Input',
        description:
          'Saldo akun saat ini dan estimasi saldo setelah transaksi/transfer kini tampil langsung di form Catat Transaksi, modal Transfer Antar-Akun, dan modal Setor Target Keuangan.',
      },
      {
        type: 'improved',
        title: 'Metode Pembayaran Kontekstual per Tipe Akun',
        description:
          'Dropdown Metode Pembayaran otomatis menyesuaikan tipe akun (disembunyikan untuk Tunai/E-Wallet/Kartu Kredit, dan hanya menampilkan Transfer/Debit/QRIS untuk akun Bank).',
      },
      {
        type: 'improved',
        title: 'Pengaturan Urutan Kategori (↑ / ↓) & Posisi Fallback "Lainnya"',
        description:
          'Kategori baru kini otomatis ditempatkan di atas kategori "Lainnya", serta tersedia tombol geser naik/turun di halaman Kategori.',
      },
      {
        type: 'fixed',
        title: 'Kompatibilitas Build Node.js v24 & Hydration',
        description:
          'Mengatasi error WasmHash Webpack 5 pada Node.js v24 dan meredam warning hydration dari ekstensi browser pada root layout.',
      },
    ],
  },
  {
    version: '1.1.0',
    date: '2026-11-29',
    title: 'Multi-Akun (Bank & E-Wallet), Transfer Antar-Akun, dan PWA Polish',
    summary:
      'Finora kini mendukung pencatatan keuangan berbasis akun (seperti BSI, Bank Jago, GoPay, Dana, dan Tunai), pemindahan dana antar-akun bebas double-counting, migrasi otomatis dari data lama, serta halaman Changelog.',
    highlights: ['Multi-Akun & Saldo Awal', 'Transfer Antar-Akun', 'Sync P2P WebRTC + QR', 'Keypad Kalkulator', 'Ikon Target & 45+ Ikon', 'Changelog'],
    changes: [
      {
        type: 'added',
        title: 'Sync Langsung HP ↔ Laptop (P2P WebRTC + QR Code)',
        description:
          'Sinkronkan seluruh data akun, transaksi, anggaran, dan target langsung antar browser HP dan laptop secara terenkripsi E2E tanpa cloud dan tanpa repot kirim file backup manual (/app/sync).',
      },
      {
        type: 'added',
        title: 'Keypad Kalkulator Nominal ala GoPay (Opsional di Pengaturan)',
        description:
          'Input nominal kini dilengkapi keypad kalkulator khusus (+, −, ×, ÷, 000, serta tombol cepat +10rb/+50rb/+100rb) yang nyaman di HP dan dapat diaktifkan/nonaktifkan kapan saja lewat Pengaturan.',
      },
      {
        type: 'added',
        title: 'Manajemen Akun & Dompet (/app/accounts)',
        description:
          'Tambah, ubah, arsipkan, atau hapus aman akun Bank, E-Wallet, Tunai, Kartu Kredit, dan Investasi lengkap dengan preset bank/e-wallet Indonesia dan saldo awal per akun.',
      },
      {
        type: 'added',
        title: 'Transfer Antar-Akun dengan Biaya Admin',
        description:
          'Pindahkan saldo antar-akun (mis. BSI ke GoPay atau Dana) tanpa memengaruhi total pemasukan atau pengeluaran. Biaya admin opsional tercatat terpisah pada saldo bersih.',
      },
      {
        type: 'added',
        title: 'Halaman Riwayat Pembaruan (Changelog)',
        description:
          'Lihat catatan rilis, fitur baru, peningkatan, dan perbaikan aplikasi langsung dari dalam Finora (/app/changelog).',
      },
      {
        type: 'improved',
        title: '45+ Pilihan Ikon, Pemilih Ikon Target & Pengaturan Lebih Rapi',
        description:
          'Menambahkan puluhan ikon baru untuk kategori, akun, dan target keuangan. Halaman Target kini memiliki menu pemilihan & edit ikon/warna, serta halaman Pengaturan ditata ulang lebih ringkas dan terstruktur.',
      },
      {
        type: 'improved',
        title: 'Migrasi Otomatis FinoraDB v1 → v2 & Backup v1',
        description:
          'Transaksi dan jadwal berulang lama otomatis dipetakan ke akun bawaan (Tunai, Rekening Bank, E-Wallet) berdasarkan metode pembayarannya. Berkas Backup JSON v1 lama tetap bisa dipulihkan dengan migrasi otomatis.',
      },
      {
        type: 'improved',
        title: 'Integrasi Akun di Dashboard, Transaksi, Berulang & Ekspor CSV',
        description:
          'Dashboard menampilkan ringkasan saldo per akun aktif, form transaksi dan jadwal berulang terhubung ke pilihan akun, daftar transaksi dapat difilter per akun, dan ekspor CSV menyertakan kolom Akun.',
      },
      {
        type: 'fixed',
        title: 'Perbaikan Aset & Manifest PWA',
        description:
          'Menambahkan ikon vektor SVG tajam, perbaikan apple-touch-icon & og-image, shortcut aplikasi di manifest PWA, serta pembaruan Service Worker cache v1.1.0 untuk rute akun dan changelog.',
      },
    ],
  },
  {
    version: '1.0.0',
    date: '2026-11-15',
    title: 'Rilis Perdana Finora: Local-First Personal Finance',
    summary:
      'Peluncuran awal Finora sebagai aplikasi manajemen keuangan pribadi 100% lokal di perangkat tanpa backend dan tanpa pelacakan.',
    highlights: ['IndexedDB Lokal', 'Anggaran & Target', 'Backup SHA-256', 'PWA Offline'],
    changes: [
      {
        type: 'added',
        title: 'Dashboard & Pencatatan Transaksi Lengkap',
        description:
          'Ringkasan Saldo Tersedia, Saldo Bersih, arus kas bulanan, grafik tren 6 bulan, serta pencatatan pemasukan dan pengeluaran IDR integer presisi penuh.',
      },
      {
        type: 'added',
        title: 'Anggaran Bulanan, Target Tabungan & Transaksi Berulang',
        description:
          'Pantau batas pengeluaran per kategori dengan ambang peringatan, kelola target tabungan anti-double counting, dan otomatiskan transaksi rutin harian/mingguan/bulanan/tahunan.',
      },
      {
        type: 'added',
        title: 'Analitik, Laporan Cetak/CSV & Backup SHA-256',
        description:
          'Grafik komposisi kategori, wawasan lokal deterministik, ekspor CSV aman anti-formula injection, cetak PDF, serta backup & restore JSON terverifikasi SHA-256.',
      },
    ],
  },
] as const;
