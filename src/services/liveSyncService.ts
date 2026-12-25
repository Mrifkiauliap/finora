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
  decryptWireMessage,
  deriveHostPeerId,
  deriveRoomAesKey,
  encryptWireMessage,
} from '@/lib/liveSyncCrypto';

const CONFIG_STORAGE_KEY = 'finora_live_sync_v2_config';
const OUTBOX_STORAGE_KEY = 'finora_live_sync_v2_outbox';

const RTC_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
];

export interface SyncDataConnectionLike {
  readonly peer: string;
  readonly open: boolean;
  send(data: unknown): void;
  close(): void;
  on(event: 'open', cb: () => void): void;
  on(event: 'data', cb: (data: unknown) => void): void;
  on(event: 'close', cb: () => void): void;
  on(event: 'error', cb: (err: unknown) => void): void;
}

export interface SyncPeerLike {
  readonly id: string;
  readonly destroyed: boolean;
  readonly disconnected: boolean;
  connect(
    peerId: string,
    options?: { reliable?: boolean; serialization?: string }
  ): SyncDataConnectionLike;
  reconnect(): void;
  destroy(): void;
  on(event: 'open', cb: (id: string) => void): void;
  on(event: 'connection', cb: (conn: SyncDataConnectionLike) => void): void;
  on(event: 'disconnected', cb: () => void): void;
  on(event: 'close', cb: () => void): void;
  on(event: 'error', cb: (err: { type?: string; message?: string }) => void): void;
}

export type SyncPeerFactory = (id?: string) => Promise<SyncPeerLike>;

async function defaultPeerFactory(id?: string): Promise<SyncPeerLike> {
  const peerModule = await import('peerjs');
  const PeerCtor = peerModule.default ?? peerModule.Peer;
  const options = {
    debug: 0,
    config: {
      iceServers: RTC_ICE_SERVERS,
    },
  };
  const instance = id ? new PeerCtor(id, options) : new PeerCtor(options);
  return instance as unknown as SyncPeerLike;
}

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

interface HostClientEntry {
  conn: SyncDataConnectionLike;
  info: ConnectedPeerInfo;
}

export interface LiveSyncManagerOptions {
  database?: FinoraDatabase;
  peerFactory?: SyncPeerFactory;
  storage?: Storage;
  debounceMs?: number;
}

export class LiveSyncManager {
  private readonly database: FinoraDatabase;
  private readonly peerFactory: SyncPeerFactory;
  private readonly storage?: Storage;
  private readonly debounceMs: number;

  private config: LiveSyncConfig = getDefaultLiveSyncConfig();
  private status: LiveSyncStatus = 'off';
  private connectedPeers: ConnectedPeerInfo[] = [];
  private lastError: string | null = null;
  private outbox: SyncDeltaPayload = { upserts: {}, deletes: {} };

  private peer: SyncPeerLike | null = null;
  private hostClients = new Map<string, HostClientEntry>();
  private clientConn: SyncDataConnectionLike | null = null;
  private roomAesKey: CryptoKey | null = null;
  private sessionSeq = 0;

  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;
  private hooksInstalled = false;
  private applyingRemote = false;
  private initialized = false;
  private listeners = new Set<(snapshot: LiveSyncStateSnapshot) => void>();
  private unbindWindowListeners: (() => void) | null = null;

