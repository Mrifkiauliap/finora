# Backup & Restore Specification — Finora

**Versi Dokumen**: 2.0.0 (`Finora v1.4.0` / `FinoraDB v3`)  
**Status**: Implementasi Aktif  
**Sumber Kode Acuan**: [`src/schemas/backupSchema.ts`](../../src/schemas/backupSchema.ts) | [`src/services/backupService.ts`](../../src/services/backupService.ts) | [`src/domain/canonicalJson.ts`](../../src/domain/canonicalJson.ts) | [`src/lib/backupCrypto.ts`](../../src/lib/backupCrypto.ts)  
**Dokumen Terkait**: [DATA_DICTIONARY.md](../03-architecture/DATA_DICTIONARY.md) | [SECURITY.md](./SECURITY.md) | [ADR-006](../03-architecture/ADR/ADR-006-json-backup-restore.md)

---

## 1. Format File Backup JSON (`BackupEnvelopeV2`)

Berkas backup standar diberi nama `finora-backup-YYYY-MM-DD-HHmm.json` (atau `*.enc.json` bila dienkripsi dengan kata sandi) dan memiliki struktur root ketat (`.strict()`) berikut:

```json
{
  "appName": "Finora",
  "backupFormatVersion": 2,
  "dbSchemaVersion": 3,
  "exportedAt": "2026-12-05T03:52:11.000Z",
  "checksum": {
    "algorithm": "SHA-256",
    "value": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
  },
  "payload": {
    "accounts": [],
    "accountTransfers": [],
    "transactions": [],
    "categories": [],
    "budgets": [],
    "financialGoals": [],
    "goalContributions": [],
    "recurringTransactions": [],
    "debts": [],
    "debtPayments": [],
    "appSettings": []
  }
}
```

### Aturan Versioning & Kompatibilitas
- `backupFormatVersion`: Integer versi envelope (`2` untuk skema saat ini; `1` tetap didukung dan dimigrasi otomatis oleh `migrateBackupPayloadV1ToV2`).
- `dbSchemaVersion`: Integer versi skema `FinoraDB` (`3` pada Finora `v1.4.0`, minimal `2` untuk format `v2`). File dengan `dbSchemaVersion > CURRENT_DB_SCHEMA_VERSION` akan ditolak.
- **Strict Object**: Semua objek divalidasi dengan Zod `.strict()`. Menambahkan field tak dikenal akan ditolak oleh **Gate 5**.
- **Anti Prototype Pollution**: Key `"__proto__"`, `"constructor"`, atau `"prototype"` dilarang di level mana pun (**Gate 2**).

---

## 2. Format Opsional Terenkripsi (`.enc.json` — `AES-256-GCM`)

Jika pengguna mengaktifkan **Enkripsi dengan Kata Sandi** saat ekspor, JSON `BackupEnvelopeV2` dienkripsi di perangkat menggunakan Web Crypto API (`PBKDF2-SHA256`, `210.000` iterasi, salt acak 16 byte, IV acak 12 byte, `AES-GCM` 256-bit) dan dibungkus dalam envelope berikut:

```json
{
  "appName": "Finora",
  "encrypted": true,
  "version": 1,
  "algorithm": "AES-256-GCM",
  "kdf": "PBKDF2-SHA256",
  "iterations": 210000,
  "salt": "<base64 16 bytes>",
  "iv": "<base64 12 bytes>",
  "ciphertext": "<base64 AES-GCM ciphertext + auth tag>",
  "exportedAt": "2026-12-05T03:52:11.000Z"
}
```

Saat impor, Finora otomatis mendeteksi struktur ini via `isEncryptedBackupEnvelope()` dan meminta kata sandi untuk mendekripsi `ciphertext` menjadi string JSON `BackupEnvelopeV2` sebelum masuk ke 5 gerbang validasi.

---

## 3. Cara Menghitung Checksum SHA-256 (Untuk Integrasi Eksternal)

`checksum.value` wajib berupa 64 karakter hex lowercase dari digest `SHA-256` terhadap string **Canonical JSON** milik `payload` (seluruh key objek di setiap tingkat diurutkan alfabetis secara rekursif, tanpa spasi, sedangkan urutan elemen array dipertahankan).

```ts
function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeysDeep);
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      sorted[key] = sortKeysDeep(record[key]);
    }
    return sorted;
  }
  return value;
}

const canonicalPayload = JSON.stringify(sortKeysDeep(envelope.payload));
// checksum.value = sha256HexLowercase(utf8Bytes(canonicalPayload))
```

---

## 4. Skema Detail Setiap Tabel dalam `payload`

