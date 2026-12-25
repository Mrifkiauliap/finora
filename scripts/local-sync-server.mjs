#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomBytes } from 'node:crypto';
import {
  computeWebSocketAcceptKey,
  decodeWebSocketFrames,
  encodeCloseFrame,
  encodePongFrame,
  encodeTextFrame,
} from './lib/wsCodec.mjs';

const SYNCABLE_TABLES = [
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
];

function parseArgs(argv) {
  const args = {
    port: Number(process.env.PORT || process.env.FINORA_SYNC_PORT || 4567),
    host: process.env.HOST || '0.0.0.0',
    dataDir: process.env.FINORA_SYNC_DATA_DIR || path.join(process.cwd(), '.finora-sync-data'),
    token: process.env.FINORA_SYNC_TOKEN || '',
  };

  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--port' && argv[i + 1]) {
      args.port = Number(argv[++i]);
    } else if (a === '--host' && argv[i + 1]) {
      args.host = argv[++i];
    } else if (a === '--data-dir' && argv[i + 1]) {
      args.dataDir = path.resolve(argv[++i]);
    } else if (a === '--token' && argv[i + 1]) {
      args.token = argv[++i];
    }
  }
  return args;
}

function getLanIpv4Addresses() {
  const ifaces = os.networkInterfaces();
  const ips = [];
  for (const list of Object.values(ifaces)) {
    if (!list) continue;
    for (const addr of list) {
      if (addr.family === 'IPv4' && !addr.internal) {
        ips.push(addr.address);
      }
    }
  }
  return ips;
}

function getRecordTimestamp(rec) {
  if (!rec || typeof rec !== 'object') return '';
  return String(rec.updatedAt || rec.createdAt || '');
}

function createEmptyRoomState(token) {
  const snapshot = {};
  const tombstones = {};
  for (const t of SYNCABLE_TABLES) {
    snapshot[t] = {};
    tombstones[t] = {};
  }
  return {
    token,
    seq: 0,
    updatedAt: new Date().toISOString(),
    snapshot,
    tombstones,
  };
}

function loadOrCreateState(stateFile, explicitToken) {
  try {
    if (fs.existsSync(stateFile)) {
      const parsed = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      if (parsed && typeof parsed === 'object' && typeof parsed.token === 'string') {
        if (explicitToken) {
          parsed.token = explicitToken;
        }
        return parsed;
      }
    }
  } catch {
    // Fallback to fresh state if corrupted
  }
  const token = explicitToken || randomBytes(12).toString('hex');
  return createEmptyRoomState(token);
}

function serializeSnapshotForWire(state) {
  const out = {};
  const tombstonesOut = {};
  for (const t of SYNCABLE_TABLES) {
    const tableMap = state.snapshot[t] || {};
    const rows = Object.values(tableMap);
    if (rows.length > 0) {
      out[t] = rows;
    }
    const tombMap = state.tombstones[t] || {};
    const tombs = Object.entries(tombMap).map(([id, deletedAt]) => ({ id, deletedAt }));
    if (tombs.length > 0) {
      tombstonesOut[t] = tombs;
    }
  }
  return { snapshot: out, tombstones: tombstonesOut };
}

function applyDeltaToRoomState(state, delta, sentAt) {
  const nowIso = sentAt || new Date().toISOString();
  let changed = false;

  for (const table of SYNCABLE_TABLES) {
    const tableMap = state.snapshot[table] || (state.snapshot[table] = {});
    const tombMap = state.tombstones[table] || (state.tombstones[table] = {});

    const upserts = Array.isArray(delta?.upserts?.[table]) ? delta.upserts[table] : [];
    for (const rec of upserts) {
      if (!rec || typeof rec.id !== 'string') continue;
      const incomingTs = getRecordTimestamp(rec) || nowIso;
      const deletedAt = tombMap[rec.id];
      if (deletedAt && deletedAt > incomingTs) {
        continue;
      }
      const existing = tableMap[rec.id];
      if (!existing || getRecordTimestamp(existing) <= incomingTs) {
        tableMap[rec.id] = rec;
        delete tombMap[rec.id];
        changed = true;
      }
    }

    const deletes = Array.isArray(delta?.deletes?.[table]) ? delta.deletes[table] : [];
    for (const id of deletes) {
      if (typeof id !== 'string' || !id) continue;
      const existing = tableMap[id];
      if (!existing || getRecordTimestamp(existing) <= nowIso) {
        delete tableMap[id];
        tombMap[id] = nowIso;
        changed = true;
      }
    }
  }

  if (changed) {
    state.seq += 1;
    state.updatedAt = nowIso;
  }
  return changed;
}