  constructor(options: LiveSyncManagerOptions = {}) {
    this.database = options.database ?? db;
    this.peerFactory = options.peerFactory ?? defaultPeerFactory;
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
    return {
      config: { ...this.config },
      status: this.status,
      connectedPeers: [...this.connectedPeers],
      peerCount: this.connectedPeers.length,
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
        });
      }
    }
  }

  private installWindowListeners() {
    if (typeof window === 'undefined' || this.unbindWindowListeners) return;
    const handleOnlineOrVisible = () => {
      if (!this.config.enabled) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (this.config.role === 'client') {
        if (!this.clientConn || !this.clientConn.open) {
          this.reconnectAttempt = 0;
          void this.openClientSession(this.sessionSeq);
        }
      } else if (this.config.role === 'host') {
        if (!this.peer || this.peer.destroyed) {
          void this.openHostSession(this.sessionSeq);
        } else if (this.peer.disconnected) {
          try {
            this.peer.reconnect();
          } catch {
            void this.openHostSession(this.sessionSeq);
          }
        }
      }
    };

    window.addEventListener('online', handleOnlineOrVisible);
    document.addEventListener('visibilitychange', handleOnlineOrVisible);
    this.unbindWindowListeners = () => {
      window.removeEventListener('online', handleOnlineOrVisible);
      document.removeEventListener('visibilitychange', handleOnlineOrVisible);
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
        const delta: SyncDeltaPayload = {
          upserts: { [tableName]: [obj] },
          deletes: {},
        };
        this.enqueueLocalDelta(delta);
      });

      tbl.hook('updating', (modifications, _primKey, obj) => {
        if (this.applyingRemote) return;
        if (!this.config.enabled) return;
        const updated = { ...obj, ...modifications };
        const delta: SyncDeltaPayload = {
          upserts: { [tableName]: [updated] },
          deletes: {},
        };
        this.enqueueLocalDelta(delta);
      });

      tbl.hook('deleting', (primKey) => {
        if (this.applyingRemote) return;
        if (!this.config.enabled) return;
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
    // Host with 0 connected clients doesn't need to hoard deltas because new joiners receive a full snapshot
    if (this.config.role === 'host' && this.hostClients.size === 0) {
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
    this.config = { ...this.config, roomCode: nextCode };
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
    this.teardownPeerOnly();

    this.config = {
      ...this.config,
      enabled: true,
      role: 'host',
      roomCode,
      deviceName,
    };
    saveLiveSyncConfig(this.config, this.storage);

    // Clear stale client outbox when switching to Host
    this.outbox = { upserts: {}, deletes: {} };
    saveOutboxDelta(this.outbox, this.storage);

    this.status = 'starting';
    this.lastError = null;
    this.connectedPeers = [];
    this.reconnectAttempt = 0;
    this.emit();

    await this.openHostSession(seq);
  }

  private async openHostSession(seq: number): Promise<void> {
    if (seq !== this.sessionSeq || !this.config.enabled || this.config.role !== 'host') return;

    try {
      const [hostPeerId, aesKey] = await Promise.all([
        deriveHostPeerId(this.config.roomCode),
        deriveRoomAesKey(this.config.roomCode),
      ]);
      if (seq !== this.sessionSeq) return;
      this.roomAesKey = aesKey;

      this.teardownPeerOnly();
      const peer = await this.peerFactory(hostPeerId);
      if (seq !== this.sessionSeq) {
        peer.destroy();
        return;
      }
      this.peer = peer;

      peer.on('open', () => {
        if (seq !== this.sessionSeq || this.peer !== peer) return;
        this.reconnectAttempt = 0;
        this.status = 'hosting';
        this.lastError = null;
        this.emit();
      });

      peer.on('connection', (conn) => {
        if (seq !== this.sessionSeq || this.peer !== peer) {
          conn.close();
          return;
        }
        this.attachHostConnection(conn, seq);
      });

      peer.on('disconnected', () => {
        if (seq !== this.sessionSeq || this.peer !== peer) return;
        if (!this.config.enabled) return;
        this.status = 'reconnecting';
        this.emit();
        this.scheduleReconnect(seq);
      });

      peer.on('error', (err) => {
        if (seq !== this.sessionSeq || this.peer !== peer) return;
        const errType = err?.type ?? '';
        if (errType === 'unavailable-id') {
          this.status = 'reconnecting';
          this.lastError = 'Sesi sebelumnya sedang ditutup, mencoba mengaktifkan ulang Host...';
          this.emit();
          this.scheduleReconnect(seq);
          return;
        }
        if (errType === 'network' || errType === 'server-error' || errType === 'socket-error') {
          this.status = 'reconnecting';
          this.lastError = 'Koneksi internet ke signaling terputus. Mencoba menyambung ulang...';
          this.emit();
          this.scheduleReconnect(seq);
          return;
        }
        this.status = 'error';
        this.lastError = err?.message || 'Gagal menjalankan Host Live Sync.';
        this.emit();
      });
    } catch (error) {
      if (seq !== this.sessionSeq) return;
      this.status = 'error';
      this.lastError =
        error instanceof Error ? error.message : 'Gagal memulai Host Live Sync.';
      this.emit();
    }
  }

  private attachHostConnection(conn: SyncDataConnectionLike, seq: number) {
    let authenticated = false;

    const cleanupPeer = () => {
      if (this.hostClients.has(conn.peer)) {
        this.hostClients.delete(conn.peer);
        this.syncHostPeersList();
        void this.broadcastPeersFromHost();
      }
    };

    conn.on('data', (raw) => {
      if (seq !== this.sessionSeq || !this.roomAesKey) return;
      void (async () => {
        if (!this.roomAesKey) return;
        const msg = await decryptWireMessage(raw, this.roomAesKey);
        if (!msg) {
          // Reject tampered or wrong-room messages immediately
          conn.close();
          return;
        }

        if (msg.type === 'sync:hello') {
          authenticated = true;
          const peerInfo: ConnectedPeerInfo = {
            peerId: conn.peer,
            deviceId: msg.deviceId,
            deviceName: msg.deviceName || 'Perangkat Terhubung',
            connectedAt: new Date().toISOString(),
          };
          this.hostClients.set(conn.peer, { conn, info: peerInfo });
          this.syncHostPeersList();

          this.status = 'syncing';
          this.emit();

          const snapshot = await collectFullSnapshotFromDb(this.database);
          await this.sendEncrypted(conn, {
            type: 'sync:welcome',
            hostDeviceId: this.config.deviceId,
            hostDeviceName: this.config.deviceName,
            peers: this.connectedPeers,
            snapshot,
          });

          this.config.lastSyncedAt = new Date().toISOString();
          saveLiveSyncConfig(this.config, this.storage);
          this.status = 'hosting';
          this.emit();

          await this.broadcastPeersFromHost(conn.peer);
          return;
        }

        if (!authenticated) {
          conn.close();
          return;
        }

        if (msg.type === 'sync:delta') {
          this.status = 'syncing';
          this.emit();
          this.applyingRemote = true;
          try {
            await applyRemoteDeltaToDb(msg.delta, this.database);
          } finally {
            this.applyingRemote = false;
          }
          this.config.lastSyncedAt = new Date().toISOString();
          saveLiveSyncConfig(this.config, this.storage);
          this.status = 'hosting';
          this.emit();

          await this.sendEncrypted(conn, { type: 'sync:ack', msgId: msg.msgId });
          await this.broadcastEncryptedFromHost(msg, conn.peer);
          return;
        }

        if (msg.type === 'sync:snapshot') {
          this.status = 'syncing';
          this.emit();
          this.applyingRemote = true;
          try {
            await applyRemoteSnapshotToDb(msg.snapshot, this.database);
          } finally {
            this.applyingRemote = false;
          }
          this.config.lastSyncedAt = new Date().toISOString();
          saveLiveSyncConfig(this.config, this.storage);
          this.status = 'hosting';
          this.emit();

          await this.sendEncrypted(conn, { type: 'sync:ack', msgId: msg.msgId });
          await this.broadcastEncryptedFromHost(msg, conn.peer);
        }
      })();
    });

    conn.on('close', cleanupPeer);
    conn.on('error', cleanupPeer);
  }

  private syncHostPeersList() {
    this.connectedPeers = Array.from(this.hostClients.values()).map((entry) => entry.info);
    this.emit();
  }

  private async broadcastPeersFromHost(excludePeerId?: string) {
    await this.broadcastEncryptedFromHost(
      {
        type: 'sync:peers',
        peers: this.connectedPeers,
      },
      excludePeerId
    );
  }

  private async broadcastEncryptedFromHost(
    msg: LiveSyncWireMessage,
    excludePeerId?: string
  ): Promise<void> {
    if (!this.roomAesKey) return;
    const envelope = await encryptWireMessage(msg, this.roomAesKey);
    for (const [peerId, entry] of this.hostClients.entries()) {
      if (peerId === excludePeerId || !entry.conn.open) continue;
      try {
        entry.conn.send(envelope);
      } catch {
        // ignore broken peer; close event cleans it up
      }
    }
  }

  public async joinHost(options: { roomCode: string; deviceName?: string }): Promise<void> {
    this.installDbHooks();
    const roomCode = normalizeRoomCode(options.roomCode);
    if (!isValidRoomCode(roomCode)) {
      this.status = 'error';
      this.lastError = 'Kode sesi tidak valid. Masukkan kode 8 karakter dari Host (contoh: K7M9-P4X2).';
      this.emit();
      return;
    }

    const deviceName = options.deviceName?.trim() || this.config.deviceName;
    this.sessionSeq += 1;
    const seq = this.sessionSeq;

    this.clearTimers();
    this.teardownPeerOnly();

    this.config = {
      ...this.config,
      enabled: true,
      role: 'client',
      roomCode,
      deviceName,
    };
    saveLiveSyncConfig(this.config, this.storage);

    this.status = 'connecting';
    this.lastError = null;
    this.connectedPeers = [];
    this.reconnectAttempt = 0;
    this.emit();

    await this.openClientSession(seq);
  }

  private async openClientSession(seq: number): Promise<void> {
    if (seq !== this.sessionSeq || !this.config.enabled || this.config.role !== 'client') return;

    try {
      const [hostPeerId, aesKey] = await Promise.all([
        deriveHostPeerId(this.config.roomCode),
        deriveRoomAesKey(this.config.roomCode),
      ]);
      if (seq !== this.sessionSeq) return;
      this.roomAesKey = aesKey;

      this.teardownPeerOnly();
      const peer = await this.peerFactory();
      if (seq !== this.sessionSeq) {
        peer.destroy();
        return;
      }
      this.peer = peer;

      peer.on('open', () => {
        if (seq !== this.sessionSeq || this.peer !== peer) return;
        const conn = peer.connect(hostPeerId, {
          reliable: true,
          serialization: 'json',
        });
        this.clientConn = conn;

        conn.on('open', () => {
          if (seq !== this.sessionSeq || this.clientConn !== conn) return;
          this.reconnectAttempt = 0;
          this.status = 'syncing';
          this.lastError = null;
          this.emit();

          void this.sendEncrypted(conn, {
            type: 'sync:hello',
            deviceId: this.config.deviceId,
            deviceName: this.config.deviceName,
          });
        });

        conn.on('data', (raw) => {
          if (seq !== this.sessionSeq || this.clientConn !== conn || !this.roomAesKey) return;
          void this.handleClientMessage(raw, conn, seq);
        });

        conn.on('close', () => {
          if (seq !== this.sessionSeq || this.clientConn !== conn) return;
          this.clientConn = null;
          this.connectedPeers = [];
          if (this.config.enabled) {
            this.status = 'reconnecting';
            this.lastError = 'Host sedang offline. Akan menyambung otomatis saat Host aktif lagi.';
            this.emit();
            this.scheduleReconnect(seq);
          } else {
            this.status = 'off';
            this.emit();
          }
        });

        conn.on('error', () => {
          if (seq !== this.sessionSeq || this.clientConn !== conn) return;
          this.status = 'reconnecting';
          this.lastError = 'Koneksi ke Host terganggu. Mencoba menyambung ulang...';
          this.emit();
          this.scheduleReconnect(seq);
        });
      });

      peer.on('error', (err) => {
        if (seq !== this.sessionSeq || this.peer !== peer) return;
        const errType = err?.type ?? '';
        if (errType === 'peer-unavailable') {
          this.status = 'reconnecting';
          this.lastError =
            'Host dengan kode tersebut belum aktif. Pastikan Host sudah menekan "Jalankan Live Sync".';
          this.emit();
          this.scheduleReconnect(seq);
          return;
        }
        this.status = 'reconnecting';
        this.lastError =
          err?.message || 'Gagal menghubungi Host. Mencoba menyambung ulang secara otomatis...';
        this.emit();
        this.scheduleReconnect(seq);
      });
    } catch (error) {
      if (seq !== this.sessionSeq) return;
      this.status = 'error';
      this.lastError =
        error instanceof Error ? error.message : 'Gagal menyambung ke Host Live Sync.';
      this.emit();
    }
  }

  private async handleClientMessage(
    raw: unknown,
    conn: SyncDataConnectionLike,
    seq: number
  ): Promise<void> {
    if (seq !== this.sessionSeq || !this.roomAesKey) return;
    const msg = await decryptWireMessage(raw, this.roomAesKey);
    if (!msg) return;

    if (msg.type === 'sync:welcome') {
      this.applyingRemote = true;
      try {
        await applyRemoteSnapshotToDb(msg.snapshot, this.database);
      } finally {
        this.applyingRemote = false;
      }

      const hostEntry: ConnectedPeerInfo = {
        peerId: conn.peer,
        deviceId: msg.hostDeviceId,
        deviceName: msg.hostDeviceName || 'Host Finora',
        connectedAt: new Date().toISOString(),
      };
      this.connectedPeers = [hostEntry, ...msg.peers.filter((p) => p.deviceId !== this.config.deviceId)];
      this.config.lastSyncedAt = new Date().toISOString();
      saveLiveSyncConfig(this.config, this.storage);
      this.status = 'connected';
      this.lastError = null;
      this.emit();

      // Push any queued offline mutations, or push local snapshot so Host gets client's pre-existing records
      if (!isDeltaEmpty(this.outbox)) {
        await this.flushOutbox();
      } else {
        await this.pushFullSnapshot();
      }
      return;
    }

    if (msg.type === 'sync:peers') {
      const hostOnly = this.connectedPeers.slice(0, 1);
      this.connectedPeers = [
        ...hostOnly,
        ...msg.peers.filter((p) => p.deviceId !== this.config.deviceId),
      ];
      this.emit();
      return;
    }

    if (msg.type === 'sync:delta') {
      if (msg.originDeviceId === this.config.deviceId) return;
      this.status = 'syncing';
      this.emit();
      this.applyingRemote = true;
      try {
        await applyRemoteDeltaToDb(msg.delta, this.database);
      } finally {
        this.applyingRemote = false;
      }
      this.config.lastSyncedAt = new Date().toISOString();
      saveLiveSyncConfig(this.config, this.storage);
      this.status = 'connected';
      this.emit();
      return;
    }

    if (msg.type === 'sync:snapshot') {
      if (msg.originDeviceId === this.config.deviceId) return;
      this.status = 'syncing';
      this.emit();
      this.applyingRemote = true;
      try {
        await applyRemoteSnapshotToDb(msg.snapshot, this.database);
      } finally {
        this.applyingRemote = false;
      }
      this.config.lastSyncedAt = new Date().toISOString();
      saveLiveSyncConfig(this.config, this.storage);
      this.status = 'connected';
      this.emit();
      return;
    }

    if (msg.type === 'sync:ack') {
      this.config.lastSyncedAt = new Date().toISOString();
      saveLiveSyncConfig(this.config, this.storage);
      this.emit();
    }
  }

  private async sendEncrypted(
    conn: SyncDataConnectionLike,
    msg: LiveSyncWireMessage
  ): Promise<boolean> {
    if (!conn.open || !this.roomAesKey) return false;
    try {
      const envelope = await encryptWireMessage(msg, this.roomAesKey);
      conn.send(envelope);
      return true;
    } catch {
      return false;
    }
  }

  public async flushOutbox(): Promise<boolean> {
    if (isDeltaEmpty(this.outbox)) return true;

    const deltaToSend: SyncDeltaPayload = {
      upserts: { ...this.outbox.upserts },
      deletes: { ...this.outbox.deletes },
    };

    const msg: LiveSyncWireMessage = {
      type: 'sync:delta',
      msgId: generateId('msg'),
      originDeviceId: this.config.deviceId,
      sentAt: new Date().toISOString(),
      delta: deltaToSend,
    };

    if (this.config.role === 'host') {
      if (this.hostClients.size === 0) return false;
      this.outbox = { upserts: {}, deletes: {} };
      saveOutboxDelta(this.outbox, this.storage);
      await this.broadcastEncryptedFromHost(msg);
      this.config.lastSyncedAt = new Date().toISOString();
      saveLiveSyncConfig(this.config, this.storage);
      this.emit();
      return true;
    }

    if (!this.clientConn || !this.clientConn.open) {
      return false;
    }

    const ok = await this.sendEncrypted(this.clientConn, msg);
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
    const snapshot = await collectFullSnapshotFromDb(this.database);
    const msg: LiveSyncWireMessage = {
      type: 'sync:snapshot',
      msgId: generateId('snap'),
      originDeviceId: this.config.deviceId,
      sentAt: new Date().toISOString(),
      snapshot,
    };

    if (this.config.role === 'host') {
      if (this.hostClients.size === 0) return false;
      await this.broadcastEncryptedFromHost(msg);
      this.config.lastSyncedAt = new Date().toISOString();
      saveLiveSyncConfig(this.config, this.storage);
      this.emit();
      return true;
    }

    if (!this.clientConn || !this.clientConn.open) {
      return false;
    }

    const ok = await this.sendEncrypted(this.clientConn, msg);
    if (ok) {
      this.config.lastSyncedAt = new Date().toISOString();
      saveLiveSyncConfig(this.config, this.storage);
      this.emit();
    }
    return ok;
  }

  public stop(): void {
    this.sessionSeq += 1;
    this.config = { ...this.config, enabled: false };
    saveLiveSyncConfig(this.config, this.storage);
    this.clearTimers();
    this.teardownPeerOnly();
    this.roomAesKey = null;
    this.status = 'off';
    this.connectedPeers = [];
    this.lastError = null;
    this.reconnectAttempt = 0;
    this.emit();
  }

  private scheduleReconnect(seq: number) {
    if (seq !== this.sessionSeq || !this.config.enabled) return;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
    }
    const delayMs = Math.min(15_000, 2_000 * Math.pow(2, this.reconnectAttempt));
    this.reconnectAttempt = Math.min(3, this.reconnectAttempt + 1);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (seq !== this.sessionSeq || !this.config.enabled) return;
      if (this.config.role === 'host') {
        void this.openHostSession(seq);
      } else {
        void this.openClientSession(seq);
      }
    }, delayMs);
  }

  private clearTimers() {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.flushTimer !== null) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
  }

  private teardownPeerOnly() {
    for (const entry of this.hostClients.values()) {
      try {
        entry.conn.close();
      } catch {
        // ignore
      }
    }
    this.hostClients.clear();

    if (this.clientConn) {
      try {
        this.clientConn.close();
      } catch {
        // ignore
      }
      this.clientConn = null;
    }

    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
  }
}

export const liveSyncManager = new LiveSyncManager();

export function getLiveSyncRoleLabel(role: LiveSyncRole): string {
  return role === 'host' ? 'Host (Utama)' : 'Client (Tersambung)';
}
