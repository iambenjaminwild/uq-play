# Host adapter — what UQ must do (not implemented here)

The relay is a transport. The `uq` server (Express + Socket.IO today) needs a
small outbound adapter; nothing inbound changes.

## Flow

```
1. POST https://<relay>/api/rooms  {hostName, appVersion}
   → {code, hostToken, expiresAt}     (do this when Stage opens / on demand)

2. WS connect wss://<relay>/ws/host?code=XXXXX
   → first message MUST be: {"v":1,"type":"hello","id":"...","ts":...,
        "payload":{"role":"host","token":"<hostToken>"}}
   → relay answers {"type":"joined", ...} then {"type":"player-joined"...}s

3. Every ≤20s send any message (ping is enough). 60s silence ⇒ room dies.
   Keep the socket open with reconnect+re-register on close.

4. Send:  state  → broadcast small snapshot to phones
          send   → {to: playerId|'*', action:{name, data}}
          res    → {to: playerId, data}  (reuse the req's envelope id)
          kick   → {playerId}
          ping   → heartbeat / latency

5. Receive: player-joined / left   (seat events)
            action / req / pitch   (from phones, playerId stamped)
            pong / error
```

## Mapping onto existing Stage events

The phone controller today speaks `stage:*` over Socket.IO to the host. The
adapter should keep that vocabulary inside `action.name` / `req.path` so the
existing StagePhone logic ports 1:1:

| Stage socket event        | protocol mapping                              |
|---------------------------|-----------------------------------------------|
| `stage:hello`             | `join` (+playerId/playerToken on reconnect)   |
| `stage:state` snapshot    | `state` broadcast                             |
| `stage:control`, `stage:react`, `stage:twist`, `stage:predict`, `stage:mission`, `stage:surprise-vote`, `stage:mic-request` | `action {name:'stage:control', data:{...}}` |
| `stage:pitch` frames      | `pitch` — batch 50–100ms into frames[]        |
| `stage:mic-sync`, `stage:test-mic` | `req`/`res`                     |
| `stage:live`, `stage:carousel`, `stage:tv-*` | TV is local — never goes over the relay |

Only **phone-originated** traffic crosses the relay; the TV stays on the LAN.

## Rules for the adapter

- Keep `state` snapshots small (< ~8KB). Covers: send as `res` to a `req` with
  downsized JPEG/WebP data-URL thumbnails, not in state.
- Validate every inbound `action` — guests are unauthenticated strangers.
- Enforce your own game rules (is it your turn? is voting open?) — the relay
  does not.
- Reconnect: re-register (new code) or re-use the same hostToken while valid;
  seats survive a host blip — phones get `host-status {online:false}` then
  `{online:true}`.
- Name the relay in Settings so users can point at a self-hosted relay instead
  of the shared one.
