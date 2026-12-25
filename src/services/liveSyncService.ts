import { db, type FinoraDatabase } from '@/db/database';
import {
  SYNCABLE_TABLES,
  generateRoomCode,
  getRecordTimestamp,
  isDeltaEmpty,
  isValidRoomCode,
  mergeDeltaIntoOutbox,
  normalizeRoomCode,
  type ConnectedPeerInfo,
  type LiveSyncConfig,
  type LiveSyncRole,
  type LiveSyncStatus,
  type LiveSyncWireMessage,
  type SyncDeltaPayload,
  type SyncSnapshotMap,
} from '@/domain/liveSyncProtocol';
import {
  EncryptedFrameReassembler,
  deriveRoomAesKey,
  deriveRoomTopic,
  encryptWireToFrames,
} from '@/lib/liveSyncCrypto';
import {
  connectMqttWssRoom,
  type LiveSyncRoomConnection,
  type MqttRoomClientCallbacks,
} from '@/lib/mqttWssClient';

const CONFIG_STORAGE_KEY = 'finora_live_sync_v3_config';
const OUTBOX_STORAGE_KEY = 'finora_live_sync_v3_outbox';

export type LiveSyncTransportFactory = (
  topic: string,
  callbacks: MqttRoomClientCallbacks,
  preferredRelayIndex?: number
) => LiveSyncRoomConnection;

export interface LiveSyncStateSnapshot {
  config: LiveSyncConfig;
  status: LiveSyncStatus;
  connectedPeers: ConnectedPeerInfo[];
  peerCount: number;
  pendingOutboxCount: number;
  lastError: string | null;
}

