import 'fake-indexeddb/auto';
import { describe, expect, it, afterEach } from 'vitest';
import { FinoraDatabase } from '@/db/database';
import type { TransactionRecord } from '@/db/types';
import {
  buildRoomPairingUri,
  generateRoomCode,
  isValidRoomCode,
  mergeDeltaIntoOutbox,
  normalizeRoomCode,
} from '@/domain/liveSyncProtocol';
import {
  decryptWireMessage,
  deriveHostPeerId,
  deriveRoomAesKey,
  encryptWireMessage,
} from '@/lib/liveSyncCrypto';
import {
  LiveSyncManager,
  applyRemoteDeltaToDb,
  type SyncDataConnectionLike,
  type SyncPeerFactory,
  type SyncPeerLike,
} from '@/services/liveSyncService';

type ListenerFn = (...args: never[]) => void;

class FakeEventEmitter {
  private handlers = new Map<string, ListenerFn[]>();

  protected register(event: string, cb: ListenerFn) {
    const list = this.handlers.get(event) ?? [];
    list.push(cb);
    this.handlers.set(event, list);
  }

  emit(event: string, ...args: unknown[]) {
    for (const cb of this.handlers.get(event) ?? []) {
      (cb as (...a: unknown[]) => void)(...args);
    }
  }
}

class InMemoryDataConnection extends FakeEventEmitter implements SyncDataConnectionLike {
  public open = false;
  public counterpart: InMemoryDataConnection | null = null;
  constructor(public readonly peer: string) {
    super();
  }

  on(event: 'open', cb: () => void): void;
  on(event: 'data', cb: (data: unknown) => void): void;
  on(event: 'close', cb: () => void): void;
  on(event: 'error', cb: (err: unknown) => void): void;
  on(event: string, cb: ListenerFn): void {
    this.register(event, cb);
  }

  send(data: unknown): void {
    if (!this.open || !this.counterpart || !this.counterpart.open) return;
    const payload = structuredClone(data);
    queueMicrotask(() => {
      if (this.counterpart?.open) {
        this.counterpart.emit('data', payload);
      }
    });
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.emit('close');
    if (this.counterpart && this.counterpart.open) {
      this.counterpart.open = false;
      this.counterpart.emit('close');
    }
  }
}

function createInMemoryPeerBroker(): SyncPeerFactory {
  const registry = new Map<string, InMemoryPeer>();
  let seq = 0;

  class InMemoryPeer extends FakeEventEmitter implements SyncPeerLike {
    public destroyed = false;
    public disconnected = false;
    constructor(public readonly id: string) {
      super();
      registry.set(id, this);
      setTimeout(() => {
        if (!this.destroyed) {
          this.emit('open', this.id);
        }
      }, 0);
    }

    on(event: 'open', cb: (id: string) => void): void;
    on(event: 'connection', cb: (conn: SyncDataConnectionLike) => void): void;
    on(event: 'disconnected', cb: () => void): void;
    on(event: 'close', cb: () => void): void;
    on(event: 'error', cb: (err: { type?: string; message?: string }) => void): void;
    on(event: string, cb: ListenerFn): void {
      this.register(event, cb);
    }

    connect(peerId: string): SyncDataConnectionLike {
      const clientConn = new InMemoryDataConnection(peerId);
      const target = registry.get(peerId);
      if (!target || target.destroyed) {
        setTimeout(() => {
          this.emit('error', { type: 'peer-unavailable', message: 'Peer not found' });
        }, 0);
        return clientConn;
      }

      const hostConn = new InMemoryDataConnection(this.id);
      clientConn.counterpart = hostConn;
      hostConn.counterpart = clientConn;

      setTimeout(() => {
        if (this.destroyed || target.destroyed) return;
        clientConn.open = true;
        hostConn.open = true;
        target.emit('connection', hostConn);
        clientConn.emit('open');
        hostConn.emit('open');
      }, 0);

      return clientConn;
    }

    reconnect(): void {
      this.disconnected = false;
    }

    destroy(): void {
      this.destroyed = true;
      registry.delete(this.id);
      this.emit('close');
    }
  }

  return async (id?: string): Promise<SyncPeerLike> => {
    const peerId = id ?? `client-peer-${++seq}`;
    if (registry.has(peerId)) {
      throw new Error('unavailable-id');
    }
    return new InMemoryPeer(peerId);
  };
}

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k: string) => map.get(k) ?? null,
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    removeItem: (k: string) => {
      map.delete(k);
    },
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

