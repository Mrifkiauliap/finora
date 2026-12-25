import { createHash } from 'node:crypto';

const WS_MAGIC_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
export const MAX_WS_PAYLOAD_BYTES = 16 * 1024 * 1024; // 16 MB

export function computeWebSocketAcceptKey(secWebSocketKey) {
  return createHash('sha1')
    .update(String(secWebSocketKey).trim() + WS_MAGIC_GUID)
    .digest('base64');
}

export function encodeWebSocketFrame(opcode, payloadBuffer = Buffer.alloc(0)) {
  const payload = Buffer.isBuffer(payloadBuffer)
    ? payloadBuffer
    : Buffer.from(String(payloadBuffer), 'utf8');
  const len = payload.length;

  let header;
  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }

  return Buffer.concat([header, payload]);
}

export function encodeTextFrame(text) {
  return encodeWebSocketFrame(0x1, Buffer.from(text, 'utf8'));
}

export function encodePongFrame(payload = Buffer.alloc(0)) {
  return encodeWebSocketFrame(0xA, payload);
}

export function encodeCloseFrame(code = 1000, reason = '') {
  const reasonBuf = Buffer.from(reason, 'utf8');
  const buf = Buffer.allocUnsafe(2 + reasonBuf.length);
  buf.writeUInt16BE(code, 0);
  reasonBuf.copy(buf, 2);
  return encodeWebSocketFrame(0x8, buf);
}

/**
 * Decodes as many complete WebSocket frames as available from `buffer`.
 * Returns `{ frames, remaining }`.
 */
export function decodeWebSocketFrames(buffer) {
  const frames = [];
  let offset = 0;

  while (offset + 2 <= buffer.length) {
    const firstByte = buffer[offset];
    const secondByte = buffer[offset + 1];
    const fin = (firstByte & 0x80) !== 0;
    const opcode = firstByte & 0x0f;
    const masked = (secondByte & 0x80) !== 0;
    let payloadLen = secondByte & 0x7f;
    let cursor = offset + 2;

    if (payloadLen === 126) {
      if (cursor + 2 > buffer.length) break;
      payloadLen = buffer.readUInt16BE(cursor);
      cursor += 2;
    } else if (payloadLen === 127) {
      if (cursor + 8 > buffer.length) break;
      const bigLen = buffer.readBigUInt64BE(cursor);
      if (bigLen > BigInt(MAX_WS_PAYLOAD_BYTES)) {
        throw new Error('Payload WebSocket melebihi batas maksimum 16 MB.');
      }
      payloadLen = Number(bigLen);
      cursor += 8;
    }

    if (payloadLen > MAX_WS_PAYLOAD_BYTES) {
      throw new Error('Payload WebSocket melebihi batas maksimum 16 MB.');
    }

    let maskKey = null;
    if (masked) {
      if (cursor + 4 > buffer.length) break;
      maskKey = buffer.subarray(cursor, cursor + 4);
      cursor += 4;
    }

    if (cursor + payloadLen > buffer.length) break;

    const rawPayload = buffer.subarray(cursor, cursor + payloadLen);
    let payload;
    if (masked && maskKey) {
      payload = Buffer.allocUnsafe(payloadLen);
      for (let i = 0; i < payloadLen; i++) {
        payload[i] = rawPayload[i] ^ maskKey[i & 3];
      }
    } else {
      payload = Buffer.from(rawPayload);
    }

    frames.push({ fin, opcode, payload });
    offset = cursor + payloadLen;
  }

  return {
    frames,
    remaining: offset === 0 ? buffer : buffer.subarray(offset),
  };
}
