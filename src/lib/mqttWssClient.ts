/**
 * Lightweight, zero-dependency MQTT 3.1.1 over WebSocket (WSS) client.
 * Uses QoS 0 and retain=false strictly as an ephemeral relay for E2E-encrypted frames.
 */

export const LIVE_SYNC_RELAYS = [
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://broker.emqx.io:8084/mqtt',
] as const;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function encodeRemainingLength(length: number): number[] {
  const bytes: number[] = [];
  let remaining = length;
  do {
    let encodedByte = remaining % 128;
    remaining = Math.floor(remaining / 128);
    if (remaining > 0) {
      encodedByte |= 128;
    }
    bytes.push(encodedByte);
  } while (remaining > 0);
  return bytes;
}

function encodeUtf8String(value: string): Uint8Array {
  const strBytes = textEncoder.encode(value);
  const out = new Uint8Array(2 + strBytes.length);
  out[0] = (strBytes.length >> 8) & 0xff;
  out[1] = strBytes.length & 0xff;
  out.set(strBytes, 2);
  return out;
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function buildPacket(headerByte: number, body: Uint8Array): Uint8Array {
  const remLen = encodeRemainingLength(body.length);
  const out = new Uint8Array(1 + remLen.length + body.length);
  out[0] = headerByte;
  for (let i = 0; i < remLen.length; i++) {
    out[1 + i] = remLen[i] ?? 0;
  }
  out.set(body, 1 + remLen.length);
  return out;
}

export function buildMqttConnectPacket(clientId: string, keepAliveSec = 30): Uint8Array {
  const protocolName = encodeUtf8String('MQTT');
  const flags = new Uint8Array([
    0x04, // Protocol Level 4 (MQTT 3.1.1)
    0x02, // Clean Session = 1
    (keepAliveSec >> 8) & 0xff,
    keepAliveSec & 0xff,
  ]);
  const payload = encodeUtf8String(clientId);
  return buildPacket(0x10, concatBytes(protocolName, flags, payload));
}

export function buildMqttSubscribePacket(packetId: number, topic: string): Uint8Array {
  const idBytes = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]);
  const topicBytes = encodeUtf8String(topic);
  const qos = new Uint8Array([0x00]); // QoS 0
  return buildPacket(0x82, concatBytes(idBytes, topicBytes, qos));
}

export function buildMqttPublishPacket(topic: string, payloadUtf8: string): Uint8Array {
  const topicBytes = encodeUtf8String(topic);
  const payloadBytes = textEncoder.encode(payloadUtf8);
  // Header 0x30 = PUBLISH, DUP=0, QoS=0, RETAIN=0 (never stored on broker)
  return buildPacket(0x30, concatBytes(topicBytes, payloadBytes));
}

export function buildMqttPingReqPacket(): Uint8Array {
  return new Uint8Array([0xc0, 0x00]);
}

export function buildMqttDisconnectPacket(): Uint8Array {
  return new Uint8Array([0xe0, 0x00]);
}

export interface DecodedMqttPacket {
  type: number;
  flags: number;
  payload: Uint8Array;
  bytesConsumed: number;
}

export function tryDecodeMqttPacket(buffer: Uint8Array): DecodedMqttPacket | null {
  if (buffer.length < 2) return null;

  let multiplier = 1;
  let remainingLength = 0;
  let index = 1;
  let encodedByte = 0;

  do {
    if (index >= buffer.length) return null;
    encodedByte = buffer[index] ?? 0;
    remainingLength += (encodedByte & 127) * multiplier;
    multiplier *= 128;
    index += 1;
    if (multiplier > 128 * 128 * 128 * 128) {
      throw new Error('Malformed MQTT remaining length');
    }
  } while ((encodedByte & 128) !== 0);

  const totalLength = index + remainingLength;
  if (buffer.length < totalLength) return null;

  const firstByte = buffer[0] ?? 0;
  return {
    type: firstByte >> 4,
    flags: firstByte & 0x0f,
    payload: buffer.subarray(index, totalLength),
    bytesConsumed: totalLength,
  };
}

export function parseMqttPublishPayload(
  packet: DecodedMqttPacket
): { topic: string; message: string } | null {
  if (packet.type !== 3 || packet.payload.length < 2) return null;
  const topicLen = ((packet.payload[0] ?? 0) << 8) | (packet.payload[1] ?? 0);
  if (packet.payload.length < 2 + topicLen) return null;

  const topic = textDecoder.decode(packet.payload.subarray(2, 2 + topicLen));
  const qos = (packet.flags >> 1) & 0x03;
  const payloadOffset = 2 + topicLen + (qos > 0 ? 2 : 0);
  if (payloadOffset > packet.payload.length) return null;

  const message = textDecoder.decode(packet.payload.subarray(payloadOffset));
  return { topic, message };
}

export interface MqttRoomClientCallbacks {
  onReady: (relayIndex: number) => void;
  onMessage: (payload: string) => void;
  onClose: (reason?: string) => void;
  onError: (message: string) => void;
}

export interface LiveSyncRoomConnection {
  readonly isOpen: boolean;
  readonly relayIndex: number;
  publish(payload: string): boolean;
  close(): void;
}

