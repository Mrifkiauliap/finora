import { db, type FinoraDatabase } from '@/db/database';
import {
  buildDefaultAccounts,
  buildDefaultAppSettings,
  buildSystemCategories,
} from '@/db/seed';
import type { AppSettingsRecord } from '@/db/types';
import {
  generatePinSalt,
  hashPin,
  isValidPinFormat,
  verifyPin,
} from '@/lib/pinCrypto';
import { UpdateSettingsSchema, type UpdateSettingsInput } from '@/schemas/settingsSchema';
import {
  err,
  mapDexieError,
  mapZodError,
  ok,
  ServiceDomainError,
  type ServiceResult,
} from './errors';

export async function getSettings(
  database: FinoraDatabase = db
): Promise<ServiceResult<AppSettingsRecord>> {
  try {
    const existing = await database.appSettings.get('default');
    if (existing) {
      return ok(existing);
    }
    const seeded = buildDefaultAppSettings(new Date().toISOString());
    await database.appSettings.put(seeded);
    return ok(seeded);
  } catch (error) {
    return mapDexieError(error);
  }
}

export async function updateSettings(
  patch: UpdateSettingsInput,
  database: FinoraDatabase = db
): Promise<ServiceResult<AppSettingsRecord>> {
  const parsed = UpdateSettingsSchema.safeParse(patch);
  if (!parsed.success) {
    return mapZodError(parsed.error);
  }

  try {
    const updated = await database.transaction('rw', database.appSettings, async () => {
      const nowIso = new Date().toISOString();
      const current =
        (await database.appSettings.get('default')) ?? buildDefaultAppSettings(nowIso);
      const next: AppSettingsRecord = {
        ...current,
        ...parsed.data,
        updatedAt: nowIso,
      };
      await database.appSettings.put(next);
      return next;
    });
    return ok(updated);
  } catch (error) {
    return mapDexieError(error);
  }
}

export async function setAppPin(
  input: {
    newPin: string;
    currentPin?: string;
    autoLockMinutes?: number;
  },
  database: FinoraDatabase = db
): Promise<ServiceResult<AppSettingsRecord>> {
  if (!isValidPinFormat(input.newPin)) {
    return err('VALIDATION_ERROR', 'PIN harus terdiri dari 4 hingga 6 digit angka.', {
      newPin: ['Gunakan 4–6 digit angka.'],
    });
  }

  if (
    input.autoLockMinutes !== undefined &&
    (!Number.isInteger(input.autoLockMinutes) ||
      input.autoLockMinutes < 0 ||
      input.autoLockMinutes > 120)
  ) {
    return err('VALIDATION_ERROR', 'Durasi auto-lock harus antara 0 hingga 120 menit.');
  }

  try {
    const salt = generatePinSalt();
    const hashed = await hashPin(input.newPin, salt);

    const nowIso = new Date().toISOString();
    const current =
      (await database.appSettings.get('default')) ?? buildDefaultAppSettings(nowIso);

    if (current.pinLockEnabled && current.pinHash && current.pinSalt) {
      const currentValid = await verifyPin(
        input.currentPin ?? '',
        current.pinSalt,
        current.pinHash
      );
      if (!currentValid) {
        return err('VALIDATION_ERROR', 'PIN lama tidak cocok.', {
          currentPin: ['PIN lama salah.'],
        });
      }
    }

    const updated = await database.transaction('rw', database.appSettings, async () => {
      const latest =
        (await database.appSettings.get('default')) ?? buildDefaultAppSettings(nowIso);
      const next: AppSettingsRecord = {
        ...latest,
        pinLockEnabled: true,
        pinHash: hashed,
        pinSalt: salt,
        pinAutoLockMinutes: input.autoLockMinutes ?? latest.pinAutoLockMinutes ?? 5,
        updatedAt: new Date().toISOString(),
      };
      await database.appSettings.put(next);
      return next;
    });

    return ok(updated);
  } catch (error) {
    return mapDexieError(error);
  }
}

export async function disableAppPin(
  currentPin: string,
  database: FinoraDatabase = db
): Promise<ServiceResult<AppSettingsRecord>> {
  try {
    const nowIso = new Date().toISOString();
    const current =
      (await database.appSettings.get('default')) ?? buildDefaultAppSettings(nowIso);

    if (current.pinLockEnabled && current.pinHash && current.pinSalt) {
      const currentValid = await verifyPin(currentPin, current.pinSalt, current.pinHash);
      if (!currentValid) {
        return err('VALIDATION_ERROR', 'PIN saat ini tidak cocok.', {
          currentPin: ['PIN salah.'],
        });
      }
    }

    const updated = await database.transaction('rw', database.appSettings, async () => {
      const latest =
        (await database.appSettings.get('default')) ?? buildDefaultAppSettings(nowIso);
      const next: AppSettingsRecord = {
        ...latest,
        pinLockEnabled: false,
        pinHash: null,
        pinSalt: null,
        updatedAt: new Date().toISOString(),
      };
      await database.appSettings.put(next);
      return next;
    });

    return ok(updated);
  } catch (error) {
    return mapDexieError(error);
  }
}

