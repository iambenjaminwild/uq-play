# UQ Play — wire protocol v1

Every message on the wire is a single JSON object (the **envelope**). The relay
validates the envelope + the known payload schemas, stamps `playerId` on
forwarded phone traffic, and otherwise does not interpret game logic.

```json
{ "v": 1, "type": "action", "id": "m_...", "ts": 1797634712, "playerId": "p_01911qb5", "payload": { } }
```

| field      | meaning                                                        |
|------------|----------------------------------------------------------------|
| `v`        | protocol major version. Breaking changes bump it.              |
| `type`     | message kind (table below)                                     |
| `id`       | sender-generated id. `req`/`res` correlate on it.              |
| `ts`       | sender timestamp (epoch ms) — RTT estimation via ping/pong     |
| `playerId` | relay-assigned seat id, stamped by the relay on forwarded msgs |
| `payload`  | message body — shape depends on `type`                         |

## Direction matrix

| type            | phone→relay | relay→host | host→relay | relay→phone |
|-----------------|------------|-----------|-----------|------------|
| `hello`         | ✓          |           | ✓         |            |
| `join`          | ✓          |           |           |            |
| `joined`        |            |           |           | ✓ (host too)|
| `player-joined` |            | ✓         |           |            |
| `leave`         | ✓          |           |           |            |
| `left`          |            | ✓         |           |            |
| `state`         |            |           | ✓         | ✓ broadcast |
| `action`        | ✓          | ✓         |           | ✓ via `send`|
| `send`          |            |           | ✓         |            |
| `req`           | ✓          | ✓         |           |            |
| `res`           |            |           | ✓         | ✓          |
| `pitch`         | ✓          | ✓         |           |            |
| `ping`          | ✓          |           | ✓         |            |
| `pong`          |            |           | ✓         | ✓          |
| `host-status`   |            |           |           | ✓          |
| `kick`          |            |           | ✓         |            |
| `settings`      |            |           | ✓         | ✓ (ack)    |
| `error`         |            | ✓         |           | ✓          |

## Message catalogue

### `hello` — `{role: 'host'|'phone', token?, appVersion?}`
First message from either side. **Hosts must** include `token` (the HMAC
`hostToken` from `POST /api/rooms`). The relay closes host sockets that fail
auth within 10s or send a bad token. Phones may send `hello` for information.

### `join` — `{name, avatar?, pin?, playerId?, playerToken?}` (phone→relay)
Take a seat. `pin` is required when the host has set a room PIN (see
`settings`); a wrong or missing PIN gets `error` `bad-pin` **without closing
the socket**, so the guest can retry on the same connection. The relay stores
only a salted digest of the PIN and compares in constant time; failed
attempts count against per-IP and per-room counters with escalating lockouts
(5 misses → 30s, 10 → 2m, 15 → 10m) — during a lockout any PIN attempt gets
`error` `rate-limited`. On reconnect,
include `playerId`+`playerToken` (from the previous `joined`) to reclaim the
same seat — the relay verifies the token and the host never sees a leave/join
flap. A verified seat-token rejoin bypasses both the lock and the PIN: the
guest is already inside the room.

### `joined` — `{playerId, playerToken, hostOnline?, room:{code, hostName, maxPlayers}}`
Relay → phone (and host, with a fixed `p_host0000` id). `playerToken` is an
HMAC proving seat ownership; store it in `localStorage` for rejoins.

### `player-joined` / `left` — `{playerId, name}` / `{playerId, name?, reason?}`
Relay → host seat-change notifications. `reason`: `disconnect` | `kicked` | `left`.

### `state` — `{state, seq?}` (host→relay→phones broadcast)
Small public snapshot (phase, song title, singer names — opaque to the relay).
Keep it compact; big payloads belong in `send`/`res`.

### `action` — `{name, data?}` (phone→host, or host→phone via `send`)
Any controller interaction (queue add, vote, prediction…). The phone fills
`name`; `data` is opaque.

### `send` — `{to: playerId | '*', action: {name, data?}}` (host→relay)
Host pushes an `action` to one phone or all of them.

### `req` / `res` — `{path, data?}` / `{to, data?}`
Generic request/response. Phones ask the host for song search, covers
(downsized thumbnails), queue ops — `path` is a host-defined route string.
The host answers with `res` carrying the **same envelope `id`** and `to`
= the requester's playerId.

### `pitch` — `{t, frames: [{t, midi?, hz?, conf}]}` (phone→host)
Batched microphone pitch readings — **the only mic data that ever crosses the
relay**. Batch 50–100 ms of frames (≤12 per message, ≤60 fps). `t` = epoch ms
of frame 0; each frame's `t` is the ms offset within the batch. `midi` **or**
`hz` may be null when the detector has no lock — `conf` ∈ [0,1] always present.
The relay rate-caps pitch at ~66 msgs/s per phone and silently drops overruns.

