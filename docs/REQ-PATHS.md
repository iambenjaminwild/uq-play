# REQ-PATHS — controller ⇄ host request table (v1)

Phones on the hosted site can't reach the UQ server's HTTP API — everything
goes through the relay's `req`/`res` envelope pair. This document is the
**contract**: the controller (`apps/controller/src/lib/reqPaths.ts`) and the
UQ host adapter (`server/relay/relayRequests.ts` in
[iambenjaminwild/uq](https://github.com/iambenjaminwild/uq)) implement the
same table.

Rules:

- **Additive only.** New paths are appended; existing fields are never
  removed or re-typed. Bump the table version only for new *path* additions
  — the wire protocol stays v1.
- **Everything else is rejected.** The host returns
  `{ ok: false, error: 'unknown-path' }` for unlisted paths; the controller
  must hide features that have no path (never send and hope).
- **Small + safe.** Songs are field-whitelisted (no file paths, no lyrics,
  no internals). Covers are ~160 px WebP data URLs under ~40 KB.
- Requests time out on the client after ~8 s — treat timeouts as
  `{ ok: false }` and keep the UI responsive.

## Table (v1)

| Path | Request | Response | Notes |
|---|---|---|---|
| `songs/search` | `{ q: string, limit?: number, offset?: number }` | `{ ok, total, offset, songs: SongSummary[] }` | Tokenised match on title/artist/year/genre. `limit` ≤ 50, default 25. |
| `songs/browse` | `{ filters?: { filter?: 'duets', genre?: string, decade?: string }, limit?, offset? }` | same page shape | `decade` like `'1990'`/`'1990s'`. |
| `cover` | `{ songId: string, size?: number }` | `{ ok, dataUrl?: string \| null, error? }` | ~160 px WebP data URL < 40 KB, cached host-side. `ok:false` when the song has no cover. |
| `queue/list` | `{}` | `{ ok, queue: StageQueueEntry[] }` | Party queue; `queueId` equals the entry's `songId`. |
| `queue/add` | `{ songId: string, name?: string }` | `{ ok, error? }` | Adds the party-queue entry credited to `name` (defaults to a per-player guest name). |
| `queue/remove` | `{ queueId: string }` | `{ ok }` | `queueId` == `songId` for the party queue. |
| `profile/get` | `{}` | `{ ok, player: StageProfile \| null }` | The calling seat's stage profile. |
| `profile/update` | `{ avatar?: string, frame?: string }` | `{ ok, player?, error? }` | `avatar` ≤ 8 chars (emoji preset), `frame` ≤ 40 chars. |
| `stage:mic-sync` | `{ mode?, latencyMs? }` | `{ ok }` | Req-equivalent of the mic-sync socket event — forwarded into the stage handlers (fire-and-forget on the host). |
| `stage:test-mic` | `{...}` | `{ ok }` | Same passthrough for mic diagnostics. |

## Table (v2)

| Path | Request | Response | Notes |
|---|---|---|---|
| `stage/cmd` | `{ method: string, path: string, body?: unknown }` | `{ ok, status?, error?, body? }` | Whitelisted REST passthrough for the ported phone's `api.*` calls. The host maps `(method, path-prefix)` pairs onto its own express routes — `/api/stage/*` player routes, `/api/party`, `/api/queue*` — and returns the REST body verbatim in `body`. `/api/stage/join` is always forced to `bypassCode: true` + the seat's relay `playerId` (the relay room code IS the join auth; phones never learn the TV's LAN code). Admin/PIN/library/upload routes are never whitelisted. |

## Types

```ts
interface SongSummary {
  id: string; title: string; artist: string;
  year?: number; genre?: string; language?: string; edition?: string;
  duet?: boolean; duetSinger1?: string; duetSinger2?: string;
  difficulty?: string; bpm?: number; gap?: number;
  durationSec?: number; hasVideo?: boolean; hasCover?: boolean;
  videoSpec?: string;
}

interface StageQueueEntry { queueId: string; song: SongSummary; by: string }
interface StageProfile { name: string; avatar?: string; avatarFrame?: string; stats?: object }
```

## Changelog

- **v1** — initial table (uq v0.4.27 host adapter): songs/search,
  songs/browse, cover, queue/list, queue/add, queue/remove, profile/get,
  profile/update, stage:mic-sync, stage:test-mic.
- **v2** — `stage/cmd` generic REST passthrough for the ported controller
  (whitelisted /api/stage/* player routes + /api/party + /api/queue*).
