import { db, type FinoraDatabase } from '@/db/database';
import {
  buildWebSocketConnectUrl,
  getRecordTimestamp,
  isDeltaEmpty,
  mergeDeltaIntoOutbox,
  SYNCABLE_TABLES,
  type LiveSyncConfig,
  type LiveSyncStatus,
  type LiveSyncWireMessage,
  type SyncableTableName,
  type SyncDeltaPayload,
  type SyncTableRecordsMap,
} from '@/domain/liveSyncProtocol';

const CONFIG_STORAGE_KEY = 'finora_live_sync_config_v1';
const OUTBOX_STORAGE_KEY = 'finora_live_sync_outbox_v1';

export interface LiveSyncStateSnapshot {
  config: LiveSyncConfig;
  status: LiveSyncStatus;
  peerCount: number;
  pendingOutboxCount: number;
  lastError: string | null;
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function detectDefaultDeviceName(): string {
  if (typeof navigator === 'undefined') return 'Perangkat Finora';
  const ua = navigator.userAgent || '';
  if (/Android|iPhone|iPad|iPod/i.test(ua)) return 'Ponsel Finora';
  return 'Laptop Finora';
}

export function getDefaultLiveSyncConfig(): LiveSyncConfig {
  return {
    serverUrl: '',
    token: '',
    enabled: false,
    deviceId: generateId(),
    deviceName: detectDefaultDeviceName(),
    lastServerSeq: 0,
    lastSyncedAt: null,
  };
}

export function loadLiveSyncConfig(): LiveSyncConfig {
  if (typeof window === 'undefined') return getDefaultLiveSyncConfig();
  try {
    const raw = window.localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) {
      const fresh = getDefaultLiveSyncConfig();
      window.localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(fresh));
      return fresh;
    }
    const parsed = JSON.parse(raw) as Partial<LiveSyncConfig>;
    return {
      ...getDefaultLiveSyncConfig(),
      ...parsed,
      deviceId: parsed.deviceId || generateId(),
      deviceName: parsed.deviceName || detectDefaultDeviceName(),
      lastServerSeq: typeof parsed.lastServerSeq === 'number' ? parsed.lastServerSeq : 0,
    };
  } catch {
    return getDefaultLiveSyncConfig();
  }
}

export function saveLiveSyncConfig(config: LiveSyncConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota / privacy errors
  }
}

function loadOutboxDelta(): SyncDeltaPayload {
  if (typeof window === 'undefined') return { upserts: {}, deletes: {} };
  try {
    const raw = window.localStorage.getItem(OUTBOX_STORAGE_KEY);
    if (!raw) return { upserts: {}, deletes: {} };
    const parsed = JSON.parse(raw) as SyncDeltaPayload;
    return {
      upserts: parsed?.upserts ?? {},
      deletes: parsed?.deletes ?? {},
    };
  } catch {
    return { upserts: {}, deletes: {} };
  }
}

function saveOutboxDelta(delta: SyncDeltaPayload): void {
  if (typeof window === 'undefined') return;
  try {
    if (isDeltaEmpty(delta)) {
      window.localStorage.removeItem(OUTBOX_STORAGE_KEY);
    } else {
      window.localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(delta));
    }
  } catch {
    // Ignore storage errors
  }
}

function countOutboxItems(delta: SyncDeltaPayload): number {
  let count = 0;
  for (const table of SYNCABLE_TABLES) {
    count += delta.upserts[table]?.length ?? 0;
    count += delta.deletes[table]?.length ?? 0;
  }
  return count;
}

export async function collectFullSnapshotFromDb(
  database: FinoraDatabase = db
): Promise<Partial<{ [K in SyncableTableName]: SyncTableRecordsMap[K][] }>> {
  const entries = await Promise.all(
    SYNCABLE_TABLES.map(async (table) => {
      const rows = await database.table(table).toArray();
      return [table, rows] as const;
    })
  );
  const snapshot: Partial<{ [K in SyncableTableName]: SyncTableRecordsMap[K][] }> = {};
  for (const [table, rows] of entries) {
    if (rows.length > 0) {
      (snapshot as Record<string, unknown[]>)[table] = rows;
    }
  }
  return snapshot;
}