function applySnapshotToRoomState(state, snapshot, sentAt) {
  const nowIso = sentAt || new Date().toISOString();
  for (const table of SYNCABLE_TABLES) {
    const tableMap = {};
    const rows = Array.isArray(snapshot?.[table]) ? snapshot[table] : [];
    for (const rec of rows) {
      if (rec && typeof rec.id === 'string') {
        tableMap[rec.id] = rec;
      }
    }
    state.snapshot[table] = tableMap;
    state.tombstones[table] = {};
  }
  state.seq += 1;
  state.updatedAt = nowIso;
}

export function startLocalSyncServer(options = {}) {
  const dataDir = options.dataDir || path.join(process.cwd(), '.finora-sync-data');
  const stateFile = path.join(dataDir, 'sync-state.json');
  fs.mkdirSync(dataDir, { recursive: true });

  const state = loadOrCreateState(stateFile, options.token || '');
  let persistTimer = null;

  const schedulePersist = () => {
    if (persistTimer) clearTimeout(persistTimer);
    persistTimer = setTimeout(() => {
      try {
        const tmpFile = `${stateFile}.tmp`;
        fs.writeFileSync(tmpFile, JSON.stringify(state), 'utf8');
        fs.renameSync(tmpFile, stateFile);
      } catch (err) {
        console.error('[finora-sync] Gagal menyimpan state lokal:', err);
      }
    }, 200);
  };

  // Persist initial token/state right away
  schedulePersist();

  /** @type {Set<{ socket: import('node:net').Socket, deviceId: string, deviceName: string }>} */
  const clients = new Set();

  const sendJson = (client, payload) => {
    if (client.socket.destroyed) return;
    try {
      client.socket.write(encodeTextFrame(JSON.stringify(payload)));
    } catch {
      // Ignore write error on closing socket
    }
  };

  const broadcast = (payload, exceptClient = null) => {
    const frame = encodeTextFrame(JSON.stringify(payload));
    for (const c of clients) {
      if (c === exceptClient || c.socket.destroyed) continue;
      try {
        c.socket.write(frame);
      } catch {
        // Ignore broken pipe
      }
    }
  };

  const broadcastPeerCount = () => {
    broadcast({ type: 'sync:peers', peerCount: clients.size });
  };

  const server = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          app: 'finora-local-sync',
          seq: state.seq,
          peers: clients.size,
          updatedAt: state.updatedAt,
        })
      );
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Finora Local WebSocket Sync Server aktif. Hubungkan melalui /app/sync di Finora.\n');
  });

  server.on('upgrade', (req, socket) => {
    try {
      const reqUrl = new URL(req.url || '/', 'http://localhost');
      const providedToken = reqUrl.searchParams.get('token') || '';
      if (providedToken !== state.token) {
        socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }

      const key = req.headers['sec-websocket-key'];
      if (!key) {
        socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }

      const acceptKey = computeWebSocketAcceptKey(key);
      socket.write(
        [
          'HTTP/1.1 101 Switching Protocols',
          'Upgrade: websocket',
          'Connection: Upgrade',
          `Sec-WebSocket-Accept: ${acceptKey}`,
          '\r\n',
        ].join('\r\n')
      );

      const client = {
        socket,
        deviceId: '',
        deviceName: 'Perangkat Finora',
      };
      clients.add(client);

      let rxBuffer = Buffer.alloc(0);
      let fragChunks = [];
      let fragOpcode = null;

      const handleMessage = (rawText) => {
        let msg;
        try {
          msg = JSON.parse(rawText);
        } catch {
          sendJson(client, { type: 'sync:error', message: 'Format JSON tidak valid.' });
          return;
        }

        if (!msg || typeof msg.type !== 'string') return;

        if (msg.type === 'sync:hello') {
          client.deviceId = String(msg.deviceId || '');
          client.deviceName = String(msg.deviceName || 'Perangkat Finora');
          const clientSeq = Number(msg.lastSeq || 0);

          const shouldSendSnapshot = state.seq > 0 && clientSeq < state.seq;
          const wireData = shouldSendSnapshot ? serializeSnapshotForWire(state) : {};

          sendJson(client, {
            type: 'sync:welcome',
            seq: state.seq,
            peerCount: clients.size,
            ...(shouldSendSnapshot
              ? {
                  snapshot: wireData.snapshot,
                  tombstones: wireData.tombstones,
                }
              : {}),
          });
          broadcastPeerCount();
          return;
        }

        if (msg.type === 'sync:delta') {
          const sentAt = typeof msg.sentAt === 'string' ? msg.sentAt : new Date().toISOString();
          const changed = applyDeltaToRoomState(state, msg.delta, sentAt);
          if (changed) {
            schedulePersist();
            broadcast(
              {
                type: 'sync:delta_broadcast',
                seq: state.seq,
                originDeviceId: String(msg.deviceId || client.deviceId || ''),
                sentAt,
                delta: msg.delta,
              },
              client
            );
          }
          if (msg.clientMsgId) {
            sendJson(client, {
              type: 'sync:ack',
              clientMsgId: String(msg.clientMsgId),
              seq: state.seq,
            });
          }
          return;
        }

        if (msg.type === 'sync:snapshot_push') {
          const sentAt = typeof msg.sentAt === 'string' ? msg.sentAt : new Date().toISOString();
          applySnapshotToRoomState(state, msg.snapshot, sentAt);
          schedulePersist();
          broadcast(
            {
              type: 'sync:snapshot_broadcast',
              seq: state.seq,
              originDeviceId: String(msg.deviceId || client.deviceId || ''),
              sentAt,
              snapshot: msg.snapshot,
            },
            client
          );
          if (msg.clientMsgId) {
            sendJson(client, {
              type: 'sync:ack',
              clientMsgId: String(msg.clientMsgId),
              seq: state.seq,
            });
          }
        }
      };

      socket.on('data', (chunk) => {
        try {
          rxBuffer = Buffer.concat([rxBuffer, chunk]);
          const { frames, remaining } = decodeWebSocketFrames(rxBuffer);
          rxBuffer = remaining;

          for (const frame of frames) {
            if (frame.opcode === 0x8) {
              // Close
              socket.write(encodeCloseFrame(1000, 'bye'));
              socket.end();
              return;
            }
            if (frame.opcode === 0x9) {
              // Ping -> Pong
              socket.write(encodePongFrame(frame.payload));
              continue;
            }
            if (frame.opcode === 0xA) {
              // Pong
              continue;
            }
            if (frame.opcode === 0x1 || frame.opcode === 0x2) {
              if (frame.fin) {
                handleMessage(frame.payload.toString('utf8'));
              } else {
                fragOpcode = frame.opcode;
                fragChunks = [frame.payload];
              }
            } else if (frame.opcode === 0x0 && fragOpcode !== null) {
              fragChunks.push(frame.payload);
              if (frame.fin) {
                const full = Buffer.concat(fragChunks);
                fragChunks = [];
                fragOpcode = null;
                handleMessage(full.toString('utf8'));
              }
            }
          }
        } catch (err) {
          sendJson(client, {
            type: 'sync:error',
            message: err instanceof Error ? err.message : 'Frame WebSocket tidak valid.',
          });
          socket.destroy();
        }
      });

      const cleanup = () => {
        if (clients.delete(client)) {
          broadcastPeerCount();
        }
      };

      socket.on('close', cleanup);
      socket.on('error', cleanup);
    } catch {
      socket.destroy();
    }
  });

  const port = Number(options.port ?? 4567);
  const host = options.host || '0.0.0.0';

  return new Promise((resolve) => {
    server.listen(port, host, () => {
      const address = server.address();
      const actualPort = typeof address === 'object' && address ? address.port : port;
      resolve({
        server,
        port: actualPort,
        token: state.token,
        dataDir,
        getState: () => state,
        close: () =>
          new Promise((resClose) => {
            if (persistTimer) clearTimeout(persistTimer);
            for (const c of clients) {
              try {
                c.socket.write(encodeCloseFrame(1001, 'Server shutting down'));
                c.socket.destroy();
              } catch {
                // ignore
              }
            }
            clients.clear();
            server.close(() => resClose());
          }),
      });
    });
  });
}

// Run as CLI if executed directly
const isDirectRun =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

if (isDirectRun) {
  const args = parseArgs(process.argv);
  const instance = await startLocalSyncServer(args);
  const lanIps = getLanIpv4Addresses();
  const primaryIp = lanIps[0] || '127.0.0.1';
  const wsUrl = `ws://${primaryIp}:${instance.port}`;
  const pairingUri = `finora-sync://${wsUrl}?token=${instance.token}`;

  console.log('\n==============================================================');
  console.log('  FINORA LOCAL WEBSOCKET SYNC SERVER (100% LAN / TANPA CLOUD)');
  console.log('==============================================================');
  console.log(`  Folder Data Lokal : ${instance.dataDir}`);
  console.log(`  Alamat Lokal      : ws://127.0.0.1:${instance.port}`);
  for (const ip of lanIps) {
    console.log(`  Alamat Wi-Fi/LAN  : ws://${ip}:${instance.port}`);
  }
  console.log(`  Pairing Token     : ${instance.token}`);
  console.log('--------------------------------------------------------------');
  console.log('  Tempel Pairing URI ini di Finora (/app/sync -> Live Sync):');
  console.log(`  ${pairingUri}`);
  console.log('==============================================================\n');
}
