# ADR-001: Browser-Native E2E Encrypted WSS Live Sync (1-Click Host/Join)

- **Status:** Accepted (User Approved)
- **Date:** 2026-12-25
- **Supersedes:** Local CLI WebSocket Sync Server (`v1.6.0`) and PeerJS WebRTC (`v1.6.1`)

## Context

Finora is a local-first personal finance PWA where all financial records live in `IndexedDB` (`FinoraDB`). In `v1.6.1`, public PeerJS (`0.peerjs.com`) dropped relayed WebRTC `OFFER` handshakes with WebSocket close code `1000`, and raw WebRTC without guaranteed TURN relays is fragile across Indonesian mobile 4G CGNAT and Wi-Fi networks.

## Decision

Implement **Browser-Native Live Sync (Host & Join)** over a zero-dependency **MQTT 3.1.1 over WSS** ephemeral relay (`wss://broker.hivemq.com:8884/mqtt` with automatic failover to `wss://broker.emqx.io:8084/mqtt`), strictly allowlisted in `src/middleware.ts` CSP `connect-src`:

1. **Zero Terminal, Works Across Mobile 4G & Desktop Wi-Fi:**
   - Any device can press **Jalankan Live Sync (Jadi Host)** to generate a 16-character unambiguous Room Code (`XXXX-XXXX-XXXX-XXXX`, 80 bits of entropy) and a 1-scan QR code (`finora-room://XXXX-XXXX-XXXX-XXXX`).
   - Any other device clicks **Gabung ke Host**, scans the QR once (or enters the Room Code), and maintains a single quiet persistent WSS connection with automatic failover and zero reconnect spam.

2. **Hardened End-to-End Encryption (PBKDF2 100k + AES-256-GCM) & Ephemeral Relay:**
   - **Data stays 100% local in IndexedDB.** MQTT publishes strictly with `QoS 0` and `retain = false`, so the relay never persists payloads.
   - Both the opaque topic (`finora/live/v3/<32-hex>`) and the 256-bit AES-GCM key are derived client-side via **PBKDF2-HMAC-SHA256 (100,000 iterations)** using distinct domain-separated salts.
   - Every message uses a fresh random 96-bit IV; payloads exceeding 24 KB are split into ordered chunks and reassembled prior to full authenticated AES-256-GCM verification.

3. **Real-Time Bidirectional Sync & Offline Outbox:**
   - Dexie hooks (`creating`, `updating`, `deleting`) across all 10 financial tables propagate encrypted deltas in real time, merge conflicts via Last-Write-Wins, and queue offline changes in `localStorage`.
   - Pure-offline 2-way QR WebRTC backup transfer remains available in the secondary tab of `/app/sync`.