### Tipe Data Umum
| Tipe | Aturan Validasi |
|---|---|
| `EntityId` | String `1..64` karakter |
| `UUID` | String UUID v4 valid |
| `SafePositiveIdr` | Integer aman (`Number.isSafeInteger`), `1` s.d. `999_999_999_999` (tanpa desimal) |
| `SafeNonNegativeIdr` | Integer aman, `0` s.d. `999_999_999_999` |
| `SafeSignedIdr` | Integer aman, `-999_999_999_999` s.d. `999_999_999_999` |
| `CalendarDate` | String `YYYY-MM-DD` tanggal kalender valid |
| `MonthString` | String `YYYY-MM` |
| `IsoUtcDatetime` | String timestamp UTC ISO 8601 (mis. `2026-12-05T03:52:11.000Z`) |
| `HexColor` | String `#RRGGBB` |

---

### 4.1 `accounts` (Wajib)
| Field | Tipe / Enum | Keterangan |
|---|---|---|
| `id` | `EntityId` | Contoh bawaan: `acc-sys-cash`, `acc-sys-bank`, `acc-sys-ewallet` |
| `name` | `string` (1..50) | Nama akun/dompet |
| `type` | `'bank' \| 'e_wallet' \| 'cash' \| 'credit_card' \| 'investment' \| 'other'` | Jenis akun |
| `provider` | `string` (0..50) | Nama bank/penyedia (boleh `""`) |
| `initialBalance` | `SafeSignedIdr` | Saldo awal akun dalam integer IDR |
| `icon` | `AccountIcon` | Nama ikon (`'wallet'`, `'landmark'`, `'smartphone'`, `'credit-card'`, `'piggy-bank'`, `'trending-up'`, `'banknote'`, `'coins'`) |
| `color` | `HexColor` | Warna hex `#RRGGBB` |
| `note` | `string` (0..250) | Catatan akun |
| `isSystem` | `boolean` | `true` untuk akun bawaan |
| `isArchived` | `boolean` | Status arsip |
| `sortOrder` | `int` (0..10000) | Urutan tampil |
| `createdAt`, `updatedAt` | `IsoUtcDatetime` | Timestamp UTC |

### 4.2 `accountTransfers` (Wajib, boleh `[]`)
| Field | Tipe | Keterangan |
|---|---|---|
| `id` | `UUID` | ID unik transfer |
| `fromAccountId` | `EntityId` | Wajib ada di `payload.accounts` dan `!== toAccountId` |
| `toAccountId` | `EntityId` | Wajib ada di `payload.accounts` |
| `amount` | `SafePositiveIdr` | Nominal transfer |
| `adminFee` | `SafeNonNegativeIdr` | Biaya admin transfer |
| `date` | `CalendarDate` | Tanggal transfer (`YYYY-MM-DD`) |
| `note` | `string` (0..500) | Catatan |
| `createdAt`, `updatedAt` | `IsoUtcDatetime` | Timestamp UTC |

### 4.3 `categories` (Wajib)
| Field | Tipe / Enum | Keterangan |
|---|---|---|
| `id` | `EntityId` | ID kategori (lihat daftar ID bawaan di Bagian 5) |
| `name` | `string` (1..50) | Nama kategori |
| `type` | `'income' \| 'expense'` | Tipe transaksi kategori |
| `icon` | `CategoryIcon` | Nama ikon Lucide yang terdaftar di `CATEGORY_ICONS` |
| `color` | `HexColor` | Warna hex `#RRGGBB` |
| `isSystem` | `boolean` | `true` untuk kategori sistem |
| `isArchived` | `boolean` | Status arsip |
| `sortOrder` | `int` (0..10000) | Urutan tampil |
| `createdAt`, `updatedAt` | `IsoUtcDatetime` | Timestamp UTC |

### 4.4 `transactions` (Wajib, boleh `[]`)
| Field | Tipe / Enum | Keterangan |
|---|---|---|
| `id` | `UUID` | ID unik transaksi |
| `type` | `'income' \| 'expense'` | Harus cocok dengan `category.type` |
| `amount` | `SafePositiveIdr` | Nominal transaksi |
| `categoryId` | `EntityId` | Wajib ada di `payload.categories` |
| `accountId` | `EntityId` | Wajib ada di `payload.accounts` |
| `date` | `CalendarDate` | Tanggal transaksi (`YYYY-MM-DD`) |
| `note` | `string` (0..500) | Catatan transaksi |
| `paymentMethod` | `'cash' \| 'bank_transfer' \| 'e_wallet' \| 'debit_card' \| 'credit_card' \| 'other'` | Metode pembayaran |
| `recurringRuleId` | `UUID \| null` | Harus sama-sama `null` atau sama-sama terisi dengan `recurringOccurrenceDate` |
| `recurringOccurrenceDate` | `CalendarDate \| null` | Tanggal occurrence jadwal berulang |
| `createdAt`, `updatedAt` | `IsoUtcDatetime` | Timestamp UTC |

