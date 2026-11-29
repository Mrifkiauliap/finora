import { format } from 'date-fns';
import { CURRENT_DB_SCHEMA_VERSION, db, type FinoraDatabase } from '@/db/database';
import { migrateBackupPayloadV1ToV2 } from '@/db/migration';
import { buildDefaultAppSettings } from '@/db/seed';
import type {
  BackupEnvelopeV2,
  BackupPayloadV2,
  BudgetRecord,
} from '@/db/types';
import {
  canonicalStringify,
  computeSha256Hex,
  hasDangerousPrototypeKeys,
  objectHasDangerousKeys,
} from '@/domain/canonicalJson';
import { MAX_BACKUP_FILE_BYTES } from '@/domain/constants';
import {
  BackupEnvelopeV1Schema,
  BackupEnvelopeV2Schema,
} from '@/schemas/backupSchema';
import { err, mapDexieError, mapZodError, ok, type ServiceResult } from './errors';

export interface BackupPreview {
  envelope: BackupEnvelopeV2;
  exportedAt: string;
  backupFormatVersion: number;
  dbSchemaVersion: number;
  migratedFromV1: boolean;
  counts: {
    accounts: number;
    accountTransfers: number;
    transactions: number;
    categories: number;
    budgets: number;
    financialGoals: number;
    goalContributions: number;
    recurringTransactions: number;
    appSettings: number;
  };
  transactionDateRange: { minDate: string | null; maxDate: string | null };
  existingLocalCounts: {
    accounts: number;
    transactions: number;
    categories: number;
    budgets: number;
    financialGoals: number;
  };
  conflicts: {
    duplicateIdsCount: number;
    budgetBusinessKeyConflicts: number;
  };
}

export type RestoreMode =
  | { mode: 'replace'; confirmationText: string }
  | {
      mode: 'merge';
      conflictStrategy: 'skip_existing' | 'overwrite_existing';
      overwriteSettings?: boolean;
    };

export interface RestoreSummary {
  mode: 'replace' | 'merge';
  insertedOrUpdatedCounts: {
    accounts: number;
    accountTransfers: number;
    transactions: number;
    categories: number;
    budgets: number;
    financialGoals: number;
    goalContributions: number;
    recurringTransactions: number;
  };
  skippedCount: number;
}

export async function exportBackupJson(
  database: FinoraDatabase = db
): Promise<
  ServiceResult<{
    filename: string;
    jsonText: string;
    blob: Blob;
    envelope: BackupEnvelopeV2;
  }>
> {
  try {
    const exportedAt = new Date().toISOString();

    const payload = await database.transaction(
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
      async (): Promise<BackupPayloadV2> => {
        const [
          accounts,
          accountTransfers,
          transactions,
          categories,
          budgets,
          financialGoals,
          goalContributions,
          recurringTransactions,
          debts,
          debtPayments,
          currentSettings,
        ] = await Promise.all([
          database.accounts.toArray(),
          database.accountTransfers.toArray(),
          database.transactions.toArray(),
          database.categories.toArray(),
          database.budgets.toArray(),
          database.financialGoals.toArray(),
          database.goalContributions.toArray(),
          database.recurringTransactions.toArray(),
          database.debts.toArray(),
          database.debtPayments.toArray(),
          database.appSettings.get('default'),
        ]);

        const updatedSettings = {
          ...(currentSettings ?? buildDefaultAppSettings(exportedAt)),
          schemaMetaVersion: CURRENT_DB_SCHEMA_VERSION,
          lastBackupAt: exportedAt,
          updatedAt: exportedAt,
        };
        await database.appSettings.put(updatedSettings);

        return {
          accounts,
          accountTransfers,
          transactions,
          categories,
          budgets,
          financialGoals,
          goalContributions,
          recurringTransactions,
          debts,
          debtPayments,
          appSettings: [updatedSettings],
        };
      }
    );

    const canonicalPayload = canonicalStringify(payload);
    const sha256 = await computeSha256Hex(canonicalPayload);

    const envelope: BackupEnvelopeV2 = {
      appName: 'Finora',
      backupFormatVersion: 2,
      dbSchemaVersion: CURRENT_DB_SCHEMA_VERSION,
      exportedAt,
      checksum: {
        algorithm: 'SHA-256',
        value: sha256,
      },
      payload,
    };

    const jsonText = JSON.stringify(envelope, null, 2);
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const filename = `finora-backup-${format(new Date(), 'yyyy-MM-dd-HHmm')}.json`;

    return ok({ filename, jsonText, blob, envelope });
  } catch (error) {
    if (error instanceof Error && error.message.includes('crypto.subtle')) {
      return err(
        'INTEGRITY_ERROR',
        'Fitur checksum SHA-256 memerlukan konteks aman HTTPS atau localhost.'
      );
    }
    return mapDexieError(error);
  }
}