function generateId(prefix: string): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return `${prefix}-${globalThis.crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function inferDefaultDeviceName(): string {
  if (typeof navigator === 'undefined') return 'Perangkat Finora';
  const ua = navigator.userAgent || '';
  if (/Android/i.test(ua)) return 'HP Android';
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua)) return 'iPad';
  if (/Macintosh|Mac OS/i.test(ua)) return 'Mac / Laptop';
  if (/Windows/i.test(ua)) return 'Laptop Windows';
  if (/Linux/i.test(ua)) return 'Laptop Linux';
  return 'Perangkat Finora';
}

function getDefaultLiveSyncConfig(): LiveSyncConfig {
  return {
    enabled: false,
    role: 'host',
    roomCode: generateRoomCode(),
    relayIndex: 0,
    deviceId: generateId('dev'),
    deviceName: inferDefaultDeviceName(),
    lastSyncedAt: null,
  };
}

function loadLiveSyncConfig(storage?: Storage): LiveSyncConfig {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return getDefaultLiveSyncConfig();
  try {
    const raw = store.getItem(CONFIG_STORAGE_KEY);
    if (!raw) {
      const defaults = getDefaultLiveSyncConfig();
      store.setItem(CONFIG_STORAGE_KEY, JSON.stringify(defaults));
      return defaults;
    }
    const parsed = JSON.parse(raw) as Partial<LiveSyncConfig>;
    const normalizedRoom = normalizeRoomCode(parsed.roomCode ?? '') || generateRoomCode();
    return {
      enabled: Boolean(parsed.enabled),
      role: parsed.role === 'client' ? 'client' : 'host',
      roomCode: normalizedRoom,
      relayIndex: typeof parsed.relayIndex === 'number' && parsed.relayIndex >= 0 ? parsed.relayIndex : 0,
      deviceId: parsed.deviceId || generateId('dev'),
      deviceName: parsed.deviceName?.trim() || inferDefaultDeviceName(),
      lastSyncedAt: parsed.lastSyncedAt ?? null,
    };
  } catch {
    return getDefaultLiveSyncConfig();
  }
}

function saveLiveSyncConfig(config: LiveSyncConfig, storage?: Storage): void {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return;
  try {
    store.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore quota errors
  }
}

function loadOutboxDelta(storage?: Storage): SyncDeltaPayload {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return { upserts: {}, deletes: {} };
  try {
    const raw = store.getItem(OUTBOX_STORAGE_KEY);
    if (!raw) return { upserts: {}, deletes: {} };
    const parsed = JSON.parse(raw) as Partial<SyncDeltaPayload>;
    return {
      upserts: parsed.upserts ?? {},
      deletes: parsed.deletes ?? {},
    };
  } catch {
    return { upserts: {}, deletes: {} };
  }
}

function saveOutboxDelta(delta: SyncDeltaPayload, storage?: Storage): void {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return;
  try {
    if (isDeltaEmpty(delta)) {
      store.removeItem(OUTBOX_STORAGE_KEY);
    } else {
      store.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(delta));
    }
  } catch {
    // ignore quota errors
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
): Promise<SyncSnapshotMap> {
  const snapshot: Record<string, unknown[]> = {};
  for (const tableName of SYNCABLE_TABLES) {
    snapshot[tableName] = await database.table(tableName).toArray();
  }
  return snapshot as SyncSnapshotMap;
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
  snapshot: SyncSnapshotMap,
  database: FinoraDatabase = db
): Promise<void> {
  const tables = SYNCABLE_TABLES.map((name) => database.table(name));
  await database.transaction('rw', tables, async () => {
    for (const tableName of SYNCABLE_TABLES) {
      const tbl = database.table(tableName);
      const incomingRows = snapshot[tableName] ?? [];
      if (incomingRows.length === 0) continue;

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
  });
}

export interface LiveSyncManagerOptions {
  database?: FinoraDatabase;
  transportFactory?: LiveSyncTransportFactory;
  storage?: Storage;
  debounceMs?: number;
}

export class LiveSyncManager {
  private readonly database: FinoraDatabase;
  private readonly transportFactory: LiveSyncTransportFactory;
  private readonly storage?: Storage;
  private readonly debounceMs: number;

  private config: LiveSyncConfig = getDefaultLiveSyncConfig();
  private status: LiveSyncStatus = 'off';
  private peersMap = new Map<string, ConnectedPeerInfo>();
  private lastError: string | null = null;
  private outbox: SyncDeltaPayload = { upserts: {}, deletes: {} };

  private connection: LiveSyncRoomConnection | null = null;
  private roomAesKey: CryptoKey | null = null;
  private reassembler = new EncryptedFrameReassembler();
  private sessionSeq = 0;
  private activeHostDeviceId: string | null = null;

  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private helloRetryTimer: ReturnType<typeof setInterval> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectAttempt = 0;
  private hooksInstalled = false;
  private applyingRemote = false;
  private initialized = false;
  private listeners = new Set<(snapshot: LiveSyncStateSnapshot) => void>();
  private unbindWindowListeners: (() => void) | null = null;

  constructor(options: LiveSyncManagerOptions = {}) {
    this.database = options.database ?? db;
    this.transportFactory = options.transportFactory ?? connectMqttWssRoom;
    this.storage = options.storage;
    this.debounceMs = options.debounceMs ?? 200;
  }

  private emit() {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  public getSnapshot(): LiveSyncStateSnapshot {
    const connectedPeers = Array.from(this.peersMap.values());
    return {
      config: { ...this.config },
      status: this.status,
      connectedPeers,
      peerCount: connectedPeers.length,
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
    if (this.initialized) return;
    this.initialized = true;
    this.config = loadLiveSyncConfig(this.storage);
    this.outbox = loadOutboxDelta(this.storage);
    this.installDbHooks();
    this.installWindowListeners();
    this.emit();

    if (this.config.enabled && isValidRoomCode(this.config.roomCode)) {
      if (this.config.role === 'host') {
        void this.startHost({
          roomCode: this.config.roomCode,
          deviceName: this.config.deviceName,
        });
      } else {
        void this.joinHost({
          roomCode: this.config.roomCode,
          deviceName: this.config.deviceName,
          relayIndex: this.config.relayIndex,
        });
      }
    }
  }

  private installWindowListeners() {
    if (typeof window === 'undefined' || this.unbindWindowListeners) return;

    const handleOnlineOrVisible = () => {
      if (!this.config.enabled) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (!this.connection || !this.connection.isOpen) {
        this.reconnectAttempt = 0;
        void this.openRoomSession(this.sessionSeq);
      } else if (this.config.role === 'client' && this.status === 'waiting_host') {
        void this.publishMessage({
          type: 'sync:hello',
          senderId: this.config.deviceId,
          deviceName: this.config.deviceName,
        });
      }
    };

    const handlePageHide = () => {
      if (this.config.enabled && this.connection?.isOpen) {
        void this.publishMessage({
          type: 'sync:bye',
          senderId: this.config.deviceId,
        });
      }
    };

    window.addEventListener('online', handleOnlineOrVisible);
    document.addEventListener('visibilitychange', handleOnlineOrVisible);
    window.addEventListener('pagehide', handlePageHide);

    this.unbindWindowListeners = () => {
      window.removeEventListener('online', handleOnlineOrVisible);
      document.removeEventListener('visibilitychange', handleOnlineOrVisible);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }

  private installDbHooks() {
    if (this.hooksInstalled) return;
    this.hooksInstalled = true;

    for (const tableName of SYNCABLE_TABLES) {
      const tbl = this.database.table(tableName);

      tbl.hook('creating', (_primKey, obj) => {
        if (this.applyingRemote) return;
        if (!this.config.enabled) return;
        this.enqueueLocalDelta({
          upserts: { [tableName]: [obj] },
          deletes: {},
        });
      });

      tbl.hook('updating', (modifications, _primKey, obj) => {
        if (this.applyingRemote) return;
        if (!this.config.enabled) return;
        const updated = { ...obj, ...modifications };
        this.enqueueLocalDelta({
          upserts: { [tableName]: [updated] },
          deletes: {},
        });
      });

      tbl.hook('deleting', (primKey) => {
        if (this.applyingRemote) return;
        if (!this.config.enabled) return;
        this.enqueueLocalDelta({
          upserts: {},
          deletes: { [tableName]: [String(primKey)] },
        });
      });
    }
  }

  private enqueueLocalDelta(delta: SyncDeltaPayload) {
    // Host with 0 connected clients doesn't need an offline outbox because new joiners receive a full snapshot
    if (this.config.role === 'host' && this.peersMap.size === 0) {
      return;
    }

    this.outbox = mergeDeltaIntoOutbox(this.outbox, delta);
    saveOutboxDelta(this.outbox, this.storage);
    this.emit();

    if (this.flushTimer !== null) {
      clearTimeout(this.flushTimer);
    }
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      void this.flushOutbox();
    }, this.debounceMs);
  }

  public updateDeviceName(deviceName: string) {
    const trimmed = deviceName.trim();
    if (!trimmed) return;
    this.config = { ...this.config, deviceName: trimmed };
    saveLiveSyncConfig(this.config, this.storage);
    this.emit();
  }

  public regenerateRoomCode(): string {
    const nextCode = generateRoomCode();
    this.config = { ...this.config, roomCode: nextCode, relayIndex: 0 };
    saveLiveSyncConfig(this.config, this.storage);
    this.emit();
    if (this.config.enabled && this.config.role === 'host') {
      void this.startHost({ roomCode: nextCode, deviceName: this.config.deviceName });
    }
    return nextCode;
  }

  public async startHost(options?: { roomCode?: string; deviceName?: string }): Promise<void> {
    this.installDbHooks();
    const roomCode = normalizeRoomCode(options?.roomCode || this.config.roomCode) || generateRoomCode();
    const deviceName = options?.deviceName?.trim() || this.config.deviceName;

    this.sessionSeq += 1;
    const seq = this.sessionSeq;

    this.clearTimers();
    this.teardownConnectionOnly();

    this.config = {
      ...this.config,
      enabled: true,
      role: 'host',
      roomCode,
      deviceName,
    };
    saveLiveSyncConfig(this.config, this.storage);

    // Clear stale client outbox when acting as Host
    this.outbox = { upserts: {}, deletes: {} };
    saveOutboxDelta(this.outbox, this.storage);

    this.status = 'starting';
    this.lastError = null;
    this.peersMap.clear();
    this.activeHostDeviceId = null;
    this.reconnectAttempt = 0;
    this.emit();

    await this.openRoomSession(seq);
  }

  public async joinHost(options: {
    roomCode: string;
    deviceName?: string;
    relayIndex?: number;
  }): Promise<void> {
    this.installDbHooks();
    const roomCode = normalizeRoomCode(options.roomCode);
    if (!isValidRoomCode(roomCode)) {
      this.status = 'error';
      this.lastError = 'Kode sesi tidak valid. Masukkan kode 16 karakter dari Host (contoh: K7M9-P4X2-W8R3-H5T6).';
      this.emit();
      return;
    }

    const deviceName = options.deviceName?.trim() || this.config.deviceName;
    const relayIndex = options.relayIndex ?? this.config.relayIndex ?? 0;

    this.sessionSeq += 1;
    const seq = this.sessionSeq;

    this.clearTimers();
    this.teardownConnectionOnly();

    this.config = {
      ...this.config,
      enabled: true,
      role: 'client',
      roomCode,
      relayIndex,
      deviceName,
    };
    saveLiveSyncConfig(this.config, this.storage);

    this.status = 'connecting';
    this.lastError = null;
    this.peersMap.clear();
    this.activeHostDeviceId = null;
    this.reconnectAttempt = 0;
    this.emit();

    await this.openRoomSession(seq);
  }

  private async openRoomSession(seq: number): Promise<void> {
    if (seq !== this.sessionSeq || !this.config.enabled) return;

    try {
      const [topic, aesKey] = await Promise.all([
        deriveRoomTopic(this.config.roomCode),
        deriveRoomAesKey(this.config.roomCode),
      ]);
      if (seq !== this.sessionSeq) return;

      this.roomAesKey = aesKey;
      this.reassembler.clear();
      this.teardownConnectionOnly();

      const conn = this.transportFactory(
        topic,
        {
          onReady: (relayIndex) => {
            if (seq !== this.sessionSeq || this.connection !== conn) return;
            this.reconnectAttempt = 0;
            if (this.config.relayIndex !== relayIndex) {
              this.config = { ...this.config, relayIndex };
              saveLiveSyncConfig(this.config, this.storage);
            }
            this.lastError = null;

            if (this.config.role === 'host') {
              this.status = 'hosting';
              this.emit();
              void this.publishMessage({
                type: 'sync:host_online',
                senderId: this.config.deviceId,
                deviceName: this.config.deviceName,
              });
            } else {
              this.status = 'waiting_host';
              this.emit();
              this.startClientHelloHandshake(seq);
            }
            this.startHeartbeatLoop(seq);
          },
          onMessage: (rawPayload) => {
            if (seq !== this.sessionSeq || this.connection !== conn || !this.roomAesKey) return;
            void this.handleIncomingFrame(rawPayload, seq);
          },
          onError: (message) => {
            if (seq !== this.sessionSeq || this.connection !== conn) return;
            this.lastError = message;
            this.emit();
          },
          onClose: () => {
            if (seq !== this.sessionSeq || this.connection !== conn) return;
            this.connection = null;
            this.stopAuxTimers();
            if (!this.config.enabled) {
              this.status = 'off';
              this.emit();
              return;
            }
            this.status = 'reconnecting';
            if (!this.lastError) {
              this.lastError = 'Koneksi relay terputus. Mencoba menyambung ulang secara otomatis...';
            }
            this.emit();
            this.scheduleReconnect(seq);
          },
        },
        this.config.relayIndex
      );

      this.connection = conn;
    } catch (error) {
      if (seq !== this.sessionSeq) return;
      this.status = 'error';
      this.lastError =
        error instanceof Error ? error.message : 'Gagal memulai sesi Live Sync.';
      this.emit();
    }
  }

  private startClientHelloHandshake(seq: number) {
    if (this.helloRetryTimer !== null) {
      clearInterval(this.helloRetryTimer);
      this.helloRetryTimer = null;
    }

    const sendHello = () => {
      if (seq !== this.sessionSeq || !this.connection?.isOpen) return;
      void this.publishMessage({
        type: 'sync:hello',
        senderId: this.config.deviceId,
        deviceName: this.config.deviceName,
      });
    };

    sendHello();

    let attempts = 0;
    this.helloRetryTimer = setInterval(() => {
      if (seq !== this.sessionSeq || this.status !== 'waiting_host') {
        if (this.helloRetryTimer !== null) {
          clearInterval(this.helloRetryTimer);
          this.helloRetryTimer = null;
        }
        return;
      }
      attempts += 1;
      if (attempts <= 6) {
        sendHello();
      }
    }, 5_000);
  }

  private startHeartbeatLoop(seq: number) {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }

    this.heartbeatTimer = setInterval(() => {
      if (seq !== this.sessionSeq || !this.connection?.isOpen) return;
      void this.publishMessage({
        type: 'sync:heartbeat',
        senderId: this.config.deviceId,
        role: this.config.role,
        deviceName: this.config.deviceName,
      });

      // Prune peers that haven't been heard from in 80 seconds
      const cutoff = Date.now() - 80_000;
      let changed = false;
      for (const [id, peer] of this.peersMap.entries()) {
        if (new Date(peer.lastSeenAt).getTime() < cutoff) {
          this.peersMap.delete(id);
          changed = true;
        }
      }
      if (changed) {
        if (this.config.role === 'client' && this.activeHostDeviceId && !this.peersMap.has(this.activeHostDeviceId)) {
          this.status = 'waiting_host';
        }
        this.emit();
      }
    }, 25_000);
  }

  private async handleIncomingFrame(rawText: string, seq: number): Promise<void> {
    if (seq !== this.sessionSeq || !this.roomAesKey) return;
    const msg = await this.reassembler.ingest(rawText, this.roomAesKey);
    if (!msg) return;
    if (msg.senderId === this.config.deviceId) return; // Ignore own echoed pub/sub packet

    const nowIso = new Date().toISOString();

    if (msg.type === 'sync:heartbeat') {
      const existing = this.peersMap.get(msg.senderId);
      if (existing) {
        this.peersMap.set(msg.senderId, {
          ...existing,
          deviceName: msg.deviceName || existing.deviceName,
          lastSeenAt: nowIso,
        });
      }
      return;
    }

    if (msg.type === 'sync:bye') {
      if (this.peersMap.delete(msg.senderId)) {
        if (this.config.role === 'host') {
          this.emit();
          await this.publishPeersFromHost();
        } else {
          if (msg.senderId === this.activeHostDeviceId) {
            this.activeHostDeviceId = null;
            this.peersMap.clear();
            this.status = 'waiting_host';
            this.lastError = null;
          }
          this.emit();
        }
      }
      return;
    }

    // Host-side message handling
    if (this.config.role === 'host') {
      if (msg.type === 'sync:hello') {
        this.peersMap.set(msg.senderId, {
          deviceId: msg.senderId,
          deviceName: msg.deviceName || 'Perangkat Terhubung',
          role: 'client',
          connectedAt: nowIso,
          lastSeenAt: nowIso,
        });
        this.status = 'syncing';
        this.emit();

        const snapshot = await collectFullSnapshotFromDb(this.database);
        await this.publishMessage({
          type: 'sync:welcome',
          senderId: this.config.deviceId,
          targetDeviceId: msg.senderId,
          hostDeviceName: this.config.deviceName,
          peers: Array.from(this.peersMap.values()),
          snapshot,
        });

        this.config.lastSyncedAt = nowIso;
        saveLiveSyncConfig(this.config, this.storage);
        this.status = 'hosting';
        this.emit();
        await this.publishPeersFromHost();
        return;
      }

      if (msg.type === 'sync:delta') {
        this.touchPeer(msg.senderId, nowIso);
        this.status = 'syncing';
        this.emit();
        this.applyingRemote = true;
        try {
          await applyRemoteDeltaToDb(msg.delta, this.database);
        } finally {
          this.applyingRemote = false;
        }
        this.config.lastSyncedAt = nowIso;
        saveLiveSyncConfig(this.config, this.storage);
        this.status = 'hosting';
        this.emit();
        return;
      }

      if (msg.type === 'sync:snapshot') {
        this.touchPeer(msg.senderId, nowIso);
        this.status = 'syncing';
        this.emit();
        this.applyingRemote = true;
        try {
          await applyRemoteSnapshotToDb(msg.snapshot, this.database);
        } finally {
          this.applyingRemote = false;
        }
        this.config.lastSyncedAt = nowIso;
        saveLiveSyncConfig(this.config, this.storage);
        this.status = 'hosting';
        this.emit();
      }
      return;
    }

    // Client-side message handling
    if (msg.type === 'sync:host_online') {
      await this.publishMessage({
        type: 'sync:hello',
        senderId: this.config.deviceId,
        deviceName: this.config.deviceName,
      });
      return;
    }

    if (msg.type === 'sync:welcome') {
      if (msg.targetDeviceId !== this.config.deviceId) return;

      if (this.helloRetryTimer !== null) {
        clearInterval(this.helloRetryTimer);
        this.helloRetryTimer = null;
      }

      this.status = 'syncing';
      this.emit();

      this.applyingRemote = true;
      try {
        await applyRemoteSnapshotToDb(msg.snapshot, this.database);
      } finally {
        this.applyingRemote = false;
      }

      this.activeHostDeviceId = msg.senderId;
      this.peersMap.clear();
      this.peersMap.set(msg.senderId, {
        deviceId: msg.senderId,
        deviceName: msg.hostDeviceName || 'Host Finora',
        role: 'host',
        connectedAt: nowIso,
        lastSeenAt: nowIso,
      });
      for (const p of msg.peers) {
        if (p.deviceId !== this.config.deviceId) {
          this.peersMap.set(p.deviceId, p);
        }
      }

      this.config.lastSyncedAt = nowIso;
      saveLiveSyncConfig(this.config, this.storage);
      this.status = 'connected';
      this.lastError = null;
      this.emit();

      // Push queued offline mutations or local snapshot so Host merges client's pre-existing unique records
      if (!isDeltaEmpty(this.outbox)) {
        await this.flushOutbox();
      } else {
        await this.pushFullSnapshot();
      }
      return;
    }

    if (msg.type === 'sync:peers') {
      const hostInfo = this.activeHostDeviceId ? this.peersMap.get(this.activeHostDeviceId) : undefined;
      this.peersMap.clear();
      if (hostInfo) {
        this.peersMap.set(hostInfo.deviceId, hostInfo);
      }
      for (const p of msg.peers) {
        if (p.deviceId !== this.config.deviceId) {
          this.peersMap.set(p.deviceId, p);
        }
      }
      this.emit();
      return;
    }

    if (msg.type === 'sync:delta') {
      this.touchPeer(msg.senderId, nowIso);
      this.status = 'syncing';
      this.emit();
      this.applyingRemote = true;
      try {
        await applyRemoteDeltaToDb(msg.delta, this.database);
      } finally {
        this.applyingRemote = false;
      }
      this.config.lastSyncedAt = nowIso;
      saveLiveSyncConfig(this.config, this.storage);
      this.status = 'connected';
      this.emit();
      return;
    }

    if (msg.type === 'sync:snapshot') {
      this.touchPeer(msg.senderId, nowIso);
      this.status = 'syncing';
      this.emit();
      this.applyingRemote = true;
      try {
        await applyRemoteSnapshotToDb(msg.snapshot, this.database);
      } finally {
        this.applyingRemote = false;
      }
      this.config.lastSyncedAt = nowIso;
      saveLiveSyncConfig(this.config, this.storage);
      this.status = 'connected';
      this.emit();
    }
  }

  private touchPeer(deviceId: string, nowIso: string) {
    const existing = this.peersMap.get(deviceId);
    if (existing) {
      this.peersMap.set(deviceId, { ...existing, lastSeenAt: nowIso });
    }
  }

  private async publishPeersFromHost() {
    await this.publishMessage({
      type: 'sync:peers',
      senderId: this.config.deviceId,
      peers: Array.from(this.peersMap.values()),
    });
  }

  private async publishMessage(msg: LiveSyncWireMessage): Promise<boolean> {
    if (!this.connection || !this.connection.isOpen || !this.roomAesKey) {
      return false;
    }
    try {
      const frames = await encryptWireToFrames(msg, this.roomAesKey);
      for (const frame of frames) {
        if (!this.connection.publish(frame)) {
          return false;
        }
      }
      return true;
    } catch {
      return false;
    }
  }

  public async flushOutbox(): Promise<boolean> {
    if (isDeltaEmpty(this.outbox)) return true;
    if (!this.connection || !this.connection.isOpen) return false;
    if (this.config.role === 'client' && this.status !== 'connected' && this.status !== 'syncing') {
      return false;
    }
    if (this.config.role === 'host' && this.peersMap.size === 0) {
      return false;
    }

    const deltaToSend: SyncDeltaPayload = {
      upserts: { ...this.outbox.upserts },
      deletes: { ...this.outbox.deletes },
    };

    const ok = await this.publishMessage({
      type: 'sync:delta',
      senderId: this.config.deviceId,
      msgId: generateId('msg'),
      sentAt: new Date().toISOString(),
      delta: deltaToSend,
    });

    if (ok) {
      this.outbox = { upserts: {}, deletes: {} };
      saveOutboxDelta(this.outbox, this.storage);
      this.config.lastSyncedAt = new Date().toISOString();
      saveLiveSyncConfig(this.config, this.storage);
      this.emit();
    }
    return ok;
  }

  public async pushFullSnapshot(): Promise<boolean> {
    if (!this.connection || !this.connection.isOpen) return false;
    if (this.config.role === 'host' && this.peersMap.size === 0) return false;

    const snapshot = await collectFullSnapshotFromDb(this.database);
    const ok = await this.publishMessage({
      type: 'sync:snapshot',
      senderId: this.config.deviceId,
      msgId: generateId('snap'),
      sentAt: new Date().toISOString(),
      snapshot,
    });

    if (ok) {
      this.config.lastSyncedAt = new Date().toISOString();
      saveLiveSyncConfig(this.config, this.storage);
      this.emit();
    }
    return ok;
  }

  public stop(): void {
    const conn = this.connection;
    const key = this.roomAesKey;
    const senderId = this.config.deviceId;

    this.sessionSeq += 1;
    this.config = { ...this.config, enabled: false };
    saveLiveSyncConfig(this.config, this.storage);
    this.clearTimers();

    this.connection = null;
    this.roomAesKey = null;
    this.reassembler.clear();
    this.peersMap.clear();
    this.activeHostDeviceId = null;
    this.status = 'off';
    this.lastError = null;
    this.reconnectAttempt = 0;
    this.emit();

    if (conn) {
      if (conn.isOpen && key) {
        void encryptWireToFrames({ type: 'sync:bye', senderId }, key)
          .then((frames) => {
            for (const f of frames) conn.publish(f);
          })
          .finally(() => {
            conn.close();
          });
      } else {
        conn.close();
      }
    }
  }

  private scheduleReconnect(seq: number) {
    if (seq !== this.sessionSeq || !this.config.enabled) return;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
    }
    const delayMs = Math.min(20_000, 3_000 * Math.pow(2, this.reconnectAttempt));
    this.reconnectAttempt = Math.min(3, this.reconnectAttempt + 1);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (seq !== this.sessionSeq || !this.config.enabled) return;
      void this.openRoomSession(seq);
    }, delayMs);
  }

  private stopAuxTimers() {
    if (this.helloRetryTimer !== null) {
      clearInterval(this.helloRetryTimer);
      this.helloRetryTimer = null;
    }
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private clearTimers() {
    this.stopAuxTimers();
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.flushTimer !== null) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
  }

  private teardownConnectionOnly() {
    if (this.connection) {
      try {
        this.connection.close();
      } catch {
        // ignore
      }
      this.connection = null;
    }
  }
}

export const liveSyncManager = new LiveSyncManager();

export function getLiveSyncRoleLabel(role: LiveSyncRole): string {
  return role === 'host' ? 'Host (Utama)' : 'Client (Tersambung)';
}
