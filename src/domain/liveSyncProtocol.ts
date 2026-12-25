import type {
  AccountRecord,
  AccountTransferRecord,
  BudgetRecord,
  CategoryRecord,
  DebtPaymentRecord,
  DebtRecord,
  FinancialGoalRecord,
  GoalContributionRecord,
  RecurringTransactionRecord,
  TransactionRecord,
} from '@/db/types';

export const SYNCABLE_TABLES = [
  'accounts',
  'accountTransfers',
  'transactions',
  'categories',
  'budgets',
  'financialGoals',
  'goalContributions',
  'recurringTransactions',
  'debts',
  'debtPayments',
] as const;

export type SyncableTableName = (typeof SYNCABLE_TABLES)[number];

export interface SyncTableRecordsMap {
  accounts: AccountRecord;
  accountTransfers: AccountTransferRecord;
  transactions: TransactionRecord;
  categories: CategoryRecord;
  budgets: BudgetRecord;
  financialGoals: FinancialGoalRecord;
  goalContributions: GoalContributionRecord;
  recurringTransactions: RecurringTransactionRecord;
  debts: DebtRecord;
  debtPayments: DebtPaymentRecord;
}

export type SyncSnapshotMap = Partial<{
  [K in SyncableTableName]: SyncTableRecordsMap[K][];
}>;

export interface SyncDeltaPayload {
  upserts: SyncSnapshotMap;
  deletes: Partial<Record<SyncableTableName, string[]>>;
}

export type LiveSyncRole = 'host' | 'client';

export type LiveSyncStatus =
  | 'off'
  | 'starting'
  | 'hosting'
  | 'connecting'
  | 'waiting_host'
  | 'connected'
  | 'syncing'
  | 'reconnecting'
  | 'error';

export interface ConnectedPeerInfo {
  deviceId: string;
  deviceName: string;
  role: LiveSyncRole;
  connectedAt: string;
  lastSeenAt: string;
}

export interface LiveSyncConfig {
  enabled: boolean;
  role: LiveSyncRole;
  roomCode: string;
  relayIndex: number;
  deviceId: string;
  deviceName: string;
  lastSyncedAt: string | null;
}

export interface EncryptedEnvelope {
  v: 1;
  iv: string;
  ct: string;
}

export interface EncryptedChunkEnvelope {
  v: 2;
  tid: string;
  iv: string;
  i: number;
  n: number;
  d: string;
}

export type LiveSyncWireMessage =
  | {
      type: 'sync:host_online';
      senderId: string;
      deviceName: string;
    }
  | {
      type: 'sync:hello';
      senderId: string;
      deviceName: string;
    }
  | {
      type: 'sync:welcome';
      senderId: string;
      targetDeviceId: string;
      hostDeviceName: string;
      peers: ConnectedPeerInfo[];
      snapshot: SyncSnapshotMap;
    }
  | {
      type: 'sync:delta';
      senderId: string;
      msgId: string;
      sentAt: string;
      delta: SyncDeltaPayload;
    }
  | {
      type: 'sync:snapshot';
      senderId: string;
      msgId: string;
      sentAt: string;
      snapshot: SyncSnapshotMap;
    }
  | {
      type: 'sync:peers';
      senderId: string;
      peers: ConnectedPeerInfo[];
    }
  | {
      type: 'sync:heartbeat';
      senderId: string;
      role: LiveSyncRole;
      deviceName: string;
    }
  | {
      type: 'sync:bye';
      senderId: string;
    };