export async function verifyAppPin(
  pin: string,
  database: FinoraDatabase = db
): Promise<ServiceResult<{ valid: boolean }>> {
  if (!isValidPinFormat(pin)) {
    return ok({ valid: false });
  }

  try {
    const current = await database.appSettings.get('default');
    if (!current || !current.pinLockEnabled || !current.pinHash || !current.pinSalt) {
      throw new ServiceDomainError({
        code: 'BUSINESS_RULE_VIOLATION',
        message: 'Kunci PIN belum diaktifkan.',
      });
    }

    const valid = await verifyPin(pin, current.pinSalt, current.pinHash);
    return ok({ valid });
  } catch (error) {
    return mapDexieError(error);
  }
}

/**
 * FR-019 & SEC-010: Menghapus seluruh data lokal FinoraDB setelah konfirmasi ketik "HAPUS".
 */
export async function factoryResetDatabase(
  confirmationText: string,
  options: { reseedDefaultCategories: boolean } = { reseedDefaultCategories: true },
  database: FinoraDatabase = db
): Promise<ServiceResult<{ cleared: true }>> {
  if (confirmationText.trim() !== 'HAPUS') {
    return err(
      'VALIDATION_ERROR',
      'Konfirmasi tidak cocok. Ketik "HAPUS" dengan huruf kapital untuk menghapus seluruh data.',
      { confirmationText: ['Ketik HAPUS untuk mengonfirmasi.'] }
    );
  }

  try {
    await database.transaction(
      'rw',
      [
        database.accounts,
        database.accountTransfers,
        database.transactions,
        database.categories,
        database.budgets,
        database.financialGoals,
        database.goalContributions,
        database.recurringTransactions,
        database.debts,
        database.debtPayments,
        database.appSettings,
      ],
      async () => {
        await Promise.all([
          database.accounts.clear(),
          database.accountTransfers.clear(),
          database.transactions.clear(),
          database.categories.clear(),
          database.budgets.clear(),
          database.financialGoals.clear(),
          database.goalContributions.clear(),
          database.recurringTransactions.clear(),
          database.debts.clear(),
          database.debtPayments.clear(),
          database.appSettings.clear(),
        ]);

        const nowIso = new Date().toISOString();
        await database.appSettings.put(buildDefaultAppSettings(nowIso));
        await database.accounts.bulkPut(buildDefaultAccounts(nowIso));
        if (options.reseedDefaultCategories) {
          await database.categories.bulkPut(buildSystemCategories(nowIso));
        }
      }
    );
    return ok({ cleared: true });
  } catch (error) {
    return mapDexieError(error);
  }
}

/**
 * Menghapus seluruh riwayat transaksi (dan opsional transfer antar-akun) tanpa menghapus
 * akun, kategori, anggaran, target tabungan, jadwal tagihan berulang, utang/piutang, maupun pengaturan.
 */
export async function clearTransactionsOnly(
  confirmationText: string,
  options: { includeTransfers?: boolean } = { includeTransfers: false },
  database: FinoraDatabase = db
): Promise<ServiceResult<{ deletedTransactions: number; deletedTransfers: number }>> {
  if (confirmationText.trim() !== 'HAPUS TRANSAKSI') {
    return err(
      'VALIDATION_ERROR',
      'Konfirmasi tidak cocok. Ketik "HAPUS TRANSAKSI" dengan huruf kapital untuk menghapus seluruh transaksi.',
      { confirmationText: ['Ketik HAPUS TRANSAKSI untuk mengonfirmasi.'] }
    );
  }

  try {
    const includeTransfers = Boolean(options.includeTransfers);
    const result = await database.transaction(
      'rw',
      [database.transactions, database.accountTransfers, database.debtPayments],
      async () => {
        const deletedTransactions = await database.transactions.count();
        const deletedTransfers = includeTransfers
          ? await database.accountTransfers.count()
          : 0;

        await database.transactions.clear();

        if (includeTransfers) {
          await database.accountTransfers.clear();
        }

        // Putuskan tautan transactionId pada riwayat pembayaran utang/piutang agar tidak ada referensi yatim.
        await database.debtPayments.toCollection().modify((payment) => {
          if (payment.transactionId !== null) {
            payment.transactionId = null;
          }
        });

        return { deletedTransactions, deletedTransfers };
      }
    );
    return ok(result);
  } catch (error) {
    return mapDexieError(error);
  }
}
