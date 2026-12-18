# UQ STAGE

Hosted join page + WebSocket relay for **UQ STAGE**, the self-hosted karaoke
game at [iambenjaminwild/uq](https://github.com/iambenjaminwild/uq).
(repo/package: `uq-play`; product: **UQ STAGE**)

Guests open an HTTPS page, punch in a 4-letter room code (or scan a QR that
links to `/<CODE>`), and control the Stage from their phones — **no app, no
Tailscale, no inbound connections to the host**. The host's UQ server dials
*out* to the relay over WSS; phones get a secure context so `getUserMedia`
mic access works. Song files never leave the host.

## Architecture

```
        ┌──────────────────────────────┐
        │   Cloudflare Worker          │
        │  ┌────────────┐   ┌────────┐ │
        │  │ Static     │   │ Room   │ │  one DO per room code
        │  │ controller │   │ DO     │ │  · ws hibernation
        │  │ (join page)│   │(SQLite)│ │  · heartbeat expiry
        │  └────────────┘   └───┬────┘ │  · rate/size caps
        │       /api /ws  ──────┘      │
        └──────┬───────────────┬───────┘
               │ outbound WSS  │ outbound WSS
               │ (host auths   │ (phones join
               │  w/ HMAC)     │  anonymously)
        ┌──────┴──────┐  ┌─────┴──────┐
        │  UQ server  │  │  phones    │
        │  (self-     │  │  (browser, │
        │   hosted)   │  │   pitch    │
        │             │  │   only)    │
        └─────────────┘  └────────────┘
```

## Quick start

```bash
npm install
npm run dev                 # wrangler dev → http://localhost:8787
npm run fake-host           # second terminal: registers a room
# open http://localhost:8787/<CODE> — join from the page
npm run dev:controller      # or vite hot-reload on :5173 for UI work
```

## Commands

| script | does |
|--------|------|
| `npm run dev` | wrangler dev (worker + assets + local DO) |
| `npm run dev:controller` | vite dev server, proxies to :8787 |
| `npm run build` | build controller bundle |
| `npm run deploy` | build + `wrangler deploy` |
| `npm test` | protocol + auth unit tests |
| `cd worker && npx vitest run` | DO integration tests |
| `npm run fake-host` | pretend host for e2e testing |
| `npm run test:e2e` | Playwright smoke (join → lobby → sing) |
| `npm run typecheck` | tsc across workspaces |

### End-to-end smoke test

```bash
npx playwright install chromium   # once
npm run build                     # e2e serves the built bundle via wrangler
npm run test:e2e
```

The spec (`e2e/smoke.spec.ts`) spawns `scripts/fake-host.ts` against a local
`wrangler dev`, joins a phone over the real relay, walks the wizard + lobby,
queues a song and sings it — asserting pitch frames reach the host emulator.
Chrome runs with a fake microphone (`--use-fake-device-for-media-stream`).

## Protocol (tl;dr)

Versioned JSON envelope `{v, type, id, ts, playerId?, payload}` —
`hello`/`join`/`joined`/`state`/`action`/`send`/`req`/`res`/`pitch`/`ping`/
`pong`/`host-status`/`kick`/`error`. Full spec: [docs/PROTOCOL.md](docs/PROTOCOL.md).

## Screenshots (390px, light theme)

| Join | Lobby | Modes | Select | Singing |
|------|-------|-------|--------|---------|
| ![join](docs/screenshots/stage-join.png) | ![lobby](docs/screenshots/stage-lobby.png) | ![modes](docs/screenshots/stage-modes.png) | ![select](docs/screenshots/stage-select.png) | ![singing](docs/screenshots/stage-singing.png) |

## Docs

- [PROTOCOL](docs/PROTOCOL.md) — wire format, limits, close codes
- [DEPLOY](docs/DEPLOY.md) — secrets, custom domains, CI, free-plan notes
- [SECURITY](docs/SECURITY.md) — threat model, what the relay can see
- [HOST-ADAPTER](docs/HOST-ADAPTER.md) — what the `uq` server must implement
- [REQ-PATHS](docs/REQ-PATHS.md) — the typed `req`/`stage/cmd` request surface
- [SYNC](docs/SYNC.md) — keeping `src/stage/` in step with the uq repo
- [DECISIONS](docs/DECISIONS.md) — why it is the way it is

## License

MIT — see [LICENSE](LICENSE).
