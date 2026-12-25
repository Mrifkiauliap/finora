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

export interface SyncDeltaPayload {
  upserts: Partial<{ [K in SyncableTableName]: SyncTableRecordsMap[K][] }>;
  deletes: Partial<Record<SyncableTableName, string[]>>;
}

export type LiveSyncStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'syncing'
  | 'error';

export interface LiveSyncConfig {
  serverUrl: string;
  token: string;
  enabled: boolean;
  deviceId: string;
  deviceName: string;
  lastServerSeq: number;
  lastSyncedAt: string | null;
}

export interface LiveSyncOutboxItem {
  id: string;
  createdAt: string;
  delta: SyncDeltaPayload;
}

export type LiveSyncWireMessage =
  | {
      type: 'sync:hello';
      deviceId: string;
      deviceName: string;
      lastSeq: number;
    }
  | {
      type: 'sync:welcome';
      seq: number;
      peerCount: number;
      snapshot?: Partial<{ [K in SyncableTableName]: SyncTableRecordsMap[K][] }>;
      tombstones?: Partial<Record<SyncableTableName, Array<{ id: string; deletedAt: string }>>>;
    }
  | {
      type: 'sync:delta';
      clientMsgId: string;
      deviceId: string;
      sentAt: string;
      delta: SyncDeltaPayload;
    }
  | {
      type: 'sync:delta_broadcast';
      seq: number;
      originDeviceId: string;
      sentAt: string;
      delta: SyncDeltaPayload;
    }
  | {
      type: 'sync:snapshot_push';
      clientMsgId: string;
      deviceId: string;
      sentAt: string;
      snapshot: Partial<{ [K in SyncableTableName]: SyncTableRecordsMap[K][] }>;
    }
  | {
      type: 'sync:snapshot_broadcast';
      seq: number;
      originDeviceId: string;
      sentAt: string;
      snapshot: Partial<{ [K in SyncableTableName]: SyncTableRecordsMap[K][] }>;
    }
  | {
      type: 'sync:ack';
      clientMsgId: string;
      seq: number;
    }
  | {
      type: 'sync:peers';
      peerCount: number;
    }
  | {
      type: 'sync:error';
      message: string;
    };

export function normalizeWebSocketUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('ws://') || trimmed.startsWith('wss://')) {
    return trimmed;
  }
  if (trimmed.startsWith('http://')) {
    return `ws://${trimmed.slice('http://'.length)}`;
  }
  if (trimmed.startsWith('https://')) {
    return `wss://${trimmed.slice('https://'.length)}`;
  }
  return `ws://${trimmed}`;
}

export function parsePairingUri(raw: string): { serverUrl: string; token: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    // Support both finora-sync://ws://192.168.1.10:4567?token=abc and ws://192.168.1.10:4567?token=abc
    const normalized = trimmed.startsWith('finora-sync://')
      ? trimmed.slice('finora-sync://'.length)
      : trimmed;
    const url = new URL(normalizeWebSocketUrl(normalized));
    const token = url.searchParams.get('token') ?? '';
    url.searchParams.delete('token');
    const cleanUrl = url.toString().replace(/\/$/, '');
    if (!token) return null;
    return { serverUrl: cleanUrl, token };
  } catch {
    return null;
  }
}

export function buildWebSocketConnectUrl(serverUrl: string, token: string): string {
  const url = new URL(normalizeWebSocketUrl(serverUrl));
  url.searchParams.set('token', token.trim());
  return url.toString();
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
