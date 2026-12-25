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
  parseRoomPairingInput,
} from '@/domain/liveSyncProtocol';
import {
  EncryptedFrameReassembler,
  deriveRoomAesKey,
  deriveRoomTopic,
  encryptWireToFrames,
} from '@/lib/liveSyncCrypto';
import {
  buildMqttConnectPacket,
  buildMqttPublishPacket,
  buildMqttSubscribePacket,
  parseMqttPublishPayload,
  tryDecodeMqttPacket,
  type LiveSyncRoomConnection,
  type MqttRoomClientCallbacks,
} from '@/lib/mqttWssClient';
import {
  LiveSyncManager,
  applyRemoteDeltaToDb,
  type LiveSyncTransportFactory,
} from '@/services/liveSyncService';

function createInMemoryBroker(): LiveSyncTransportFactory {
  const subscribers = new Map<string, Set<{ callbacks: MqttRoomClientCallbacks; open: boolean }>>();

  return (topic, callbacks, preferredRelayIndex = 0): LiveSyncRoomConnection => {
    const entry = { callbacks, open: false };
    let topicSet = subscribers.get(topic);
    if (!topicSet) {
      topicSet = new Set();
      subscribers.set(topic, topicSet);
    }
    topicSet.add(entry);

    setTimeout(() => {
      if (topicSet?.has(entry)) {
        entry.open = true;
        callbacks.onReady(preferredRelayIndex);
      }
    }, 0);

    return {
      get isOpen() {
        return entry.open;
      },
      get relayIndex() {
        return preferredRelayIndex;
      },
      publish(payload: string): boolean {
        if (!entry.open) return false;
        const targets = Array.from(subscribers.get(topic) ?? []);
        for (const target of targets) {
          if (!target.open) continue;
          setTimeout(() => {
            if (target.open) {
              target.callbacks.onMessage(payload);
            }
          }, 0);
        }
        return true;
      },
      close() {
        entry.open = false;
        subscribers.get(topic)?.delete(entry);
      },
    };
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

async function waitForCondition(predicate: () => Promise<boolean> | boolean, timeoutMs = 4000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await predicate()) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error('Timed out waiting for Live Sync condition');
}

describe('Hardened Browser-Native E2E Encrypted WSS Live Sync', () => {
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

  it('generates 16-char 80-bit room codes and parses pairing URIs with relayIndex', () => {
    const code = generateRoomCode();
    expect(code).toMatch(/^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);
    expect(isValidRoomCode(code)).toBe(true);
    expect(normalizeRoomCode(`  finora-room://${code.toLowerCase()}?r=1  `)).toBe(code);
    expect(buildRoomPairingUri(code, 0)).toBe(`finora-room://${code}`);
    expect(buildRoomPairingUri(code, 1)).toBe(`finora-room://${code}?r=1`);
    expect(parseRoomPairingInput(`finora-room://${code}?r=1`)).toEqual({
      roomCode: code,
      relayIndex: 1,
    });
    expect(isValidRoomCode('ABC123')).toBe(false);
  });

  it('encodes and decodes MQTT 3.1.1 packets including multi-byte remaining length', () => {
    const connPkt = buildMqttConnectPacket('fnr_client_1');
    expect(connPkt[0]).toBe(0x10);
    const subPkt = buildMqttSubscribePacket(1, 'finora/live/v3/test');
    expect(subPkt[0]).toBe(0x82);

    const largeMessage = 'A'.repeat(25_000);
    const pubPkt = buildMqttPublishPacket('finora/live/v3/test', largeMessage);
    // QoS 0 & retain=0 -> fixed header byte strictly 0x30
    expect(pubPkt[0]).toBe(0x30);

    // Partial slice returns null until full packet arrives
    expect(tryDecodeMqttPacket(pubPkt.subarray(0, 100))).toBeNull();

    const decoded = tryDecodeMqttPacket(pubPkt);
    expect(decoded).not.toBeNull();
    expect(decoded?.bytesConsumed).toBe(pubPkt.length);
    const parsed = parseMqttPublishPayload(decoded!);
    expect(parsed).toEqual({
      topic: 'finora/live/v3/test',
      message: largeMessage,
    });
  });

  it('enforces PBKDF2 100k + AES-256-GCM E2E confidentiality and chunks large payloads', async () => {
    const roomCode = 'K7M9-P4X2-W8R3';
    const [topic, key, wrongKey] = await Promise.all([
      deriveRoomTopic(roomCode),
      deriveRoomAesKey(roomCode),
      deriveRoomAesKey('N5Q3-H6T9-M2B7'),
    ]);

    expect(topic).toMatch(/^finora\/live\/v3\/[a-f0-9]{32}$/);
    expect(topic.toUpperCase()).not.toContain('K7M9');

    const bigNote = 'Transaksi Rahasia '.repeat(3000);
    const frames = await encryptWireToFrames(
      {
        type: 'sync:hello',
        senderId: 'dev-laptop',
        deviceName: bigNote,
      },
      key,
      10_000
    );

    expect(frames.length).toBeGreaterThan(2);
    for (const f of frames) {
      expect(f).not.toContain('Transaksi Rahasia');
    }

    // Wrong key fails closed
    const badReassembler = new EncryptedFrameReassembler();
    let badResult = null;
    for (const f of frames) {
      badResult = await badReassembler.ingest(f, wrongKey);
    }
    expect(badResult).toBeNull();

    // Right key reassembles and decrypts cleanly
    const goodReassembler = new EncryptedFrameReassembler();
    let goodResult = null;
    for (const f of frames) {
      goodResult = await goodReassembler.ingest(f, key);
    }
    expect(goodResult).toEqual({
      type: 'sync:hello',
      senderId: 'dev-laptop',
      deviceName: bigNote,
    });
  });

  it('merges deltas with Last-Write-Wins & collapses outbox create+delete', async () => {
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

    const merged = mergeDeltaIntoOutbox(
      {
        upserts: {
          transactions: [makeTx({ id: 'tx-temp', amount: 1_000, note: 'Hapus' })],
        },
        deletes: {},
      },
      { upserts: {}, deletes: { transactions: ['tx-temp'] } }
    );
    expect(merged.upserts.transactions).toBeUndefined();
    expect(merged.deletes.transactions).toEqual(['tx-temp']);
  });

  it('syncs Host, Phone, and Tablet bidirectionally including waiting_host auto-discovery and clean bye', async () => {
    const broker = createInMemoryBroker();
    const roomCode = 'K7M9-P4X2-W8R3';

    const hostDb = new FinoraDatabase(`FinoraHost-${Date.now()}`);
    const phoneDb = new FinoraDatabase(`FinoraPhone-${Date.now()}`);
    const tabletDb = new FinoraDatabase(`FinoraTablet-${Date.now()}`);
    databasesToClose.push(hostDb, phoneDb, tabletDb);
    await Promise.all([hostDb.open(), phoneDb.open(), tabletDb.open()]);

    await hostDb.transactions.put(
      makeTx({
        id: 'tx-host-initial',
        type: 'income',
        amount: 5_000_000,
        categoryId: 'cat-salary',
        accountId: 'acc-bank',
        paymentMethod: 'bank_transfer',
        note: 'Gaji di Laptop',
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
      transportFactory: broker,
      storage: createMemoryStorage(),
      debounceMs: 20,
    });
    const phone = new LiveSyncManager({
      database: phoneDb,
      transportFactory: broker,
      storage: createMemoryStorage(),
      debounceMs: 20,
    });
    const tablet = new LiveSyncManager({
      database: tabletDb,
      transportFactory: broker,
      storage: createMemoryStorage(),
      debounceMs: 20,
    });

    // Phone joins BEFORE Host starts -> enters waiting_host calmly
    await phone.joinHost({ roomCode, deviceName: 'HP Android' });
    await waitForCondition(() => phone.getSnapshot().status === 'waiting_host');

    // Host starts -> publishes sync:host_online -> Phone automatically discovers & syncs!
    await host.startHost({ roomCode, deviceName: 'Laptop Utama' });
    await waitForCondition(() => host.getSnapshot().status === 'hosting');

    await tablet.joinHost({ roomCode, deviceName: 'Tablet Kerja' });

    await waitForCondition(async () => {
      const hostHasPhone = Boolean(await hostDb.transactions.get('tx-phone-initial'));
      const phoneHasHost = Boolean(await phoneDb.transactions.get('tx-host-initial'));
      const tabletHasBoth =
        Boolean(await tabletDb.transactions.get('tx-host-initial')) &&
        Boolean(await tabletDb.transactions.get('tx-phone-initial'));
      return hostHasPhone && phoneHasHost && tabletHasBoth;
    });

    expect(host.getSnapshot().peerCount).toBe(2);
    expect(phone.getSnapshot().status).toBe('connected');

    // Live create on Host streams to Phone & Tablet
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

    // Live delete on Phone propagates to Host & Tablet
    await phoneDb.transactions.delete('tx-live-1');

    await waitForCondition(async () => {
      const h = await hostDb.transactions.get('tx-live-1');
      const t = await tabletDb.transactions.get('tx-live-1');
      return h === undefined && t === undefined;
    });

    // Host stops -> publishes sync:bye -> Phone gracefully transitions to waiting_host
    host.stop();
    await waitForCondition(() => phone.getSnapshot().status === 'waiting_host');

    phone.stop();
    tablet.stop();
    expect(host.getSnapshot().status).toBe('off');
    expect(phone.getSnapshot().status).toBe('off');
    expect(host.getSnapshot().config.enabled).toBe(false);
  });
});
