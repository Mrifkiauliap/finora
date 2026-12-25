# ADR-001: Companion Local WebSocket Live Sync Server (LAN-Only)

**Status**: Diterima (v1.6.0)  
**Tanggal**: 2026-12-25  
**Konteks**: Penambahan sinkronisasi real-time antar perangkat milik pengguna (Laptop <-> Ponsel) menggunakan mini server lokal tanpa mengubah sifat *zero-cloud* dan *local-first* aplikasi utama Finora.

---

## 1. Masalah

Finora telah memiliki fitur **Sync P2P WebRTC** (`/app/sync`) untuk memindahkan snapshot data antar perangkat secara manual melalui pemindaian kode QR. Namun, pengguna yang rutin mencatat dari dua perangkat (misalnya mengisi transaksi di laptop lalu langsung melihatnya di ponsel) membutuhkan sinkronisasi otomatis secara real-time tanpa harus memindai QR Offer/Answer berulang kali.

## 2. Keputusan Arsitektur

Menambahkan **Companion Local WebSocket Relay Server** opsional (`scripts/local-sync-server.mjs`, dijalankan via `npm run sync-server`) yang berjalan di perangkat utama pengguna (laptop/PC atau Termux) melalui jaringan lokal (Wi-Fi LAN atau Tailscale pribadi):

1. **Aplikasi Utama Next.js Tetap Zero-Backend**: Tidak ada rute `/api/*`, tidak ada server database terpusat, dan tidak ada komunikasi ke server cloud eksternal.
2. **Penyimpanan Utama Tetap di Browser (`FinoraDB` IndexedDB)**: Setiap perangkat tetap menyimpan data lengkap secara lokal di IndexedDB sehingga tetap berfungsi penuh saat luring (*offline-first*).
3. **Relay & Buffer Delta Lokal**: Mini server lokal hanya menyimpan log delta & snapshot sementara secara lokal di direktori perangkat utama (`.finora-sync-data/`), diautentikasi dengan *pairing token* acak yang hanya dimiliki pengguna.
4. **Protokol Delta + Snapshot + Tombstone**:
   - Perubahan lokal pada tabel finansial (`accounts`, `accountTransfers`, `transactions`, `categories`, `budgets`, `financialGoals`, `goalContributions`, `recurringTransactions`, `debts`, `debtPayments`) dikirim sebagai delta (`upserts` + `deletes`) melalui WebSocket.
   - Jika perangkat sedang offline saat mencatat, perubahan diantrekan di `localStorage` (`finora_live_sync_outbox_v1`) dan otomatis dikirim saat koneksi WebSocket pulih.
   - Resolusi konflik menggunakan *Last-Write-Wins* berdasarkan `updatedAt` (atau `createdAt`) serta daftar `deletes` (tombstone) agar penghapusan tersinkronisasi konsisten.

## 3. Konsekuensi

- **Positif**: Perubahan di laptop langsung muncul di ponsel dalam hitungan milidetik selama mini server lokal aktif, tanpa cloud dan tanpa biaya hosting.
- **Keamanan**: Koneksi wajib menyertakan `token` pairing. Pada jaringan Wi-Fi lokal, pengguna disarankan memakai jaringan pribadi tepercaya atau Tailscale/VPN lokal.