export function connectMqttWssRoom(
  topic: string,
  callbacks: MqttRoomClientCallbacks,
  preferredRelayIndex = 0
): LiveSyncRoomConnection {
  let ws: WebSocket | null = null;
  let closedByUser = false;
  let ready = false;
  let currentRelayIdx = preferredRelayIndex % LIVE_SYNC_RELAYS.length;
  let attemptedFallback = false;
  let recvBuffer: Uint8Array = new Uint8Array(0);
  let pingTimer: ReturnType<typeof setInterval> | null = null;
  let connectTimeout: ReturnType<typeof setTimeout> | null = null;

  const clearInternalTimers = () => {
    if (pingTimer !== null) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
    if (connectTimeout !== null) {
      clearTimeout(connectTimeout);
      connectTimeout = null;
    }
  };

  const cleanupSocket = () => {
    clearInternalTimers();
    if (ws) {
      const sock = ws;
      ws = null;
      sock.onopen = null;
      sock.onmessage = null;
      sock.onerror = null;
      sock.onclose = null;
      try {
        if (sock.readyState === WebSocket.OPEN) {
          sock.send(buildMqttDisconnectPacket());
        }
        sock.close(1000, 'finora disconnect');
      } catch {
        // ignore close errors
      }
    }
  };

  const openRelay = (relayIdx: number) => {
    if (closedByUser) return;
    currentRelayIdx = relayIdx % LIVE_SYNC_RELAYS.length;
    ready = false;
    recvBuffer = new Uint8Array(0);

    const url = LIVE_SYNC_RELAYS[currentRelayIdx] ?? LIVE_SYNC_RELAYS[0];
    const clientId = `fnr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

    let socket: WebSocket;
    try {
      socket = new WebSocket(url, 'mqtt');
      socket.binaryType = 'arraybuffer';
    } catch {
      tryFallbackOrFail('Gagal membuka WebSocket relay.');
      return;
    }
    ws = socket;

    connectTimeout = setTimeout(() => {
      if (ws === socket && !ready && !closedByUser) {
        cleanupSocket();
        tryFallbackOrFail('Koneksi ke server relay habis waktu.');
      }
    }, 6000);

    socket.onopen = () => {
      if (ws !== socket || closedByUser) return;
      try {
        socket.send(buildMqttConnectPacket(clientId, 30));
      } catch {
        cleanupSocket();
        tryFallbackOrFail('Gagal mengirim handshake MQTT.');
      }
    };

    socket.onmessage = (event) => {
      if (ws !== socket || closedByUser) return;
      if (!(event.data instanceof ArrayBuffer)) return;

      const incoming = new Uint8Array(event.data);
      recvBuffer = concatBytes(recvBuffer, incoming);

      while (recvBuffer.length > 0) {
        let packet: DecodedMqttPacket | null;
        try {
          packet = tryDecodeMqttPacket(recvBuffer);
        } catch {
          cleanupSocket();
          callbacks.onError('Paket relay tidak valid.');
          callbacks.onClose('malformed');
          return;
        }
        if (!packet) break;
        recvBuffer = recvBuffer.subarray(packet.bytesConsumed);

        // CONNACK (type 2)
        if (packet.type === 2) {
          const returnCode = packet.payload[1] ?? 1;
          if (returnCode !== 0) {
            cleanupSocket();
            tryFallbackOrFail(`Relay menolak koneksi (kode ${returnCode}).`);
            return;
          }
          socket.send(buildMqttSubscribePacket(1, topic));
        }
        // SUBACK (type 9)
        else if (packet.type === 9) {
          if (!ready) {
            ready = true;
            if (connectTimeout !== null) {
              clearTimeout(connectTimeout);
              connectTimeout = null;
            }
            pingTimer = setInterval(() => {
              if (ws === socket && socket.readyState === WebSocket.OPEN) {
                try {
                  socket.send(buildMqttPingReqPacket());
                } catch {
                  // ignore; onclose will handle recovery
                }
              }
            }, 22_000);
            callbacks.onReady(currentRelayIdx);
          }
        }
        // PUBLISH (type 3)
        else if (packet.type === 3) {
          const parsed = parseMqttPublishPayload(packet);
          if (parsed && parsed.topic === topic) {
            callbacks.onMessage(parsed.message);
          }
        }
      }
    };

    socket.onerror = () => {
      if (ws !== socket || closedByUser) return;
      // onclose immediately follows onerror; handle fallback cleanly there
    };

    socket.onclose = () => {
      if (ws !== socket) return;
      clearInternalTimers();
      ws = null;
      const wasReady = ready;
      ready = false;

      if (closedByUser) return;

      if (!wasReady) {
        tryFallbackOrFail('Tidak dapat terhubung ke server relay.');
        return;
      }

      callbacks.onClose('disconnected');
    };
  };

  const tryFallbackOrFail = (reason: string) => {
    if (closedByUser) return;
    if (!attemptedFallback && LIVE_SYNC_RELAYS.length > 1) {
      attemptedFallback = true;
      openRelay((currentRelayIdx + 1) % LIVE_SYNC_RELAYS.length);
      return;
    }
    callbacks.onError(reason);
    callbacks.onClose('failed');
  };

  openRelay(currentRelayIdx);

  return {
    get isOpen() {
      return ready && ws !== null && ws.readyState === WebSocket.OPEN;
    },
    get relayIndex() {
      return currentRelayIdx;
    },
    publish(payload: string): boolean {
      if (!ready || !ws || ws.readyState !== WebSocket.OPEN) return false;
      try {
        ws.send(buildMqttPublishPacket(topic, payload));
        return true;
      } catch {
        return false;
      }
    },
    close() {
      closedByUser = true;
      ready = false;
      cleanupSocket();
    },
  };
}
