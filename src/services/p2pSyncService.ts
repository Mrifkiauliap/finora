import {
  decodeSignalPayload,
  encodeSignalPayload,
  splitTextIntoChunks,
  type P2PWireMessage,
} from '@/domain/p2pCodec';

export type P2PConnectionState =
  | 'waiting_peer'
  | 'connecting'
  | 'connected'
  | 'transferring'
  | 'completed'
  | 'failed'
  | 'closed';

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

function waitForIceGatheringComplete(
  pc: RTCPeerConnection,
  timeoutMs: number = 2500
): Promise<void> {
  if (pc.iceGatheringState === 'complete') {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      pc.removeEventListener('icegatheringstatechange', handleStateChange);
      window.clearTimeout(timer);
      resolve();
    };

    const handleStateChange = () => {
      if (pc.iceGatheringState === 'complete') {
        finish();
      }
    };

    const timer = window.setTimeout(finish, timeoutMs);
    pc.addEventListener('icegatheringstatechange', handleStateChange);
  });
}

function waitForChannelDrain(dc: RTCDataChannel): Promise<void> {
  const highWaterMark = 64 * 1024;
  if (dc.bufferedAmount <= highWaterMark) {
    return Promise.resolve();
  }
  dc.bufferedAmountLowThreshold = 32 * 1024;
  return new Promise((resolve) => {
    const onLow = () => {
      dc.removeEventListener('bufferedamountlow', onLow);
      resolve();
    };
    dc.addEventListener('bufferedamountlow', onLow);
  });
}

