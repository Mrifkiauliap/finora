# ADR-001: Browser-Native E2E Encrypted WebRTC Live Sync (1-Click Host/Join)

- **Status:** Accepted (User Approved)
- **Date:** 2026-12-25
- **Supersedes:** Local CLI WebSocket Sync Server (`v1.6.0`)

## Context

Finora is a local-first personal finance PWA where all financial records live in `IndexedDB` (`FinoraDB`). Users want automatic real-time synchronization between their Laptop and Phone without manually exporting/importing backups or running a CLI server via terminal (`npm run sync-server`), which requires cloning the repository and running Node.js on a desktop.

Browsers cannot open raw TCP/WebSocket listening ports, so a true 1-click **Start / Stop** Live Sync experience on both mobile and desktop requires browser-native **WebRTC DataChannels**.

## Decision

Implement **Browser-Native Live Sync (Host & Join)** directly inside Finora (`/app/sync`):

1. **Zero Terminal, Works on Any Device (Phone, Tablet, Desktop):**
   - Any device can click **Jalankan Live Sync (Jadi Host)** to act as the session host inside the browser/PWA, displaying an 8-character readable Room Code (e.g. `K7M9-P4X2`) and a 1-scan QR code (`finora-room://K7M9-P4X2`).
   - Other devices click **Gabung ke Host**, scan the QR once (or enter the Room Code), and connect directly via WebRTC DataChannel.
   - Either side can click **Matikan Live Sync** at any time to terminate the session cleanly.

2. **Zero Cloud Storage & Double Encryption (DTLS + AES-256-GCM):**
   - **Data stays 100% local in IndexedDB.** No financial record is ever stored on any cloud server.
   - Public WebRTC signaling (`https://0.peerjs.com` / `wss://0.peerjs.com`) is used strictly during the initial peer-discovery handshake (approved by project owner as a narrow CSP exception in `src/middleware.ts`).
   - The Room Code is **never sent** to the signaling server. Instead:
     - `hostPeerId = "finora-v2-" + SHA256("finora-peer-id:" + roomCode).slice(0, 24)`
     - `e2eKey = AES-256-GCM(SHA256("finora-e2e-key:" + roomCode))`
   - Every WebRTC DataChannel frame (`sync:hello`, `sync:welcome`, `sync:delta`, `sync:snapshot`, `sync:peers`) is encrypted client-side with AES-256-GCM + random 96-bit IV on top of WebRTC's native DTLS transport.

3. **Real-Time Automatic Propagation & Offline Resilience:**
   - Dexie hooks (`creating`, `updating`, `deleting`) on all 10 financial tables enqueue changes into a local `localStorage` outbox and broadcast encrypted deltas automatically while connected.
   - Conflicts merge deterministically via Last-Write-Wins (`updatedAt`/`createdAt`) with tombstone propagation for deletes.
   - If a client temporarily sleeps, refreshes, or loses network, changes stay queued locally and auto-reconnect with exponential backoff flushes the outbox upon reconnection.

4. **Fallback Pure-Offline P2P Transfer Retained:**
   - The existing manual 2-way QR WebRTC backup transfer remains available in a secondary tab for completely offline/air-gapped LAN transfers.

## Consequences

- **Positive:** True 1-click Start/Stop Live Sync on both mobile and desktop PWAs; zero terminal/CLI friction; zero cloud database; end-to-end encrypted P2P delta sync.
- **Trade-off:** Initial peer discovery requires lightweight internet access to the PeerJS signaling server (narrowly allowlisted in CSP `connect-src`). If the host browser tab is completely closed, clients queue mutations locally and automatically reconnect once the host tab reopens with Live Sync enabled.
