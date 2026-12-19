# Syncing the Stage phone from uq

The controller's Stage UI is a **port** of the phone controller in
[iambenjaminwild/uq](https://github.com/iambenjaminwild/uq)
(`web/src/StagePhone.tsx` and friends) — same screens, same behaviour,
transport swapped from Socket.IO + REST to the relay envelope.

## Layout

```
packages/stage-shared/src/   (@uq-stage/shared workspace package)
  StagePhone.tsx …      verbatim copies from uq web/src/  ← do not hand-edit
  api.ts                MANUAL — same exports as uq api.ts, but req() goes over
                        the socket `stage/cmd` path and mediaUrl() serves relay
                        cover thumbnails (audio/video return '' — the TV plays)
  useParty.ts           MANUAL — re-exports getSocket() from the api shim
  covers.tsx            MANUAL — <CoverImg> that primes the relay cover cache
  stageNarrator.ts      MANUAL — verbatim except ElevenLabs TTS fetch is stubbed
                        (blob route can't cross the relay; phones use Web
                        Speech, the TV still speaks with the full voice)
  stage.css             GENERATED — stage-* rules from uq styles.css, scoped
                        under .stage-phone
  relaySocket.ts        MANUAL — Socket.IO-shaped shim over the relay protocol
  relay.ts / reqPaths.ts  MANUAL — WebSocket client + REST-over-socket paths
  consent.ts            MANUAL — setOptionalConsentSaver() hook (app injects
                        its storage-consent implementation at boot)

apps/controller/src/stage/
  StageController.tsx   MANUAL — socket injection, library paging, banners,
                        fatal screens (the app-facing wrapper)
```

## Running the sync

```sh
npx tsx scripts/sync-from-uq.ts [path-to-uq-checkout]   # default ../usdx-companion
```

It re-copies the verbatim sources, re-copies the phone assets
(`confirm-click.mp3`, `song-select.mp3`, `uqlive-hero.jpg`, `characters/` —
the 13MB `intro.mp4` and 2.3MB `gamemode-music.mp3` are TV-only and stay out
of the Worker bundle), and regenerates `stage.css`. MANUAL files are never
touched. Run `npm run typecheck` afterwards; if uq changed an interface the
port needs, fix it in the MANUAL file that owns that seam — never in a
verbatim file.

## Host-side contract

- `action` events map 1:1 onto `stage:*` socket events (see `packages/stage-shared/src/relaySocket.ts`)
- `req` paths are the versioned table in `docs/REQ-PATHS.md`. The phone's whole
  REST surface (`api.*`) funnels through `stage/cmd {method, path, body}` —
  the host whitelists `(method, path-prefix)` pairs against its express routes
  and forces `bypassCode` + the relay `playerId` on `/api/stage/join`.