/**
 * Menjalankan 5 gerbang validasi impor backup (v1 maupun v2) tanpa memodifikasi database.
 */
export async function inspectBackupContent(
  rawText: string,
  meta: { name: string; size: number },
  database: FinoraDatabase = db
): Promise<ServiceResult<BackupPreview>> {
  // Gate 1: File guard
  if (!meta.name.toLowerCase().endsWith('.json')) {
    return err('VALIDATION_ERROR', 'Format berkas harus berekstensi .json.');
  }
  if (meta.size <= 0 || meta.size > MAX_BACKUP_FILE_BYTES) {
    return err(
      'VALIDATION_ERROR',
      'Ukuran berkas tidak valid atau melebihi batas maksimal 25 MB.'
    );
  }

  // Gate 2: Safe JSON parse & prototype pollution protection
  if (hasDangerousPrototypeKeys(rawText)) {
    return err(
      'INTEGRITY_ERROR',
      'Berkas JSON ditolak karena mengandung properti objek berbahaya.'
    );
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(rawText);
  } catch {
    return err('VALIDATION_ERROR', 'Berkas bukan sintaks JSON yang valid.');
  }

  if (objectHasDangerousKeys(parsedRaw)) {
    return err(
      'INTEGRITY_ERROR',
      'Berkas JSON ditolak karena mengandung kunci prototipe tidak aman.'
    );
  }

  // Gate 3: Envelope & Version check
  if (typeof parsedRaw !== 'object' || parsedRaw === null) {
    return err('VALIDATION_ERROR', 'Struktur root JSON harus berupa objek.');
  }
  const obj = parsedRaw as Record<string, unknown>;
  if (obj.appName !== 'Finora') {
    return err('VALIDATION_ERROR', 'Berkas ini bukan cadangan resmi aplikasi Finora.');
  }

  const formatVersion = obj.backupFormatVersion;
  const schemaVersion = Number(obj.dbSchemaVersion);

  if (
    (formatVersion !== 1 && formatVersion !== 2) ||
    !Number.isFinite(schemaVersion) ||
    schemaVersion > CURRENT_DB_SCHEMA_VERSION
  ) {
    return err(
      'UNSUPPORTED_VERSION',
      'Versi format atau skema backup berasal dari versi aplikasi yang lebih baru dan tidak didukung.'
    );
  }

  let normalizedEnvelope: BackupEnvelopeV2;
  let migratedFromV1 = false;
  let originalFormatVersion = 2;
  let originalSchemaVersion: number = CURRENT_DB_SCHEMA_VERSION;

  if (formatVersion === 1) {
    if (schemaVersion > 1) {
      return err(
        'UNSUPPORTED_VERSION',
        'Versi skema backup v1 tidak valid.'
      );
    }

    const parsedV1 = BackupEnvelopeV1Schema.safeParse(parsedRaw);
    if (!parsedV1.success) {
      return mapZodError(parsedV1.error);
    }

    const v1Envelope = parsedV1.data;
    try {
      const recalculated = await computeSha256Hex(canonicalStringify(v1Envelope.payload));
      if (recalculated !== v1Envelope.checksum.value) {
        return err(
          'CHECKSUM_MISMATCH',
          'Checksum SHA-256 tidak cocok. Berkas backup kemungkinan rusak, terpotong, atau telah dimodifikasi.'
        );
      }
    } catch {
      return err(
        'INTEGRITY_ERROR',
        'Gagal memverifikasi checksum SHA-256 (pastikan diakses lewat HTTPS atau localhost).'
      );
    }

    const migratedPayload = migrateBackupPayloadV1ToV2(v1Envelope.payload);
    const validatedMigrated = BackupEnvelopeV2Schema.safeParse({
      appName: 'Finora',
      backupFormatVersion: 2,
      dbSchemaVersion: CURRENT_DB_SCHEMA_VERSION,
      exportedAt: v1Envelope.exportedAt,
      checksum: v1Envelope.checksum,
      payload: migratedPayload,
    });

    if (!validatedMigrated.success) {
      return mapZodError(validatedMigrated.error);
    }

    normalizedEnvelope = validatedMigrated.data;
    migratedFromV1 = true;
    originalFormatVersion = 1;
    originalSchemaVersion = v1Envelope.dbSchemaVersion;
  } else {
    const parsedV2 = BackupEnvelopeV2Schema.safeParse(parsedRaw);
    if (!parsedV2.success) {
      return mapZodError(parsedV2.error);
    }

    const v2Envelope = parsedV2.data;
    try {
      const recalculated = await computeSha256Hex(canonicalStringify(v2Envelope.payload));
      if (recalculated !== v2Envelope.checksum.value) {
        return err(
          'CHECKSUM_MISMATCH',
          'Checksum SHA-256 tidak cocok. Berkas backup kemungkinan rusak, terpotong, atau telah dimodifikasi.'
        );
      }
    } catch {
      return err(
        'INTEGRITY_ERROR',
        'Gagal memverifikasi checksum SHA-256 (pastikan diakses lewat HTTPS atau localhost).'
      );
    }

    normalizedEnvelope = v2Envelope;
    originalFormatVersion = v2Envelope.backupFormatVersion;
    originalSchemaVersion = v2Envelope.dbSchemaVersion;
  }

  // Build Restore Preview impact summary
  try {
    const [
      localAccounts,
      localTransfers,
      localTxs,
      localCats,
      localBudgets,
      localGoals,
      localContribs,
      localRecurrings,
    ] = await Promise.all([
      database.accounts.toArray(),
      database.accountTransfers.toArray(),
      database.transactions.toArray(),
      database.categories.toArray(),
      database.budgets.toArray(),
      database.financialGoals.toArray(),
      database.goalContributions.toArray(),
      database.recurringTransactions.toArray(),
    ]);

    const localIds = new Set<string>([
      ...localAccounts.map((x) => x.id),
      ...localTransfers.map((x) => x.id),
      ...localTxs.map((x) => x.id),
      ...localCats.map((x) => x.id),
      ...localBudgets.map((x) => x.id),
      ...localGoals.map((x) => x.id),
      ...localContribs.map((x) => x.id),
      ...localRecurrings.map((x) => x.id),
    ]);

    let duplicateIdsCount = 0;
    const incomingAllIds = [
      ...normalizedEnvelope.payload.accounts.map((x) => x.id),
      ...normalizedEnvelope.payload.accountTransfers.map((x) => x.id),
      ...normalizedEnvelope.payload.transactions.map((x) => x.id),
      ...normalizedEnvelope.payload.categories.map((x) => x.id),
      ...normalizedEnvelope.payload.budgets.map((x) => x.id),
      ...normalizedEnvelope.payload.financialGoals.map((x) => x.id),
      ...normalizedEnvelope.payload.goalContributions.map((x) => x.id),
      ...normalizedEnvelope.payload.recurringTransactions.map((x) => x.id),
    ];
    for (const id of incomingAllIds) {
      if (localIds.has(id)) duplicateIdsCount += 1;
    }

    const localBudgetKeyToId = new Map(
      localBudgets.map((b) => [`${b.categoryId}::${b.month}`, b.id])
    );
    let budgetBusinessKeyConflicts = 0;
    for (const b of normalizedEnvelope.payload.budgets) {
      const existingId = localBudgetKeyToId.get(`${b.categoryId}::${b.month}`);
      if (existingId && existingId !== b.id) {
        budgetBusinessKeyConflicts += 1;
      }
    }

    let minDate: string | null = null;
    let maxDate: string | null = null;
    for (const tx of normalizedEnvelope.payload.transactions) {
      if (!minDate || tx.date < minDate) minDate = tx.date;
      if (!maxDate || tx.date > maxDate) maxDate = tx.date;
    }

    return ok({
      envelope: normalizedEnvelope,
      exportedAt: normalizedEnvelope.exportedAt,
      backupFormatVersion: originalFormatVersion,
      dbSchemaVersion: originalSchemaVersion,
      migratedFromV1,
      counts: {
        accounts: normalizedEnvelope.payload.accounts.length,
        accountTransfers: normalizedEnvelope.payload.accountTransfers.length,
        transactions: normalizedEnvelope.payload.transactions.length,
        categories: normalizedEnvelope.payload.categories.length,
        budgets: normalizedEnvelope.payload.budgets.length,
        financialGoals: normalizedEnvelope.payload.financialGoals.length,
        goalContributions: normalizedEnvelope.payload.goalContributions.length,
        recurringTransactions: normalizedEnvelope.payload.recurringTransactions.length,
        appSettings: normalizedEnvelope.payload.appSettings.length,
      },
      transactionDateRange: { minDate, maxDate },
      existingLocalCounts: {
        accounts: localAccounts.length,
        transactions: localTxs.length,
        categories: localCats.length,
        budgets: localBudgets.length,
        financialGoals: localGoals.length,
      },
      conflicts: {
        duplicateIdsCount,
        budgetBusinessKeyConflicts,
      },
    });
  } catch (error) {
    return mapDexieError(error);
  }
}