### `ping` / `pong` — `{t}`
Latency estimation — the reply echoes the envelope `id`; RTT = now − payload.t.

### `host-status` — `{online}` (relay→phones)
Host socket authed (online) or closed (offline).

### `kick` — `{playerId}` (host→relay)
Remove a player. The seat is deleted, the playerId is persisted on a kicked
list (a stored `playerToken` cannot resurrect it), and the phone is sent an
`error` with code `kicked` then closed with code **4001**. A `join` carrying a
kicked playerId is rejected the same way.

### `settings` — `{locked?, pin?}` (host→relay)
Update the room admission policy at any time. `locked: true` rejects **new**
joins with `error` `room-locked` + close **4403** (seated players and
seat-token rejoins are unaffected — lock is a door, not an eviction).
`pin: "1234"` sets a 4-digit join PIN, `pin: null` clears it. At least one
field is required. The relay acks with `settings` echoing `{locked, pin}`
where `pin` is reported as `'set' | null` — **the PIN is never echoed back**
or included in `state`; it reaches phones only via `/api/rooms/:code`'s
`requiresPin` boolean. Setting or clearing `pin` also resets the brute-force
failure counters, so a host rotating the PIN frees a locked-out room.

### `error` — `{code, message}` (relay→either)
`bad-request` `bad-envelope` `bad-auth` `bad-code` `room-not-found`
`room-full` `room-expired` `room-locked` `bad-pin` `kicked` `host-offline`
`rate-limited` `too-large` `not-host` `not-joined` `version` `internal`

## Limits enforced by the Room DO

- **Message size**: 64 KiB per envelope for phones, 512 KiB for the host (state
  broadcasts and `res` payloads can legitimately carry photo avatars). Oversize
  messages are dropped with a `too-large` error — never a socket close; phones
  still accrue a strike per oversize message.
- **Rate**: token bucket ~24 msgs/s per connection; 5 strikes → close 4003
- **Pitch**: ≤66 msgs/s per phone (over-limit frames dropped silently)
- **Seats**: `maxPhones` seated players per room (default 32),
  ≤`max(8, ⌈maxPhones/2⌉)` connected phone sockets per IP (parties share one
  Wi-Fi — the cap only stops abuse). Seats persist as per-player storage
  keys and joins are serialized, so a 32-phone pile-up can't collide on
  playerIds or duplicate names.
- **Host auth**: 10s deadline on the `hello` token
- **Expiry**: room dies 5min after the last host message (a host reconnect
  inside the grace keeps seats + room), or 12h after creation

## Close codes (relay → client)

| code | meaning                        |
|------|--------------------------------|
| 4000 | replaced by reconnect / pong timeout |
| 4001 | kicked — do not retry, drop the stored seat |
| 4003 | protocol strikes exhausted     |
| 4401 | host auth required / failed    |
| 4403 | room locked (with `room-locked` error) |
| 4404 | room not found / closed        |
| 4408 | room expired                   |
| 4429 | room full / IP seat cap        |

Fatal codes (4001/4403/4404/4408/4429) mean the session is over — the phone
client must not auto-retry. 4001 additionally means the stored seat is dead.
A `room-locked` close may be retried later at the user's discretion (the host
may unlock), but never automatically. `bad-pin` is the only admission error
that leaves the socket open for an immediate retry.

## HTTP side channels (not part of the socket protocol)

- `POST /api/rooms` — host registers `{hostName?, appVersion?, maxPhones?}` →
  `{code, hostToken, expiresAt}` (10/hr/IP)
- `GET /api/rooms/:code` — public join preview `{code, hostName, hostOnline,
  locked, requiresPin, phones, maxPhones}` (60/min/IP)
- `POST /api/cards` — night-recap PNG upload (body = raw PNG, ≤2 MB, PNG
  magic + exact 1080×1920 IHDR checked) → `{id, url}`. `id` is the first 10
  hex chars of SHA-256(bytes) — re-uploading the same card is a no-op and
  yields the same URL. Stored in the CARDS R2 bucket (30-day lifecycle
  expiry); 20/hr/IP plus a ~800/day global cap counted in CARD_COUNT KV
  (self-expiring keys). 503 when the binding isn't configured or the daily
  cap is hit.
- `GET /api/cards/<id>.png` — the stored PNG (`immutable` cache, nosniff)
- `GET /c/<id>` — tiny HTML page with `og:image`/`twitter:image` pointing at
  the PNG so short links unfurl in chats; 404 page when the card expired
- `GET /api/stats` — bearer-gated aggregate counters (`STATS_TOKEN`)
- `GET /api/health` — `{ok, version, commit}`