### 4.5 `budgets` (Wajib, boleh `[]`)
| Field | Tipe | Keterangan |
|---|---|---|
| `id` | `UUID` | ID unik anggaran |
| `categoryId` | `EntityId` | Wajib merujuk kategori bertipe `'expense'` di `payload.categories` |
| `month` | `MonthString` | Unik per pasangan `(categoryId, month)` |
| `limitAmount` | `SafePositiveIdr` | Batas anggaran bulanan |
| `warningThresholdPct` | `int` (50..95) | Ambang peringatan dalam persen |
| `createdAt`, `updatedAt` | `IsoUtcDatetime` | Timestamp UTC |

### 4.6 `financialGoals` & `goalContributions` (Wajib, boleh `[]`)
**`financialGoals`**:
- `id` (`UUID`), `name` (`1..80`), `targetAmount` (`SafePositiveIdr`), `currentAmount` (`SafeNonNegativeIdr`), `deadline` (`CalendarDate | null`), `status` (`'active' | 'completed' | 'paused'`), `icon` (`CategoryIcon`), `color` (`HexColor`), `note` (`0..500`), `createdAt`, `updatedAt`.

**`goalContributions`**:
- `id` (`UUID`), `goalId` (`UUID`, wajib ada di `payload.financialGoals`), `amount` (`int !== 0`, maks absolut `999_999_999_999`; negatif untuk penarikan), `date` (`CalendarDate`), `note` (`0..250`), `createdAt`.

### 4.7 `recurringTransactions` (Wajib, boleh `[]`)
- `id` (`UUID`), `type` (`'income' | 'expense'`), `amount` (`SafePositiveIdr`), `categoryId` (`EntityId`, wajib cocok `type`), `accountId` (`EntityId`), `note` (`0..500`), `paymentMethod`, `frequency` (`'daily' | 'weekly' | 'monthly' | 'yearly'`), `interval` (`int 1..365`), `anchorDay` (`int 1..31 | null`), `startDate`, `endDate` (`CalendarDate | null`), `nextRunDate`, `lastGeneratedDate` (`CalendarDate | null`), `isActive` (`boolean`), `createdAt`, `updatedAt`.

### 4.8 `debts` & `debtPayments` (Opsional, `[]` jika kosong)
**`debts`**:
- `id` (`EntityId`), `personName` (`1..60`), `direction` (`'payable' | 'receivable'`), `totalAmount` (`SafePositiveIdr`), `paidAmount` (`SafeNonNegativeIdr`), `dueDate` (`CalendarDate | null`), `status` (`'open' | 'settled'`), `note` (`0..500`), `createdAt`, `updatedAt`.

**`debtPayments`**:
- `id` (`EntityId`), `debtId` (`EntityId`, wajib ada di `payload.debts`), `amount` (`SafePositiveIdr`), `date` (`CalendarDate`), `accountId` (`EntityId | null`), `transactionId` (`EntityId | null`), `note` (`0..500`), `createdAt`.

### 4.9 `appSettings` (Wajib, maksimal 1 item)
| Field | Tipe / Nilai | Keterangan |
|---|---|---|
| `id` | `'default'` | Literal `'default'` |
| `theme` | `'dark' \| 'light' \| 'system'` | Tema antarmuka |
| `uiDensity` | `'minimal' \| 'standard' \| 'detailed'` (opsional) | Gaya kepadatan UI |
| `currency` | `'IDR'` | Literal `'IDR'` |
| `locale` | `'id-ID'` | Literal `'id-ID'` |
| `firstDayOfWeek` | `0 \| 1` | `1` = Senin |
| `defaultWarningThresholdPct` | `int` (50..95) | Default `80` |
| `showBalancesMasked` | `boolean` | Status privacy mask |
| `useCalculatorKeypad` | `boolean` (opsional) | Keypad kalkulator nominal |
| `pinLockEnabled` | `boolean` (opsional) | Status kunci PIN |
| `pinHash` | `64-char hex \| null` (opsional) | Hash PIN lokal |
| `pinSalt` | `32-char hex \| null` (opsional) | Salt PIN lokal |
| `pinAutoLockMinutes` | `int` (0..120, opsional) | Auto-lock idle |
| `lastBackupAt` | `IsoUtcDatetime \| null` | Timestamp backup terakhir |
| `onboardingCompleted` | `boolean` | Status onboarding |
| `schemaMetaVersion` | `int` (`>= 1`) | Saat ini `3` |
| `updatedAt` | `IsoUtcDatetime` | Timestamp UTC |

---

## 5. Daftar ID Bawaan Finora (`seed.ts`)

Jika aplikasi eksternal menghasilkan file backup untuk digabung (*Merge*) ke akun Finora pengguna, gunakan ID sistem berikut agar kategori & akun tidak duplikat:

