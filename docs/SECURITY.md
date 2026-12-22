# Security model

## What the relay can see (and what it can't)

The relay is a **dumb forwarder**. It sees:

- room metadata: code, host name, seat count, IPs (via `cf-connecting-ip`)
- envelope-level fields: message type, id, ts, playerId, size, rate
- payload bytes it validates against fixed schemas (join name/avatar, send/kick
  targets, ping/pong)

It **never** sees: song files, audio, the host's game database. It *does* see
`action`/`req`/`res`/`state` payload contents (they pass through) — so the host
adapter should keep them non-sensitive (no auth cookies, no internal paths).
We never log message payloads; `wrangler tail` / observability show
request-level metadata only.

## Trust boundaries

| thing | trust |
|-------|-------|
| `hostToken` (HMAC-SHA256) | proves "I registered this room" — scoped to one code, 12h TTL, signed with `HOST_TOKEN_SECRET` (a Wrangler secret, never in the repo) |
| `playerToken` (HMAC-SHA256) | proves "I own this seat" — lets a phone reclaim its playerId after reconnect; scoped to room + playerId |
| room code | **not a secret** — 4 chars ≈ 19 bits, brute-forceable; it only grants "sit at the stage", every seat still requires host cooperation, and bad-code probing is rate-limited + IP-banned |
| host→phones `state`/`send` | trusted by phones (it came from the authed host) |
| phone→host `action`/`pitch` | untrusted input — the host adapter MUST validate before acting |

## What we enforce

- **Host auth**: first WS message must be `hello {token}` verified against
  `HOST_TOKEN_SECRET`; 10s deadline; kick previous host socket on new auth.
- **Room creation**: 10 rooms/hour/IP (in-isolate bucket).
- **Room info reads**: 60 req/min/IP on `/api/rooms/:code`.
- **WS upgrades**: separate per-IP buckets — 30/min on `/ws/host`, 120/min on
  `/ws/phone` (a phone roster churns far more than one host socket).
- **Bad-code probing**: repeated 404/400 on `/ws/*` and `/api/rooms/:code`
  → 10-minute IP ban (in-isolate bucket — see *Known limitations*). The ban
  **never applies to `/ws/host`** — the host authenticates with a signed token
  and must not be locked out of its own party by someone probing from the
  same network.
- **Secret fail-closed**: outside `ENVIRONMENT=dev`, a missing
  `HOST_TOKEN_SECRET` makes `POST /api/rooms` + `/ws/host` return 503 and all
  token verification fail — never a forgeable `dev-insecure-secret`.
- **Room shape**: ≤32 phones/room (host-configurable ≤64), ≤max(8, ⌈maxPhones/2⌉)
  seats per IP.
- **Per-connection**: ~24 msgs/s token bucket, 64 KiB max message, 5 strikes.
- **Expiry**: room dies 5min after last host message (grace — phones see
  `host-status online:false`, seats stay) / 12h absolute.
- **Kicked seats are final**: `kick` deletes the seat, persists the playerId
  on a kicked list, closes 4001; a stored playerToken cannot rejoin it.
- **Admission policy**: hosts may `lock` a room (new joins → `room-locked` +
  4403; seats + rejoins unaffected) or set a 4-digit `pin` (joins without a
  matching `pin` → `bad-pin`, socket stays open for one retry). The PIN is
  stored only inside the Room DO, never echoed in messages or `/api` payloads
  — `/api/rooms/:code` exposes only a `requiresPin` boolean. A PIN slows
  casual party-crashing; it is not strong authentication (4 digits, no
  per-attempt delay) — the lock is the real gate.
- **`/api/stats` is bearer-gated and fail-closed**: no `STATS_TOKEN` → 503;
  wrong/absent `Authorization: Bearer` → 401. Counters are aggregate-only
  (rooms created, seats, join-failure/expiry causes) — no room codes or
  player data.
- **CORS**: `ALLOWED_ORIGINS` allowlist on `/api` (browsers only; the ws
  handshake has no CORS but requires a live room + valid shape).
- **Headers**: `nosniff`, `x-frame-options: DENY`, `referrer-policy: no-referrer`,
  `permissions-policy: camera=() geolocation=() payment=()` on `/api` **and**
  static assets, plus a strict CSP on assets (`default-src 'self'` + data:/
  blob: images, blob: media, wss: connect — see `ASSET_HDRS` in
  `worker/src/index.ts`).
- **Interstitial**: the join page always shows "Joining <host>'s Stage" before
  connecting, so a link can't silently attach a phone to a stage.

## What we deliberately don't do

- **No e2e encryption.** The relay could, in principle, read action/state
  payloads. That is the accepted trade for being able to type-check and
  rate-limit traffic; sensitive data must not be put in payloads.
- **No accounts.** Seats are anonymous (`name` is a free-text display string).
  Two guests can pick the same name — the host's UI must disambiguate
  (playerId, join order).
- **No impersonation defence beyond the token.** If a hostToken leaks, someone
  can hijack the host seat for that room until it expires (12h) — tokens must
  stay server-side on the host, never be sent to phones, and never be logged.

## Known limitations / notes

- Per-IP rate-limit buckets live **inside each Worker isolate** — Cloudflare
  may run many isolates, so the real limit is `configured × #isolates`. This
  is a soft defence, fine for a party game; for hard limits add Cloudflare's
  rate-limiting rules on the zone or a shared DO counter (not done — adds a
  latency hop to every request; recorded in DECISIONS.md).
- `playerToken` has no expiry of its own; it dies with the room.
- The `?code=` in the WS URL is logged in access logs — acceptable: the code
  is short-lived and grants no privilege by itself.
- Mic audio never traverses the relay — only `pitch` frames (note + confidence),
  which is why the protocol exists instead of a generic media pipe.