export interface P2PSenderSession {
  offerCode: string;
  acceptAnswerAndWaitOpen: (
    answerCode: string,
    timeoutMs?: number
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  sendJsonText: (
    jsonText: string,
    filename: string,
    onProgress?: (sentBytes: number, totalBytes: number) => void
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  close: () => void;
}

export async function createP2PSenderSession(options?: {
  onStateChange?: (state: P2PConnectionState) => void;
}): Promise<{ ok: true; session: P2PSenderSession } | { ok: false; error: string }> {
  if (typeof RTCPeerConnection === 'undefined') {
    return {
      ok: false,
      error: 'Browser ini tidak mendukung WebRTC untuk sinkronisasi langsung.',
    };
  }

  let closed = false;
  const pc = new RTCPeerConnection({ iceServers: DEFAULT_ICE_SERVERS });
  const dc = pc.createDataChannel('finora-sync', { ordered: true });
  const emitState = (state: P2PConnectionState) => {
    if (!closed) options?.onStateChange?.(state);
  };

  pc.addEventListener('connectionstatechange', () => {
    if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
      emitState('failed');
    }
  });

  dc.addEventListener('open', () => emitState('connected'));
  dc.addEventListener('error', () => emitState('failed'));

  try {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitForIceGatheringComplete(pc, 2500);

    const sdp = pc.localDescription?.sdp;
    if (!sdp) {
      pc.close();
      return { ok: false, error: 'Gagal membuat SDP Offer WebRTC.' };
    }

    const offerCode = await encodeSignalPayload({ type: 'offer', sdp });
    emitState('waiting_peer');

    const close = () => {
      if (closed) return;
      closed = true;
      try {
        dc.close();
      } catch {
        // ignore
      }
      try {
        pc.close();
      } catch {
        // ignore
      }
      options?.onStateChange?.('closed');
    };

    const acceptAnswerAndWaitOpen = async (
      answerCode: string,
      timeoutMs: number = 25_000
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      if (closed) {
        return { ok: false, error: 'Sesi sinkronisasi sudah ditutup.' };
      }

      const decoded = await decodeSignalPayload(answerCode);
      if (!decoded.ok) {
        return decoded;
      }
      if (decoded.data.type !== 'answer') {
        return {
          ok: false,
          error: 'Kode yang dimasukkan bukan Kode Balasan (Answer) dari perangkat penerima.',
        };
      }

      try {
        emitState('connecting');
        await pc.setRemoteDescription({
          type: 'answer',
          sdp: decoded.data.sdp,
        });
      } catch {
        emitState('failed');
        return {
          ok: false,
          error: 'Gagal memasangkan Kode Balasan (Answer). Pastikan sesi penerima masih aktif.',
        };
      }

      if (dc.readyState === 'open') {
        emitState('connected');
        return { ok: true };
      }

      return new Promise((resolve) => {
        let settled = false;
        const finish = (res: { ok: true } | { ok: false; error: string }) => {
          if (settled) return;
          settled = true;
          dc.removeEventListener('open', onOpen);
          dc.removeEventListener('error', onErr);
          pc.removeEventListener('connectionstatechange', onConnChange);
          window.clearTimeout(timer);
          resolve(res);
        };

        const onOpen = () => {
          emitState('connected');
          finish({ ok: true });
        };
        const onErr = () => {
          emitState('failed');
          finish({
            ok: false,
            error: 'Koneksi P2P gagal terbuka. Pastikan kedua perangkat tersambung jaringan.',
          });
        };
        const onConnChange = () => {
          if (pc.connectionState === 'failed') {
            onErr();
          }
        };
        const timer = window.setTimeout(() => {
          emitState('failed');
          finish({
            ok: false,
            error:
              'Waktu tunggu koneksi P2P habis. Coba ulangi sesi atau gunakan jaringan Wi-Fi yang sama.',
          });
        }, timeoutMs);

        dc.addEventListener('open', onOpen);
        dc.addEventListener('error', onErr);
        pc.addEventListener('connectionstatechange', onConnChange);
      });
    };

    const sendJsonText = async (
      jsonText: string,
      filename: string,
      onProgress?: (sentBytes: number, totalBytes: number) => void
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      if (closed || dc.readyState !== 'open') {
        return { ok: false, error: 'Saluran koneksi P2P belum terbuka.' };
      }

      try {
        emitState('transferring');
        const chunks = splitTextIntoChunks(jsonText);
        const totalBytes = jsonText.length;

        const metaMsg: P2PWireMessage = {
          kind: 'META',
          totalChunks: chunks.length,
          totalBytes,
          filename,
        };
        dc.send(JSON.stringify(metaMsg));

        let sentBytes = 0;
        for (let i = 0; i < chunks.length; i++) {
          if (closed || dc.readyState !== 'open') {
            return { ok: false, error: 'Koneksi terputus di tengah pengiriman.' };
          }
          await waitForChannelDrain(dc);
          const chunk = chunks[i]!;
          const chunkMsg: P2PWireMessage = {
            kind: 'CHUNK',
            index: i,
            data: chunk,
          };
          dc.send(JSON.stringify(chunkMsg));
          sentBytes += chunk.length;
          onProgress?.(sentBytes, totalBytes);
        }

        const endMsg: P2PWireMessage = {
          kind: 'END',
          totalChunks: chunks.length,
        };
        dc.send(JSON.stringify(endMsg));
        emitState('completed');
        return { ok: true };
      } catch {
        emitState('failed');
        return { ok: false, error: 'Gagal mengirim data melalui WebRTC.' };
      }
    };

    return {
      ok: true,
      session: {
        offerCode,
        acceptAnswerAndWaitOpen,
        sendJsonText,
        close,
      },
    };
  } catch {
    pc.close();
    return { ok: false, error: 'Gagal menginisialisasi koneksi WebRTC.' };
  }
}

export interface P2PReceiverSession {
  answerCode: string;
  close: () => void;
}

export async function createP2PReceiverSession(
  offerCode: string,
  callbacks: {
    onStateChange?: (state: P2PConnectionState) => void;
    onProgress?: (receivedBytes: number, totalBytes: number) => void;
    onComplete: (payload: { jsonText: string; filename: string }) => void;
    onError: (message: string) => void;
  }
): Promise<{ ok: true; session: P2PReceiverSession } | { ok: false; error: string }> {
  if (typeof RTCPeerConnection === 'undefined') {
    return {
      ok: false,
      error: 'Browser ini tidak mendukung WebRTC untuk sinkronisasi langsung.',
    };
  }

  const decoded = await decodeSignalPayload(offerCode);
  if (!decoded.ok) {
    return decoded;
  }
  if (decoded.data.type !== 'offer') {
    return {
      ok: false,
      error: 'Kode yang dimasukkan bukan Kode Offer dari perangkat pengirim.',
    };
  }

  let closed = false;
  const pc = new RTCPeerConnection({ iceServers: DEFAULT_ICE_SERVERS });
  const emitState = (state: P2PConnectionState) => {
    if (!closed) callbacks.onStateChange?.(state);
  };

  let expectedChunks = 0;
  let totalBytes = 0;
  let filename = 'finora-sync.json';
  let receivedChunks: string[] = [];
  let receivedBytes = 0;

  pc.addEventListener('connectionstatechange', () => {
    if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
      emitState('failed');
      callbacks.onError('Koneksi WebRTC terputus sebelum transfer selesai.');
    }
  });