function makeTx(
  overrides: Partial<TransactionRecord> & Pick<TransactionRecord, 'id' | 'amount' | 'note'>
): TransactionRecord {
  const now = overrides.updatedAt ?? overrides.createdAt ?? '2026-12-25T08:00:00.000Z';
  return {
    type: 'expense',
    date: '2026-12-25',
    categoryId: 'cat-food',
    accountId: 'acc-cash',
    paymentMethod: 'cash',
    recurringRuleId: null,
    recurringOccurrenceDate: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

async function waitForCondition(predicate: () => Promise<boolean> | boolean, timeoutMs = 3000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await predicate()) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error('Timed out waiting for Live Sync condition');
}

describe('Browser-Native E2E Encrypted WebRTC Live Sync', () => {
  const databasesToClose: FinoraDatabase[] = [];

  afterEach(async () => {
    while (databasesToClose.length > 0) {
      const d = databasesToClose.pop();
      if (d) {
        d.close();
        await d.delete();
      }
    }
  });

  it('generates, normalizes, and validates room codes & finora-room URIs', () => {
    const code = generateRoomCode();
    expect(code).toMatch(/^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);
    expect(isValidRoomCode(code)).toBe(true);
    expect(normalizeRoomCode(`  finora-room://${code.toLowerCase()}  `)).toBe(code);
    expect(buildRoomPairingUri(code)).toBe(`finora-room://${code}`);
    expect(normalizeRoomCode('abc')).toBe('');
    expect(isValidRoomCode('')).toBe(false);
  });

  it('derives opaque Peer IDs and enforces AES-256-GCM E2E confidentiality', async () => {
    const roomCode = 'K7M9-P4X2';
    const peerId = await deriveHostPeerId(roomCode);
    expect(peerId).toMatch(/^finora-h-[a-f0-9]{24}$/);
    expect(peerId.toUpperCase()).not.toContain('K7M9');
    expect(peerId.toUpperCase()).not.toContain('P4X2');

    const key = await deriveRoomAesKey(roomCode);
    const wrongKey = await deriveRoomAesKey('W2R8-N5Q3');

    const envelope = await encryptWireMessage(
      {
        type: 'sync:hello',
        deviceId: 'dev-1',
        deviceName: 'Laptop Kerja',
      },
      key
    );

    expect(envelope.v).toBe(1);
    expect(JSON.stringify(envelope)).not.toContain('Laptop Kerja');

    const decrypted = await decryptWireMessage(envelope, key);
    expect(decrypted).toEqual({
      type: 'sync:hello',
      deviceId: 'dev-1',
      deviceName: 'Laptop Kerja',
    });

    const rejected = await decryptWireMessage(envelope, wrongKey);
    expect(rejected).toBeNull();
  });

  it('merges deltas with Last-Write-Wins & propagates deletes in IndexedDB', async () => {
    const testDb = new FinoraDatabase(`FinoraLww-${Date.now()}`);
    databasesToClose.push(testDb);
    await testDb.open();

    await testDb.transactions.put(
      makeTx({
        id: 'tx-1',
        amount: 25_000,
        note: 'Versi Lama',
        createdAt: '2026-12-25T08:00:00.000Z',
        updatedAt: '2026-12-25T08:00:00.000Z',
      })
    );

    // Older incoming update must be ignored
    await applyRemoteDeltaToDb(
      {
        upserts: {
          transactions: [
            makeTx({
              id: 'tx-1',
              amount: 10_000,
              note: 'Usang',
              createdAt: '2026-12-25T07:00:00.000Z',
              updatedAt: '2026-12-25T07:00:00.000Z',
            }),
          ],
        },
        deletes: {},
      },
      testDb
    );
    expect((await testDb.transactions.get('tx-1'))?.note).toBe('Versi Lama');

    // Newer incoming update wins
    await applyRemoteDeltaToDb(
      {
        upserts: {
          transactions: [
            makeTx({
              id: 'tx-1',
              amount: 42_000,
              note: 'Versi Baru',
              createdAt: '2026-12-25T08:00:00.000Z',
              updatedAt: '2026-12-25T09:00:00.000Z',
            }),
          ],
        },
        deletes: {},
      },
      testDb
    );
    expect((await testDb.transactions.get('tx-1'))?.amount).toBe(42_000);

    // Outbox merge collapses create + delete cleanly
    const merged = mergeDeltaIntoOutbox(
      {
        upserts: {
          transactions: [
            makeTx({
              id: 'tx-temp',
              amount: 1_000,
              note: 'Hapus',
              createdAt: '2026-12-25T09:00:00.000Z',
              updatedAt: '2026-12-25T09:00:00.000Z',
            }),
          ],
        },
        deletes: {},
      },
      { upserts: {}, deletes: { transactions: ['tx-temp'] } }
    );
    expect(merged.upserts.transactions).toBeUndefined();
    expect(merged.deletes.transactions).toEqual(['tx-temp']);
  });

  it('syncs Host, Phone, and Tablet bidirectionally in real-time over E2E encrypted WebRTC', async () => {
    const broker = createInMemoryPeerBroker();
    const roomCode = 'K7M9-P4X2';

    const hostDb = new FinoraDatabase(`FinoraHost-${Date.now()}`);
    const phoneDb = new FinoraDatabase(`FinoraPhone-${Date.now()}`);
    const tabletDb = new FinoraDatabase(`FinoraTablet-${Date.now()}`);
    databasesToClose.push(hostDb, phoneDb, tabletDb);
    await Promise.all([hostDb.open(), phoneDb.open(), tabletDb.open()]);

    // Pre-existing data on Host AND pre-existing unique data on Phone
    await hostDb.transactions.put(
      makeTx({
        id: 'tx-host-initial',
        type: 'income',
        amount: 5_000_000,
        categoryId: 'cat-salary',
        accountId: 'acc-bank',
        paymentMethod: 'bank_transfer',
        note: 'Gaji di Laptop',
        createdAt: '2026-12-25T08:00:00.000Z',
        updatedAt: '2026-12-25T08:00:00.000Z',
      })
    );

    await phoneDb.transactions.put(
      makeTx({
        id: 'tx-phone-initial',
        amount: 35_000,
        note: 'Kopi di HP',
        createdAt: '2026-12-25T08:15:00.000Z',
        updatedAt: '2026-12-25T08:15:00.000Z',
      })
    );

    const host = new LiveSyncManager({
      database: hostDb,
      peerFactory: broker,
      storage: createMemoryStorage(),
      debounceMs: 20,
    });
    const phone = new LiveSyncManager({
      database: phoneDb,
      peerFactory: broker,
      storage: createMemoryStorage(),
      debounceMs: 20,
    });
    const tablet = new LiveSyncManager({
      database: tabletDb,
      peerFactory: broker,
      storage: createMemoryStorage(),
      debounceMs: 20,
    });

    await host.startHost({ roomCode, deviceName: 'Laptop Utama' });
    await waitForCondition(() => host.getSnapshot().status === 'hosting');

    await phone.joinHost({ roomCode, deviceName: 'HP Android' });
    await tablet.joinHost({ roomCode, deviceName: 'Tablet Kerja' });

    // Wait for bidirectional union sync across all 3 devices
    await waitForCondition(async () => {
      const hostHasPhone = Boolean(await hostDb.transactions.get('tx-phone-initial'));
      const phoneHasHost = Boolean(await phoneDb.transactions.get('tx-host-initial'));
      const tabletHasBoth =
        Boolean(await tabletDb.transactions.get('tx-host-initial')) &&
        Boolean(await tabletDb.transactions.get('tx-phone-initial'));
      return hostHasPhone && phoneHasHost && tabletHasBoth;
    });

    expect(host.getSnapshot().peerCount).toBe(2);

    // Live mutation on Host automatically streams to Phone & Tablet
    await hostDb.transactions.put(
      makeTx({
        id: 'tx-live-1',
        amount: 88_000,
        accountId: 'acc-bank',
        paymentMethod: 'e_wallet',
        note: 'Makan Siang Live',
        createdAt: '2026-12-25T12:00:00.000Z',
        updatedAt: '2026-12-25T12:00:00.000Z',
      })
    );

    await waitForCondition(async () => {
      const p = await phoneDb.transactions.get('tx-live-1');
      const t = await tabletDb.transactions.get('tx-live-1');
      return p?.amount === 88_000 && t?.amount === 88_000;
    });

    // Live delete on Phone automatically propagates to Host & Tablet
    await phoneDb.transactions.delete('tx-live-1');

    await waitForCondition(async () => {
      const h = await hostDb.transactions.get('tx-live-1');
      const t = await tabletDb.transactions.get('tx-live-1');
      return h === undefined && t === undefined;
    });

    // Stopping cleanly resets state to off
    phone.stop();
    tablet.stop();
    host.stop();
    expect(host.getSnapshot().status).toBe('off');
    expect(phone.getSnapshot().status).toBe('off');
    expect(host.getSnapshot().config.enabled).toBe(false);
  });
});
