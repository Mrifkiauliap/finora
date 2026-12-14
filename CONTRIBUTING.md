# Berkontribusi ke Finora

Terima kasih sudah tertarik membantu. Finora berlisensi [MIT](./LICENSE); kontribusi Anda akan dirilis dengan lisensi yang sama.

## Menjalankan Secara Lokal

```bash
npm install
npm run dev        # http://localhost:3000
npm run typecheck  # TypeScript strict
npm run lint       # ESLint
npm test           # Vitest
npm run build      # Production build PWA
```

Sebelum membuka Pull Request, jalankan `typecheck`, `lint`, `test`, dan `build`. Semuanya harus lulus.

Sebelum mulai, baca [`README.md`](./README.md) dan [`AGENTS.md`](./AGENTS.md). Untuk fitur baru atau perubahan rumus keuangan, diskusikan dulu lewat issue. Jangan pernah menyertakan data keuangan asli, kredensial, token, atau data pribadi di issue, tes, tangkapan layar, maupun commit.

## Aturan Wajib (Hard Guardrails)

- **Zero backend**: jangan menambah `/api/*`, server database, login/auth, atau sinkronisasi cloud.
- **Zero telemetry**: tanpa analytics, tracking cookie, atau font/script CDN eksternal.
- **Local storage only**: data pengguna hanya di IndexedDB (`FinoraDB` via Dexie.js) dan divalidasi dengan Zod `.strict()`.
- **Integer IDR**: semua nominal uang adalah integer aman (`Number.isSafeInteger`). Tanggal transaksi memakai `YYYY-MM-DD` lokal via `date-fns`, bukan `.toISOString().slice(0, 10)`.
- **Tanpa double counting**: setoran/penarikan target hanya ditulis ke `goalContributions`, bukan transaksi `expense`.
- **Kontras tombol**: teks di atas warna aksen `#10B981` wajib `#0B1220`, bukan putih.
- **Service Worker**: `CacheStorage` hanya untuk aset statis, jangan menyimpan data keuangan.
- **CSP**: tanpa `'unsafe-eval'` dan tanpa `dangerouslySetInnerHTML`.

Rumus keuangan mengacu ke [`docs/02-requirements/BUSINESS_RULES.md`](./docs/02-requirements/BUSINESS_RULES.md). Standar kode ada di [`docs/07-development/CODING_STANDARDS.md`](./docs/07-development/CODING_STANDARDS.md).

## Alur Kontribusi

1. Fork repositori, lalu clone fork Anda.
2. Buat branch dari `main`, mis. `fix/filter-periode` atau `feat/ekspor-laporan`.
3. Buat perubahan kecil dan terfokus, sertakan atau perbarui tes.
4. Pastikan typecheck, lint, test, dan build lulus. Tambahkan tes untuk logika keuangan, validasi, transaksi berulang, backup/restore, dan integritas data.
5. Push ke fork dan buka Pull Request. Jelaskan apa, kenapa, dan cara mengujinya. Sebutkan dampak ke data lokal, backup/restore, perhitungan, atau privasi. Sertakan tangkapan layar untuk perubahan UI, dan perbarui changelog serta dokumentasi bila perilaku berubah.

## Melaporkan Bug atau Mengusulkan Fitur

Buka [GitHub Issues](https://github.com/Mrifkiauliap/finora/issues).

- **Bug**: langkah mereproduksi, hasil yang diharapkan vs aktual, browser dan perangkat.
- **Fitur**: masalah yang ingin diselesaikan dan usulan solusi. Fitur yang melanggar aturan wajib di atas tidak akan diterima.

Jangan melampirkan data keuangan pribadi atau file backup di issue. Untuk celah keamanan, hubungi pemilik repositori secara privat.