- **Akun Sistem**: `acc-sys-cash` (Tunai), `acc-sys-bank` (Rekening Bank), `acc-sys-ewallet` (E-Wallet)
- **Kategori Pemasukan**: `cat-sys-salary`, `cat-sys-freelance`, `cat-sys-bonus`, `cat-sys-investment`, `cat-sys-other-income`
- **Kategori Pengeluaran**: `cat-sys-food`, `cat-sys-transport`, `cat-sys-bills`, `cat-sys-shopping`, `cat-sys-entertainment`, `cat-sys-health`, `cat-sys-education`, `cat-sys-other-expense`

---

## 6. Contoh Minimal Payload Valid untuk Integrasi Eksternal

```json
{
  "appName": "Finora",
  "backupFormatVersion": 2,
  "dbSchemaVersion": 3,
  "exportedAt": "2026-12-05T03:52:11.000Z",
  "checksum": {
    "algorithm": "SHA-256",
    "value": "<hitung sha256 dari canonicalStringify(payload)>"
  },
  "payload": {
    "accounts": [
      {
        "id": "acc-sys-cash",
        "name": "Tunai",
        "type": "cash",
        "provider": "Kas Tunai",
        "initialBalance": 0,
        "icon": "wallet",
        "color": "#10B981",
        "note": "",
        "isSystem": true,
        "isArchived": false,
        "sortOrder": 1,
        "createdAt": "2026-12-05T03:52:11.000Z",
        "updatedAt": "2026-12-05T03:52:11.000Z"
      }
    ],
    "accountTransfers": [],
    "categories": [
      {
        "id": "cat-sys-food",
        "name": "Makanan & Minuman",
        "type": "expense",
        "icon": "utensils",
        "color": "#F59E0B",
        "isSystem": true,
        "isArchived": false,
        "sortOrder": 1,
        "createdAt": "2026-12-05T03:52:11.000Z",
        "updatedAt": "2026-12-05T03:52:11.000Z"
      }
    ],
    "transactions": [
      {
        "id": "550e8400-e29b-41d4-a716-446655440000",
        "type": "expense",
        "amount": 35000,
        "categoryId": "cat-sys-food",
        "accountId": "acc-sys-cash",
        "date": "2026-12-05",
        "note": "Makan siang dari app eksternal",
        "paymentMethod": "cash",
        "recurringRuleId": null,
        "recurringOccurrenceDate": null,
        "createdAt": "2026-12-05T03:52:11.000Z",
        "updatedAt": "2026-12-05T03:52:11.000Z"
      }
    ],
    "budgets": [],
    "financialGoals": [],
    "goalContributions": [],
    "recurringTransactions": [],
    "debts": [],
    "debtPayments": [],
    "appSettings": []
  }
}
```

---

## 7. Proses Validasi Impor & Pemulihan (5 Gerbang)

Sebelum menampilkan pratinjau apa pun, `backupService.inspectBackupContent()` menjalankan **5 gerbang validasi berurutan**:

| Gerbang | Pemeriksaan | Penolakan Jika Gagal |
|---|---|---|
| **Gate 1 — File Guard** | Ekstensi `.json` (termasuk `.enc.json` setelah didekripsi) dan ukuran `0 < size <= 25 MB`. | Menolak file kosong, non-JSON, atau > 25 MB. |
| **Gate 2 — Safe Parse & Sanitization** | `JSON.parse` dalam `try/catch` serta menolak kunci `__proto__`, `constructor`, atau `prototype`. | Menolak sintaks rusak atau kunci berbahaya. |
| **Gate 3 — Envelope & Version Check** | `appName === 'Finora'`, `backupFormatVersion` (`1` atau `2`), dan `dbSchemaVersion <= CURRENT_DB_SCHEMA_VERSION`. | Menolak file bukan Finora atau versi lebih baru. |
| **Gate 4 — SHA-256 Integrity Check** | Hitung ulang SHA-256 dari `canonicalStringify(payload)` dan cocokkan dengan `checksum.value`. | Menolak file yang terpotong atau termodifikasi. |
| **Gate 5 — Zod `.strict()` & Referential Check** | Validasi ketat seluruh 11 tabel dan integritas referensi (`accountId`, `categoryId`, `goalId`, `debtId`, keunikan anggaran). | Menampilkan rincian field yang melanggar aturan. |

### Mode Pemulihan
- **`Replace All`**: Mengosongkan tabel lokal lalu menulis penuh isi backup dalam satu transaksi Dexie atomik (`TIMPA` confirmation required).
- **`Merge`**: Menggabungkan data dengan opsi `skip_existing` atau `overwrite_existing` berdasarkan `id` dan kunci unik anggaran `(categoryId, month)`. Seluruh penulisan berjalan atomik dengan *full rollback* jika gagal.
