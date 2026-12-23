# uq-play runbook

Hosted controller: `play.benjaminwild.co.uk` (Cloudflare Worker + Durable
Objects). Hosts run `uq` locally and connect out to the relay — the worker
never dials in, so relay downtime affects every live room.

## Relay down / degraded

Symptom: phones show "Stage is offline" or "Reconnecting"; the host's status
page shows the relay socket dropping.

1. Check the deploy: `curl -s https://play.benjaminwild.co.uk/api/version`
   should return the current version. If it 5xx's, look at the Worker logs:
   `cd worker && npx wrangler tail`.
2. If the worker is up but a room is stuck, see "wipe a stuck room" below.
3. If the relay is hard-down and a party is live, hosts can fall back to LAN
   play: the uq host shows a **LAN QR** on its stage page — phones on the same
   Wi-Fi scan it and connect to the host directly, bypassing the relay.

## Roll back a bad deploy

```sh
cd uq-play
git checkout <last-good-sha>
npm run deploy        # deploys worker + static assets
git checkout main
```

Cloudflare keeps every deploy — you can also redeploy a previous version from
the Cloudflare dashboard (Workers → uq-play → Deployments → Rollback).

There is no database to migrate; Durable Object storage holds only per-room
ephemeral state (seats, queue) with a TTL, so rollback is always safe.

## Rotate HOST_TOKEN_SECRET

Host + player socket tokens are HMAC-signed with `HOST_TOKEN_SECRET`.
Zero-downtime rotation (tokens live 12h max):

```sh
# 1. keep the old value as PREV so live tokens keep verifying
wrangler secret put HOST_TOKEN_SECRET_PREV   # paste OLD secret
# 2. set the new secret — new tokens are signed with this
wrangler secret put HOST_TOKEN_SECRET        # paste NEW secret
# 3. after 12h (all old tokens expired), remove PREV
wrangler secret delete HOST_TOKEN_SECRET_PREV
```

Skip step 1 only if you want to kill every live room immediately (all hosts
and phones get `bad-auth` and must reconnect with a fresh token).

## Wipe a stuck room

Rooms are Durable Objects keyed by room code — there is no admin delete
endpoint by design. A stuck room expires on its own
(`ROOM_TTL_SECONDS`, default 6h idle). To force one:

1. The host stopping/restarting `uq` releases the room — phones see
   "Stage is offline" and rejoin cleanly on the new code.
2. `GET /api/stats` (bearer `STATS_TOKEN`) shows live room count.
3. Worst case: redeploying the worker does not clear DO storage; if a room
   is truly wedged, bump `ROOM_TTL_SECONDS` down temporarily in
   `wrangler.toml`, or let the host just take a fresh code.

## Contacts / where things live

- Repo: `github.com/iambenjaminwild/uq-play` — deploy via `npm run deploy`
  locally (CI deploy needs `CLOUDFLARE_API_TOKEN` secrets — not yet set).
- Source of truth for stage protocol: `iambenjaminwild/uq` — synced via
  `npm run sync:uq` (see `scripts/sync-from-uq.ts`).
- Owner: ben@benjaminwild.co.uk / bugs@benjaminwild.co.uk