  pc.ondatachannel = (event) => {
    const channel = event.channel;
    emitState('connected');

    channel.onmessage = (msgEvent) => {
      if (closed || typeof msgEvent.data !== 'string') return;
      try {
        const msg = JSON.parse(msgEvent.data) as P2PWireMessage;
        if (msg.kind === 'META') {
          expectedChunks = msg.totalChunks;
          totalBytes = msg.totalBytes;
          filename = msg.filename || 'finora-sync.json';
          receivedChunks = new Array<string>(expectedChunks);
          receivedBytes = 0;
          emitState('transferring');
          callbacks.onProgress?.(0, totalBytes);
        } else if (msg.kind === 'CHUNK') {
          if (msg.index >= 0 && msg.index < expectedChunks) {
            receivedChunks[msg.index] = msg.data;
            receivedBytes += msg.data.length;
            callbacks.onProgress?.(receivedBytes, totalBytes);
          }
        } else if (msg.kind === 'END') {
          if (msg.totalChunks !== expectedChunks) {
            emitState('failed');
            callbacks.onError('Jumlah potongan data tidak cocok.');
            return;
          }
          for (let i = 0; i < expectedChunks; i++) {
            if (typeof receivedChunks[i] !== 'string') {
              emitState('failed');
              callbacks.onError('Data yang diterima tidak lengkap.');
              return;
            }
          }
          const jsonText = receivedChunks.join('');
          emitState('completed');
          callbacks.onComplete({ jsonText, filename });
        }
      } catch {
        emitState('failed');
        callbacks.onError('Format pesan transfer P2P tidak valid.');
      }
    };

    channel.onerror = () => {
      emitState('failed');
      callbacks.onError('Terjadi kendala pada saluran data WebRTC.');
    };
  };

  try {
    await pc.setRemoteDescription({
      type: 'offer',
      sdp: decoded.data.sdp,
    });
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await waitForIceGatheringComplete(pc, 2500);

    const sdp = pc.localDescription?.sdp;
    if (!sdp) {
      pc.close();
      return { ok: false, error: 'Gagal membuat SDP Answer WebRTC.' };
    }

    const answerCode = await encodeSignalPayload({ type: 'answer', sdp });
    emitState('waiting_peer');

    return {
      ok: true,
      session: {
        answerCode,
        close: () => {
          if (closed) return;
          closed = true;
          try {
            pc.close();
          } catch {
            // ignore
          }
          callbacks.onStateChange?.('closed');
        },
      },
    };
  } catch {
    pc.close();
    return {
      ok: false,
      error: 'Gagal memproses Kode Offer dari perangkat pengirim.',
    };
  }
}