export async function applyRemoteDeltaToDb(
  delta: SyncDeltaPayload,
  database: FinoraDatabase = db
): Promise<void> {
  if (isDeltaEmpty(delta)) return;

  const tables = SYNCABLE_TABLES.map((name) => database.table(name));
  await database.transaction('rw', tables, async () => {
    for (const tableName of SYNCABLE_TABLES) {
      const tbl = database.table(tableName);
      const upserts = delta.upserts[tableName] ?? [];
      if (upserts.length > 0) {
        const existingRows = await tbl.bulkGet(upserts.map((r) => r.id));
        const toPut: unknown[] = [];
        for (let i = 0; i < upserts.length; i++) {
          const incoming = upserts[i];
          if (!incoming) continue;
          const existing = existingRows[i] as
            | { updatedAt?: string; createdAt?: string }
            | undefined;
          if (!existing || getRecordTimestamp(existing) <= getRecordTimestamp(incoming)) {
            toPut.push(incoming);
          }
        }
        if (toPut.length > 0) {
          await tbl.bulkPut(toPut);
        }
      }

      const deletes = delta.deletes[tableName] ?? [];
      if (deletes.length > 0) {
        await tbl.bulkDelete(deletes);
      }
    }
  });
}

export async function applyRemoteSnapshotToDb(
  snapshot: Partial<{ [K in SyncableTableName]: SyncTableRecordsMap[K][] }>,
  tombstones?: Partial<Record<SyncableTableName, Array<{ id: string; deletedAt: string }>>>,
  database: FinoraDatabase = db
): Promise<void> {
  const tables = SYNCABLE_TABLES.map((name) => database.table(name));
  await database.transaction('rw', tables, async () => {
    for (const tableName of SYNCABLE_TABLES) {
      const tbl = database.table(tableName);
      const incomingRows = snapshot[tableName] ?? [];
      if (incomingRows.length > 0) {
        const existingRows = await tbl.bulkGet(incomingRows.map((r) => r.id));
        const toPut: unknown[] = [];
        for (let i = 0; i < incomingRows.length; i++) {
          const incoming = incomingRows[i];
          if (!incoming) continue;
          const existing = existingRows[i] as
            | { updatedAt?: string; createdAt?: string }
            | undefined;
          if (!existing || getRecordTimestamp(existing) <= getRecordTimestamp(incoming)) {
            toPut.push(incoming);
          }
        }
        if (toPut.length > 0) {
          await tbl.bulkPut(toPut);
        }
      }

      const tableTombs = tombstones?.[tableName] ?? [];
      if (tableTombs.length > 0) {
        const existingForTomb = await tbl.bulkGet(tableTombs.map((t) => t.id));
        const toDelete: string[] = [];
        for (let i = 0; i < tableTombs.length; i++) {
          const tomb = tableTombs[i];
          if (!tomb) continue;
          const existing = existingForTomb[i] as
            | { updatedAt?: string; createdAt?: string }
            | undefined;
          if (existing && getRecordTimestamp(existing) <= tomb.deletedAt) {
            toDelete.push(tomb.id);
          }
        }
        if (toDelete.length > 0) {
          await tbl.bulkDelete(toDelete);
        }
      }
    }
  });
}

class LiveSyncManager {
  private config: LiveSyncConfig = getDefaultLiveSyncConfig();
  private status: LiveSyncStatus = 'disconnected';
  private peerCount = 0;
  private lastError: string | null = null;
  private outbox: SyncDeltaPayload = { upserts: {}, deletes: {} };
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private flushTimer: number | null = null;
  private reconnectAttempt = 0;
  private hooksInstalled = false;
  private applyingRemote = false;
  private initialized = false;
  private listeners = new Set<(snapshot: LiveSyncStateSnapshot) => void>();

