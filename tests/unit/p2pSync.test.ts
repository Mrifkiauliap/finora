import { describe, expect, it } from 'vitest';
import {
  decodeSignalPayload,
  encodeSignalPayload,
  splitTextIntoChunks,
} from '@/domain/p2pCodec';
import { generateQrMatrix } from '@/lib/qrSvg';

describe('P2P WebRTC Sync Codec & QR SVG Generator', () => {
  it('encodes and decodes Offer/Answer SDP payloads accurately and rejects invalid codes', async () => {
    const sampleSdp = [
      'v=0',
      'o=- 123456789 2 IN IP4 127.0.0.1',
      's=-',
      't=0 0',
      'a=group:BUNDLE 0',
      'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
      'c=IN IP4 0.0.0.0',
      'a=ice-ufrag:abcd',
      'a=ice-pwd:abcdefghijklmnopqrstuvwx',
      'a=fingerprint:sha-256 00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF',
      'a=setup:actpass',
      'a=mid:0',
      'a=sctp-port:5000',
    ].join('\r\n');

    const encodedOffer = await encodeSignalPayload({ type: 'offer', sdp: sampleSdp });
    expect(encodedOffer.startsWith('FNR1:') || encodedOffer.startsWith('FNR0:')).toBe(
      true
    );

    const decodedOffer = await decodeSignalPayload(encodedOffer);
    expect(decodedOffer).toEqual({
      ok: true,
      data: { type: 'offer', sdp: sampleSdp },
    });

    const encodedAnswer = await encodeSignalPayload({ type: 'answer', sdp: sampleSdp });
    const decodedAnswer = await decodeSignalPayload(encodedAnswer);
    expect(decodedAnswer).toEqual({
      ok: true,
      data: { type: 'answer', sdp: sampleSdp },
    });

    expect((await decodeSignalPayload('')).ok).toBe(false);
    expect((await decodeSignalPayload('INVALID:1234')).ok).toBe(false);
    expect((await decodeSignalPayload('FNR0:not-valid-json')).ok).toBe(false);
  });

  it('splits large JSON strings into ordered chunks and reassembles identically', () => {
    const sample = 'A'.repeat(40_005);
    const chunks = splitTextIntoChunks(sample, 16_000);
    expect(chunks).toHaveLength(3);
    expect(chunks[0]?.length).toBe(16_000);
    expect(chunks[1]?.length).toBe(16_000);
    expect(chunks[2]?.length).toBe(8_005);
    expect(chunks.join('')).toBe(sample);
  });

  it('generates valid QR matrices for short strings and compressed WebRTC codes', async () => {
    const shortQr = generateQrMatrix('FINORA-TEST');
    expect(shortQr.size).toBe(shortQr.version * 4 + 17);
    // Top-left finder pattern outer corner & center must be dark
    expect(shortQr.modules[0]?.[0]).toBe(true);
    expect(shortQr.modules[3]?.[3]).toBe(true);
    // Top-right finder pattern
    expect(shortQr.modules[0]?.[shortQr.size - 1]).toBe(true);
    // Bottom-left finder pattern
    expect(shortQr.modules[shortQr.size - 1]?.[0]).toBe(true);

    const longPayload = `FNR1:${'AbCdEf0123456789-_'.repeat(22)}`; // ~401 chars
    const longQr = generateQrMatrix(longPayload);
    expect(longQr.version).toBeGreaterThanOrEqual(7);
    expect(longQr.size).toBe(longQr.version * 4 + 17);
  });
});