// Unambiguous uppercase alphanumeric set (excludes 0, O, 1, I)
const ROOM_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function generateRoomCode(): string {
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let raw = '';
  for (let i = 0; i < 16; i++) {
    raw += ROOM_CODE_ALPHABET[(bytes[i] ?? 0) % ROOM_CODE_ALPHABET.length];
  }
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}`;
}

export function normalizeRoomCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const withoutScheme = trimmed.replace(/^finora-room:\/\//i, '').split(/[?#]/)[0] ?? '';
  const cleaned = withoutScheme.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleaned.length < 8 || cleaned.length > 24) return '';
  if (cleaned.length === 16) {
    return `${cleaned.slice(0, 4)}-${cleaned.slice(4, 8)}-${cleaned.slice(8, 12)}-${cleaned.slice(12, 16)}`;
  }
  if (cleaned.length === 12) {
    return `${cleaned.slice(0, 4)}-${cleaned.slice(4, 8)}-${cleaned.slice(8, 12)}`;
  }
  if (cleaned.length === 8) {
    return `${cleaned.slice(0, 4)}-${cleaned.slice(4)}`;
  }
  return cleaned;
}

export function parseRoomPairingInput(raw: string): { roomCode: string; relayIndex: number } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const roomCode = normalizeRoomCode(trimmed);
  if (!roomCode) return null;

  let relayIndex = 0;
  const queryStart = trimmed.indexOf('?');
  if (queryStart >= 0) {
    try {
      const params = new URLSearchParams(trimmed.slice(queryStart + 1));
      const r = Number.parseInt(params.get('r') ?? '0', 10);
      if (Number.isInteger(r) && r >= 0 && r < 4) {
        relayIndex = r;
      }
    } catch {
      relayIndex = 0;
    }
  }
  return { roomCode, relayIndex };
}

export function isValidRoomCode(raw: string): boolean {
  return normalizeRoomCode(raw).length >= 8;
}

export function buildRoomPairingUri(roomCode: string, relayIndex = 0): string {
  const normalized = normalizeRoomCode(roomCode);
  if (!normalized) return '';
  return relayIndex > 0 ? `finora-room://${normalized}?r=${relayIndex}` : `finora-room://${normalized}`;
}

export function isEncryptedEnvelope(value: unknown): value is EncryptedEnvelope {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    candidate.v === 1 &&
    typeof candidate.iv === 'string' &&
    candidate.iv.length > 0 &&
    typeof candidate.ct === 'string' &&
    candidate.ct.length > 0
  );
}

export function isEncryptedChunkEnvelope(value: unknown): value is EncryptedChunkEnvelope {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    candidate.v === 2 &&
    typeof candidate.tid === 'string' &&
    candidate.tid.length > 0 &&
    typeof candidate.iv === 'string' &&
    candidate.iv.length > 0 &&
    typeof candidate.i === 'number' &&
    typeof candidate.n === 'number' &&
    candidate.n > 0 &&
    candidate.n <= 256 &&
    candidate.i >= 0 &&
    candidate.i < candidate.n &&
    typeof candidate.d === 'string'
  );
}

export function isDeltaEmpty(delta: SyncDeltaPayload): boolean {
  for (const table of SYNCABLE_TABLES) {
    if ((delta.upserts[table]?.length ?? 0) > 0) return false;
    if ((delta.deletes[table]?.length ?? 0) > 0) return false;
  }
  return true;
}

export function getRecordTimestamp(record: { updatedAt?: string; createdAt?: string }): string {
  return record.updatedAt ?? record.createdAt ?? '';
}

export function mergeDeltaIntoOutbox(
  existing: SyncDeltaPayload,
  incoming: SyncDeltaPayload
): SyncDeltaPayload {
  const next: SyncDeltaPayload = {
    upserts: { ...existing.upserts },
    deletes: { ...existing.deletes },
  };

  for (const table of SYNCABLE_TABLES) {
    const upsertMap = new Map<string, SyncTableRecordsMap[typeof table]>();
    for (const rec of existing.upserts[table] ?? []) {
      upsertMap.set(rec.id, rec);
    }
    const deleteSet = new Set<string>(existing.deletes[table] ?? []);

    for (const rec of incoming.upserts[table] ?? []) {
      upsertMap.set(rec.id, rec);
      deleteSet.delete(rec.id);
    }
    for (const id of incoming.deletes[table] ?? []) {
      upsertMap.delete(id);
      deleteSet.add(id);
    }

    if (upsertMap.size > 0) {
      (next.upserts as Record<string, unknown[]>)[table] = Array.from(upsertMap.values());
    } else {
      delete next.upserts[table];
    }

    if (deleteSet.size > 0) {
      next.deletes[table] = Array.from(deleteSet);
    } else {
      delete next.deletes[table];
    }
  }

  return next;
}