  private emit() {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  public getSnapshot(): LiveSyncStateSnapshot {
    return {
      config: { ...this.config },
      status: this.status,
      peerCount: this.peerCount,
      pendingOutboxCount: countOutboxItems(this.outbox),
      lastError: this.lastError,
    };
  }

  public subscribe(listener: (snapshot: LiveSyncStateSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public init() {
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;
    this.config = loadLiveSyncConfig();
    this.outbox = loadOutboxDelta();
    this.installDbHooks();
    this.emit();

    if (this.config.enabled && this.config.serverUrl && this.config.token) {
      this.connect();
    }
  }

  private installDbHooks() {
    if (this.hooksInstalled) return;
    this.hooksInstalled = true;

    for (const tableName of SYNCABLE_TABLES) {
      const tbl = db.table(tableName);

      tbl.hook('creating', (_primKey, obj) => {
        if (this.applyingRemote) return;
        if (!this.config.enabled && !this.ws) return;
        const delta: SyncDeltaPayload = {
          upserts: { [tableName]: [obj] },
          deletes: {},
        };
        this.enqueueLocalDelta(delta);
      });

      tbl.hook('updating', (modifications, _primKey, obj) => {
        if (this.applyingRemote) return;
        if (!this.config.enabled && !this.ws) return;
        const updated = { ...obj, ...modifications };
        const delta: SyncDeltaPayload = {
          upserts: { [tableName]: [updated] },
          deletes: {},
        };
        this.enqueueLocalDelta(delta);
      });

      tbl.hook('deleting', (primKey) => {
        if (this.applyingRemote) return;
        if (!this.config.enabled && !this.ws) return;
        const id = String(primKey);
        const delta: SyncDeltaPayload = {
          upserts: {},
          deletes: { [tableName]: [id] },
        };
        this.enqueueLocalDelta(delta);
      });
    }
  }

  private enqueueLocalDelta(delta: SyncDeltaPayload) {
    this.outbox = mergeDeltaIntoOutbox(this.outbox, delta);
    saveOutboxDelta(this.outbox);
    this.emit();

    if (this.flushTimer !== null) {
      window.clearTimeout(this.flushTimer);
    }
    this.flushTimer = window.setTimeout(() => {
      this.flushTimer = null;
      this.flushOutbox();
    }, 220);
  }

  public updateConfig(patch: Partial<LiveSyncConfig>) {
    this.config = {
      ...this.config,
      ...patch,
    };
    saveLiveSyncConfig(this.config);
    this.emit();
  }

  public connect(explicitConfig?: { serverUrl: string; token: string; deviceName?: string }) {
    if (typeof window === 'undefined') return;
    if (explicitConfig) {
      this.config = {
        ...this.config,
        serverUrl: explicitConfig.serverUrl.trim(),
        token: explicitConfig.token.trim(),
        deviceName: explicitConfig.deviceName?.trim() || this.config.deviceName,
        enabled: true,
      };
      saveLiveSyncConfig(this.config);
    } else {
      this.config = { ...this.config, enabled: true };
      saveLiveSyncConfig(this.config);
    }

    if (!this.config.serverUrl || !this.config.token) {
      this.status = 'error';
      this.lastError = 'Alamat WebSocket server dan Token wajib diisi.';
      this.emit();
      return;
    }

    this.clearReconnectTimer();
    this.closeSocketOnly();

    let connectUrl: string;
    try {
      connectUrl = buildWebSocketConnectUrl(this.config.serverUrl, this.config.token);
    } catch {
      this.status = 'error';
      this.lastError = 'Format alamat WebSocket server tidak valid.';
      this.emit();
      return;
    }

    this.status = 'connecting';
    this.lastError = null;
    this.emit();

    try {
      const ws = new WebSocket(connectUrl);
      this.ws = ws;

      ws.addEventListener('open', () => {
        if (this.ws !== ws) return;
        this.reconnectAttempt = 0;
        this.status = 'connected';
        this.lastError = null;
        this.emit();

        const helloMsg: LiveSyncWireMessage = {
          type: 'sync:hello',
          deviceId: this.config.deviceId,
          deviceName: this.config.deviceName,
          lastSeq: this.config.lastServerSeq,
        };
        ws.send(JSON.stringify(helloMsg));
      });

      ws.addEventListener('message', (event) => {
        if (this.ws !== ws || typeof event.data !== 'string') return;
        void this.handleServerMessage(event.data);
      });

      ws.addEventListener('error', () => {
        if (this.ws !== ws) return;
        this.lastError = 'Gagal terhubung ke mini server lokal. Pastikan server aktif dan berada di Wi-Fi yang sama.';
        this.status = 'error';
        this.emit();
      });

      ws.addEventListener('close', (event) => {
        if (this.ws !== ws) return;
        this.ws = null;
        this.peerCount = 0;
        if (event.code === 1008 || event.code === 4001) {
          this.status = 'error';
          this.lastError = 'Token pairing ditolak oleh server.';
          this.emit();
          return;
        }
        if (this.config.enabled) {
          this.status = 'disconnected';
          this.emit();
          this.scheduleReconnect();
        } else {
          this.status = 'disconnected';
          this.emit();
        }
      });
    } catch {
      this.status = 'error';
      this.lastError = 'Tidak dapat membuka koneksi WebSocket.';
      this.emit();
    }
  }

  public disconnect() {
    this.config = { ...this.config, enabled: false };
    saveLiveSyncConfig(this.config);
    this.clearReconnectTimer();
    this.closeSocketOnly();
    this.status = 'disconnected';
    this.peerCount = 0;
    this.lastError = null;
    this.emit();
  }

  private closeSocketOnly() {
    if (this.ws) {
      try {
        this.ws.close(1000, 'client disconnect');
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }

  private clearReconnectTimer() {
    if (this.reconnectTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private scheduleReconnect() {
    if (!this.config.enabled || typeof window === 'undefined') return;
    this.clearReconnectTimer();
    const delayMs = Math.min(15_000, 1_500 * Math.pow(2, this.reconnectAttempt));
    this.reconnectAttempt = Math.min(4, this.reconnectAttempt + 1);
    this.reconnectTimer = window.setTimeout(() => {
      if (this.config.enabled) {
        this.connect();
      }
    }, delayMs);
  }

  private async handleServerMessage(rawText: string) {
    let msg: LiveSyncWireMessage;
    try {
      msg = JSON.parse(rawText) as LiveSyncWireMessage;
    } catch {
      return;
    }

    if (msg.type === 'sync:welcome') {
      this.peerCount = msg.peerCount;
      if (msg.snapshot) {
        this.status = 'syncing';
        this.emit();
        this.applyingRemote = true;
        try {
          await applyRemoteSnapshotToDb(msg.snapshot, msg.tombstones, db);
        } finally {
          this.applyingRemote = false;
        }
        this.config.lastSyncedAt = new Date().toISOString();
      }
      this.config.lastServerSeq = msg.seq;
      saveLiveSyncConfig(this.config);
      this.status = 'connected';
      this.emit();

      // Flush any offline local mutations, or push initial snapshot if server is brand new (seq === 0)
      if (!isDeltaEmpty(this.outbox)) {
        this.flushOutbox();
      } else if (msg.seq === 0) {
        await this.pushFullSnapshot();
      }
      return;
    }

    if (msg.type === 'sync:peers') {
      this.peerCount = msg.peerCount;
      this.emit();
      return;
    }

    if (msg.type === 'sync:ack') {
      this.config.lastServerSeq = Math.max(this.config.lastServerSeq, msg.seq);
      this.config.lastSyncedAt = new Date().toISOString();
      saveLiveSyncConfig(this.config);
      this.status = 'connected';
      this.emit();
      return;
    }

    if (msg.type === 'sync:delta_broadcast') {
      if (msg.originDeviceId && msg.originDeviceId === this.config.deviceId) return;
      this.status = 'syncing';
      this.emit();
      this.applyingRemote = true;
      try {
        await applyRemoteDeltaToDb(msg.delta, db);
      } finally {
        this.applyingRemote = false;
      }
      this.config.lastServerSeq = Math.max(this.config.lastServerSeq, msg.seq);
      this.config.lastSyncedAt = new Date().toISOString();
      saveLiveSyncConfig(this.config);
      this.status = 'connected';
      this.emit();
      return;
    }

    if (msg.type === 'sync:snapshot_broadcast') {
      if (msg.originDeviceId && msg.originDeviceId === this.config.deviceId) return;
      this.status = 'syncing';
      this.emit();
      this.applyingRemote = true;
      try {
        await applyRemoteSnapshotToDb(msg.snapshot, undefined, db);
      } finally {
        this.applyingRemote = false;
      }
      this.config.lastServerSeq = Math.max(this.config.lastServerSeq, msg.seq);
      this.config.lastSyncedAt = new Date().toISOString();
      saveLiveSyncConfig(this.config);
      this.status = 'connected';
      this.emit();
      return;
    }

    if (msg.type === 'sync:error') {
      this.lastError = msg.message;
      this.status = 'error';
      this.emit();
    }
  }

  public flushOutbox() {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (isDeltaEmpty(this.outbox)) return;

    const deltaToSend = this.outbox;
    this.outbox = { upserts: {}, deletes: {} };
    saveOutboxDelta(this.outbox);
    this.status = 'syncing';
    this.emit();

    const msg: LiveSyncWireMessage = {
      type: 'sync:delta',
      clientMsgId: generateId(),
      deviceId: this.config.deviceId,
      sentAt: new Date().toISOString(),
      delta: deltaToSend,
    };

    try {
      this.ws.send(JSON.stringify(msg));
    } catch {
      // Re-queue if send fails
      this.outbox = mergeDeltaIntoOutbox(deltaToSend, this.outbox);
      saveOutboxDelta(this.outbox);
      this.status = 'error';
      this.emit();
    }
  }

  public async pushFullSnapshot(): Promise<boolean> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.status = 'syncing';
    this.emit();

    const snapshot = await collectFullSnapshotFromDb(db);
    const msg: LiveSyncWireMessage = {
      type: 'sync:snapshot_push',
      clientMsgId: generateId(),
      deviceId: this.config.deviceId,
      sentAt: new Date().toISOString(),
      snapshot,
    };

    try {
      this.ws.send(JSON.stringify(msg));
      return true;
    } catch {
      this.status = 'error';
      this.emit();
      return false;
    }
  }
}

export const liveSyncManager = new LiveSyncManager();