export async function inspectBackupFile(
  file: File,
  database: FinoraDatabase = db
): Promise<ServiceResult<BackupPreview>> {
  if (file.size <= 0 || file.size > MAX_BACKUP_FILE_BYTES) {
    return err(
      'VALIDATION_ERROR',
      'Ukuran berkas tidak valid atau melebihi batas maksimal 25 MB.'
    );
  }
  const rawText = await file.text();
  return inspectBackupContent(rawText, { name: file.name, size: file.size }, database);
}

/**
 * Menjalankan pemulihan atomik Replace All atau Merge pada seluruh 9 tabel FinoraDB v2.
 */
export async function applyRestore(
  envelope: BackupEnvelopeV2,
  options: RestoreMode,
  database: FinoraDatabase = db
): Promise<ServiceResult<RestoreSummary>> {
  if (options.mode === 'replace' && options.confirmationText.trim() !== 'TIMPA') {
    return err(
      'VALIDATION_ERROR',
      'Konfirmasi tidak cocok. Ketik "TIMPA" dengan huruf kapital untuk mengganti seluruh data.',
      { confirmationText: ['Ketik TIMPA untuk melanjutkan.'] }
    );
  }

  try {
    const summary = await database.transaction(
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
      async (): Promise<RestoreSummary> => {
        const p = envelope.payload;
        const incomingDebts = p.debts ?? [];
        const incomingDebtPayments = p.debtPayments ?? [];

        if (options.mode === 'replace') {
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

          if (p.accounts.length > 0) await database.accounts.bulkAdd(p.accounts);
          if (p.accountTransfers.length > 0) {
            await database.accountTransfers.bulkAdd(p.accountTransfers);
          }
          if (p.categories.length > 0) await database.categories.bulkAdd(p.categories);
          if (p.transactions.length > 0) await database.transactions.bulkAdd(p.transactions);
          if (p.budgets.length > 0) await database.budgets.bulkAdd(p.budgets);
          if (p.financialGoals.length > 0) await database.financialGoals.bulkAdd(p.financialGoals);
          if (p.goalContributions.length > 0) {
            await database.goalContributions.bulkAdd(p.goalContributions);
          }
          if (p.recurringTransactions.length > 0) {
            await database.recurringTransactions.bulkAdd(p.recurringTransactions);
          }
          if (incomingDebts.length > 0) {
            await database.debts.bulkAdd(incomingDebts);
          }
          if (incomingDebtPayments.length > 0) {
            await database.debtPayments.bulkAdd(incomingDebtPayments);
          }
          if (p.appSettings.length > 0) {
            await database.appSettings.bulkAdd(
              p.appSettings.map((s) => ({
                ...s,
                schemaMetaVersion: CURRENT_DB_SCHEMA_VERSION,
              }))
            );
          } else {
            await database.appSettings.put(buildDefaultAppSettings(new Date().toISOString()));
          }

          return {
            mode: 'replace',
            insertedOrUpdatedCounts: {
              accounts: p.accounts.length,
              accountTransfers: p.accountTransfers.length,
              transactions: p.transactions.length,
              categories: p.categories.length,
              budgets: p.budgets.length,
              financialGoals: p.financialGoals.length,
              goalContributions: p.goalContributions.length,
              recurringTransactions: p.recurringTransactions.length,
            },
            skippedCount: 0,
          };
        }

        // Mode Merge
        const overwrite = options.conflictStrategy === 'overwrite_existing';
        let skippedCount = 0;
        const counts = {
          accounts: 0,
          accountTransfers: 0,
          transactions: 0,
          categories: 0,
          budgets: 0,
          financialGoals: 0,
          goalContributions: 0,
          recurringTransactions: 0,
        };

        // 0. Accounts: map conflicting name or id so accountId foreign keys stay clean
        const localAccounts = await database.accounts.toArray();
        const localAccById = new Map(localAccounts.map((a) => [a.id, a]));
        const localAccByName = new Map(
          localAccounts.map((a) => [a.name.trim().toLowerCase(), a])
        );
        const accountIdRemap = new Map<string, string>();

        for (const acc of p.accounts) {
          const byId = localAccById.get(acc.id);
          const byName = localAccByName.get(acc.name.trim().toLowerCase());

          if (byId) {
            if (overwrite) {
              await database.accounts.put(acc);
              counts.accounts += 1;
            } else {
              skippedCount += 1;
            }
            accountIdRemap.set(acc.id, byId.id);
          } else if (byName) {
            accountIdRemap.set(acc.id, byName.id);
            skippedCount += 1;
          } else {
            await database.accounts.add(acc);
            counts.accounts += 1;
            accountIdRemap.set(acc.id, acc.id);
          }
        }

        const resolveAccountId = (incomingAccId: string) =>
          accountIdRemap.get(incomingAccId) ?? incomingAccId;

        // 1. Categories
        const localCats = await database.categories.toArray();
        const localCatById = new Map(localCats.map((c) => [c.id, c]));
        const localCatByNameType = new Map(
          localCats.map((c) => [`${c.type}::${c.name.trim().toLowerCase()}`, c])
        );
        const categoryIdRemap = new Map<string, string>();

        for (const cat of p.categories) {
          const byId = localCatById.get(cat.id);
          const byName = localCatByNameType.get(
            `${cat.type}::${cat.name.trim().toLowerCase()}`
          );

          if (byId) {
            if (overwrite) {
              await database.categories.put(cat);
              counts.categories += 1;
            } else {
              skippedCount += 1;
            }
            categoryIdRemap.set(cat.id, byId.id);
          } else if (byName) {
            categoryIdRemap.set(cat.id, byName.id);
            skippedCount += 1;
          } else {
            await database.categories.add(cat);
            counts.categories += 1;
            categoryIdRemap.set(cat.id, cat.id);
          }
        }

        const resolveCategoryId = (incomingCatId: string) =>
          categoryIdRemap.get(incomingCatId) ?? incomingCatId;

        // 1b. Account Transfers
        const localTransferIds = new Set(
          (await database.accountTransfers.toArray()).map((tr) => tr.id)
        );
        for (const tr of p.accountTransfers) {
          const fromId = resolveAccountId(tr.fromAccountId);
          const toId = resolveAccountId(tr.toAccountId);
          if (fromId === toId) {
            skippedCount += 1;
            continue;
          }
          const normalized = { ...tr, fromAccountId: fromId, toAccountId: toId };
          if (localTransferIds.has(tr.id)) {
            if (overwrite) {
              await database.accountTransfers.put(normalized);
              counts.accountTransfers += 1;
            } else {
              skippedCount += 1;
            }
          } else {
            await database.accountTransfers.add(normalized);
            counts.accountTransfers += 1;
          }
        }

        // 2. Recurring rules
        const localRecurrings = new Set(
          (await database.recurringTransactions.toArray()).map((r) => r.id)
        );
        for (const r of p.recurringTransactions) {
          const normalized = {
            ...r,
            categoryId: resolveCategoryId(r.categoryId),
            accountId: resolveAccountId(r.accountId),
          };
          if (localRecurrings.has(r.id)) {
            if (overwrite) {
              await database.recurringTransactions.put(normalized);
              counts.recurringTransactions += 1;
            } else {
              skippedCount += 1;
            }
          } else {
            await database.recurringTransactions.add(normalized);
            counts.recurringTransactions += 1;
          }
        }

        // 3. Transactions
        const localTxIds = new Set(
          (await database.transactions.toArray()).map((t) => t.id)
        );
        for (const t of p.transactions) {
          const normalized = {
            ...t,
            categoryId: resolveCategoryId(t.categoryId),
            accountId: resolveAccountId(t.accountId),
          };
          if (localTxIds.has(t.id)) {
            if (overwrite) {
              await database.transactions.put(normalized);
              counts.transactions += 1;
            } else {
              skippedCount += 1;
            }
          } else {
            await database.transactions.add(normalized);
            counts.transactions += 1;
          }
        }

        // 4. Budgets
        const localBudgets = await database.budgets.toArray();
        const localBudgetById = new Map(localBudgets.map((b) => [b.id, b]));
        const localBudgetByKey = new Map(
          localBudgets.map((b) => [`${b.categoryId}::${b.month}`, b])
        );

        for (const b of p.budgets) {
          const mappedCatId = resolveCategoryId(b.categoryId);
          const key = `${mappedCatId}::${b.month}`;
          const existingById = localBudgetById.get(b.id);
          const existingByKey = localBudgetByKey.get(key);
          const conflictRecord: BudgetRecord | undefined = existingById ?? existingByKey;

          if (conflictRecord) {
            if (overwrite) {
              const updatedBudget: BudgetRecord = {
                ...b,
                id: conflictRecord.id,
                categoryId: mappedCatId,
              };
              await database.budgets.put(updatedBudget);
              counts.budgets += 1;
            } else {
              skippedCount += 1;
            }
          } else {
            const addedBudget: BudgetRecord = { ...b, categoryId: mappedCatId };
            await database.budgets.add(addedBudget);
            localBudgetByKey.set(key, addedBudget);
            counts.budgets += 1;
          }
        }

        // 5. Financial Goals & Contributions
        const localGoalIds = new Set(
          (await database.financialGoals.toArray()).map((g) => g.id)
        );
        for (const g of p.financialGoals) {
          if (localGoalIds.has(g.id)) {
            if (overwrite) {
              await database.financialGoals.put(g);
              counts.financialGoals += 1;
            } else {
              skippedCount += 1;
            }
          } else {
            await database.financialGoals.add(g);
            counts.financialGoals += 1;
          }
        }

        const localContribIds = new Set(
          (await database.goalContributions.toArray()).map((c) => c.id)
        );
        for (const c of p.goalContributions) {
          if (localContribIds.has(c.id)) {
            if (overwrite) {
              await database.goalContributions.put(c);
              counts.goalContributions += 1;
            } else {
              skippedCount += 1;
            }
          } else {
            await database.goalContributions.add(c);
            counts.goalContributions += 1;
          }
        }

        // Recompute goal currentAmount on merge to preserve RULE-018 invariant
        if (counts.goalContributions > 0 || counts.financialGoals > 0) {
          const allGoals = await database.financialGoals.toArray();
          const allContribs = await database.goalContributions.toArray();
          const sumByGoal = new Map<string, number>();
          for (const c of allContribs) {
            sumByGoal.set(c.goalId, (sumByGoal.get(c.goalId) ?? 0) + c.amount);
          }
          for (const g of allGoals) {
            const computed = Math.max(0, sumByGoal.get(g.id) ?? 0);
            const nextStatus =
              computed >= g.targetAmount
                ? 'completed'
                : g.status === 'completed'
                  ? 'active'
                  : g.status;
            if (computed !== g.currentAmount || nextStatus !== g.status) {
              await database.financialGoals.put({
                ...g,
                currentAmount: computed,
                status: nextStatus,
              });
            }
          }
        }

        // 5b. Debts & Debt Payments
        const localDebtIds = new Set(
          (await database.debts.toArray()).map((d) => d.id)
        );
        for (const d of incomingDebts) {
          if (localDebtIds.has(d.id)) {
            if (overwrite) {
              await database.debts.put(d);
            } else {
              skippedCount += 1;
            }
          } else {
            await database.debts.add(d);
          }
        }

        const localDebtPaymentIds = new Set(
          (await database.debtPayments.toArray()).map((dp) => dp.id)
        );
        for (const dp of incomingDebtPayments) {
          const normalizedPayment = {
            ...dp,
            accountId: dp.accountId ? resolveAccountId(dp.accountId) : null,
          };
          if (localDebtPaymentIds.has(dp.id)) {
            if (overwrite) {
              await database.debtPayments.put(normalizedPayment);
            } else {
              skippedCount += 1;
            }
          } else {
            await database.debtPayments.add(normalizedPayment);
          }
        }

        // 6. Optional settings overwrite in Merge mode
        if (options.overwriteSettings && p.appSettings[0]) {
          await database.appSettings.put({
            ...p.appSettings[0],
            schemaMetaVersion: CURRENT_DB_SCHEMA_VERSION,
          });
        }

        return {
          mode: 'merge',
          insertedOrUpdatedCounts: counts,
          skippedCount,
        };
      }
    );

    return ok(summary);
  } catch (error) {
    return mapDexieError(error);
  }
}
