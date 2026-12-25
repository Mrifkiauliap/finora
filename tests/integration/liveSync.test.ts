import 'fake-indexeddb/auto';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { FinoraDatabase } from '@/db/database';
import {
  buildWebSocketConnectUrl,
  mergeDeltaIntoOutbox,
  normalizeWebSocketUrl,
  parsePairingUri,
  type LiveSyncWireMessage,
} from '@/domain/liveSyncProtocol';
import { initializeApp } from '@/services/bootstrapService';
import {
  applyRemoteDeltaToDb,
  applyRemoteSnapshotToDb,
  collectFullSnapshotFromDb,
} from '@/services/liveSyncService';
import { createTransaction } from '@/services/transactionService';
// @ts-expect-error ESM helper script
import { startLocalSyncServer } from '../../scripts/local-sync-server.mjs';
// @ts-expect-error ESM helper script
import { decodeWebSocketFrames, encodeTextFrame } from '../../scripts/lib/wsCodec.mjs';

describe('Local WebSocket Live Sync Protocol, LWW Merge & Companion Server', () => {
  const databases: FinoraDatabase[] = [];
  const tempDirs: string[] = [];
  const servers: Array<{ close: () => Promise<void> }> = [];

  function createTestDb() {
    const db = new FinoraDatabase(`finora_livesync_${Math.random().toString(36).slice(2)}`);
    databases.push(db);
    return db;
  }

  function createTempDir() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'finora-sync-test-'));
    tempDirs.push(dir);
    return dir;
  }

  afterEach(async () => {
    while (servers.length > 0) {
      const srv = servers.pop()!;
      await srv.close();
    }
    while (databases.length > 0) {
      const db = databases.pop()!;
      db.close();
      await db.delete();
    }
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('parses pairing URIs and normalizes WebSocket URLs safely', () => {
    expect(normalizeWebSocketUrl('192.168.1.5:4567')).toBe('ws://192.168.1.5:4567');
    expect(normalizeWebSocketUrl('https://sync.local')).toBe('wss://sync.local');

    const parsed = parsePairingUri('finora-sync://ws://192.168.1.5:4567?token=secret123');
    expect(parsed).toEqual({
      serverUrl: 'ws://192.168.1.5:4567',
      token: 'secret123',
    });

    expect(parsePairingUri('ws://192.168.1.5:4567')).toBeNull();
    expect(buildWebSocketConnectUrl('192.168.1.5:4567', 'tok')).toBe(
      'ws://192.168.1.5:4567/?token=tok'
    );
  });

  it('encodes/decodes RFC 6455 WebSocket frames cleanly', () => {
    const msg = JSON.stringify({ hello: 'finora', amount: 150000 });
    const frame = encodeTextFrame(msg);
    const { frames, remaining } = decodeWebSocketFrames(frame);
    expect(remaining.length).toBe(0);
    expect(frames).toHaveLength(1);
    expect(frames[0]?.opcode).toBe(0x1);
    expect(frames[0]?.payload.toString('utf8')).toBe(msg);
  });

  it('merges outbox deltas and applies remote LWW deltas & tombstones to FinoraDB', async () => {
    const laptopDb = createTestDb();
    const phoneDb = createTestDb();
    await initializeApp('2026-12-25', laptopDb, { seedDemoOnFirstRun: false });
    await initializeApp('2026-12-25', phoneDb, { seedDemoOnFirstRun: false });

    const txRes = await createTransaction(
      {
        type: 'expense',
        amount: 45_000,
        categoryId: 'cat-sys-food',
        accountId: 'acc-sys-cash',
        date: '2026-12-25',
        note: 'Kopi pagi',
        paymentMethod: 'cash',
      },
      laptopDb
    );
    expect(txRes.ok).toBe(true);
    if (!txRes.ok) return;

    const outbox = mergeDeltaIntoOutbox(
      { upserts: {}, deletes: {} },
      { upserts: { transactions: [txRes.data] }, deletes: {} }
    );
    expect(outbox.upserts.transactions).toHaveLength(1);

    await applyRemoteDeltaToDb(outbox, phoneDb);
    const syncedTx = await phoneDb.transactions.get(txRes.data.id);
    expect(syncedTx?.note).toBe('Kopi pagi');
    expect(syncedTx?.amount).toBe(45_000);

    // Tombstone deletion on snapshot sync
    const snap = await collectFullSnapshotFromDb(laptopDb);
    await applyRemoteSnapshotToDb(
      snap,
      {
        transactions: [
          {
            id: txRes.data.id,
            deletedAt: '2099-01-01T00:00:00.000Z',
          },
        ],
      },
      phoneDb
    );
    expect(await phoneDb.transactions.get(txRes.data.id)).toBeUndefined();
  });

  it('relays live deltas between Laptop and Phone via local WebSocket server and catches up late peers', async () => {
    const dataDir = createTempDir();
    const srv = await startLocalSyncServer({
      port: 0,
      host: '127.0.0.1',
      dataDir,
      token: 'test-token-abc',
    });
    servers.push(srv);

    const laptopDb = createTestDb();
    const phoneDb = createTestDb();
    const tabletDb = createTestDb();
    await initializeApp('2026-12-25', laptopDb, { seedDemoOnFirstRun: false });
    await initializeApp('2026-12-25', phoneDb, { seedDemoOnFirstRun: false });
    await initializeApp('2026-12-25', tabletDb, { seedDemoOnFirstRun: false });

    const url = `ws://127.0.0.1:${srv.port}/?token=test-token-abc`;

    const connectClient = (deviceId: string) =>
      new Promise<{
        ws: WebSocket;
        messages: LiveSyncWireMessage[];
        waitFor: (pred: (m: LiveSyncWireMessage) => boolean) => Promise<LiveSyncWireMessage>;
      }>((resolve, reject) => {
        const ws = new WebSocket(url);
        const messages: LiveSyncWireMessage[] = [];
        const waiters: Array<{
          pred: (m: LiveSyncWireMessage) => boolean;
          res: (m: LiveSyncWireMessage) => void;
        }> = [];

        ws.addEventListener('message', (ev) => {
          const parsed = JSON.parse(String(ev.data)) as LiveSyncWireMessage;
          messages.push(parsed);
          for (let i = waiters.length - 1; i >= 0; i--) {
            const w = waiters[i]!;
            if (w.pred(parsed)) {
              waiters.splice(i, 1);
              w.res(parsed);
            }
          }
        });

        ws.addEventListener('open', () => {
          ws.send(
            JSON.stringify({
              type: 'sync:hello',
              deviceId,
              deviceName: deviceId,
              lastSeq: 0,
            })
          );
          resolve({
            ws,
            messages,
            waitFor: (pred) => {
              const existing = messages.find(pred);
              if (existing) return Promise.resolve(existing);
              return new Promise((r) => waiters.push({ pred, res: r }));
            },
          });
        });

        ws.addEventListener('error', (err) => reject(err));
      });

    const laptop = await connectClient('laptop-1');
    await laptop.waitFor((m) => m.type === 'sync:welcome');

    const phone = await connectClient('phone-1');
    await phone.waitFor((m) => m.type === 'sync:welcome');

    const txRes = await createTransaction(
      {
        type: 'expense',
        amount: 88_000,
        categoryId: 'cat-sys-food',
        accountId: 'acc-sys-cash',
        date: '2026-12-25',
        note: 'Makan malam live sync',
        paymentMethod: 'cash',
      },
      laptopDb
    );
    expect(txRes.ok).toBe(true);
    if (!txRes.ok) return;

    laptop.ws.send(
      JSON.stringify({
        type: 'sync:delta',
        clientMsgId: 'msg-1',
        deviceId: 'laptop-1',
        sentAt: new Date().toISOString(),
        delta: {
          upserts: { transactions: [txRes.data] },
          deletes: {},
        },
      })
    );

    const ack = await laptop.waitFor((m) => m.type === 'sync:ack');
    expect(ack.type === 'sync:ack' && ack.seq).toBe(1);

    const broadcast = await phone.waitFor((m) => m.type === 'sync:delta_broadcast');
    if (broadcast.type === 'sync:delta_broadcast') {
      await applyRemoteDeltaToDb(broadcast.delta, phoneDb);
    }

    const phoneTx = await phoneDb.transactions.get(txRes.data.id);
    expect(phoneTx?.note).toBe('Makan malam live sync');
    expect(phoneTx?.amount).toBe(88_000);

    // Late-joining 3rd device catches up via sync:welcome snapshot
    const tablet = await connectClient('tablet-1');
    const tabletWelcome = await tablet.waitFor((m) => m.type === 'sync:welcome');
    expect(tabletWelcome.type).toBe('sync:welcome');
    if (tabletWelcome.type === 'sync:welcome' && tabletWelcome.snapshot) {
      await applyRemoteSnapshotToDb(tabletWelcome.snapshot, tabletWelcome.tombstones, tabletDb);
    }
    const tabletTx = await tabletDb.transactions.get(txRes.data.id);
    expect(tabletTx?.note).toBe('Makan malam live sync');

    laptop.ws.close();
    phone.ws.close();
    tablet.ws.close();
  });
});
