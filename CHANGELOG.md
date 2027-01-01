# Changelog

Generated from release notes + commit history by `scripts/changelog.mjs` (release workflow).

## v0.3.24 — 2027-01-01

- Fix What's New: CHANGELOG.md as source, full history, real notes (#131)

## v0.3.23 — 2026-12-28

- Sync uq v0.16.0 (#128)

## v0.3.22 — 2026-12-28

- uq: Hit List countdown ring + footer clock no longer freeze (hitlist /
- uq: update rollback now works on non-git installs — snapshots record the
- uq: server/index.ts split into route modules; new crates/uq-core Rust
- sync fix: chartUtils' wasm delegate is stripped on port — the worker

## v0.3.21 — 2026-12-28

- Sync uq v0.12.0 (#121)
- Sync uq v0.11.0 (#120)
- fix(relay): echo host __ping probes as __pong (#119)

## v0.3.20 — 2026-12-27

- Sync uq v0.10.0 (#116)

## v0.3.19 — 2026-12-27

- Sync uq v0.9.2 (#113)

## v0.3.18 — 2026-12-27

- Stage wire-contract: hostRestartedAt for host-restart restore
- Phone: "host restarted — your seat was saved" on the seat-saved banner
- Singing canvas gap-hold: short pitch transport gaps no longer erase held notes
- Stage CSS token sync

## v0.3.17 — 2026-12-27

- Sync uq v0.9.0 — stage-shared picks up the party batch: intermission + finale ritual, per-mode feature flags, audience skip votes, room score, challenge of the week, mic input-health hints, ghost replay in practice, expandable lyric sheet
- Sync fix: stageGhost module added to the verbatim list; stageLastSong binding ported to the manual api surface

## v0.3.16 — 2026-12-26

- Stage contract is a single synced source — protocol types, caps and song/track mix consumed from uq's stage-shared package instead of copied fragments

## v0.3.15 — 2026-12-26

- Relay carries the stage caps contract + host PIN through the room
- Stage settings sheet + room players popup (synced from uq v0.7.5)

## v0.3.14 — 2026-12-26

- Sync uq v0.7.4 (#90)
- stage: settings sheet + room players popup (uq sync) (#88)

## v0.3.13 — 2026-12-25

- Stage TV elements stay reachable on resize and Large/Huge text scale
- Phone mic drops self-heal (~1s) with an on-phone warning toast
- iOS 'interrupted' AudioContext handled; TV signal-lost grace 2.5s

## v0.3.12 — 2026-12-25

- Trivia screen follows TV light/dark theme
- Auto-advance after each reveal (~9s countdown on the TV)
- Game settings gear in the mini-game ready lobby
- UQ STAGE wordmark + light-context color fixes

## v0.3.11 — 2026-12-25

- Sync uq v0.7.0 (#79)

## v0.3.10 — 2026-12-24

- Mid-song jump-in — joiners can start singing mid-round
- Queue: remove songs, pick singer + partner when queueing
- Player management: room roster, rename/kick, add TV-mic players
- 'Everyone' format — all mic'd players sing together
- Same-name USB mics disambiguated; instant pause; mic revive
- Join→ready clarity: step labels, 'I'm Ready to Sing!', code validation
- USB mic picker on the phone; light-theme button fixes

## v0.3.9 — 2026-12-24

- songPlayable tolerates missing hasAudio (old relay hosts) — remote
- launch bar drops the vocal-track tabs (host settings control it)
- "N hidden" note parity for songs excluded from select

## v0.3.8 — 2026-12-24

- fix(stage): phone song select — covers over relay, smart playlists, sync uq (#69)
- help: add reconnecting/mic-drops/name rules + host restart/songs/TV-lag topics; favicon.ico (#68)
- demo: recover from stale chunks — reload once when imports 404 (#66)
- gitignore uq-src/ (sync/ci/realhost checkout dir) (#65)
- sync: drop uq-src gitlink + gitignore the checkout dir (#64)
- Sync uq v0.5.2 (#63)
- stage: demo identity isolation + quest sheet icons/light theming (uq@f2a5fa3) (#61)
- Menu: drop Forget me item + PRIVACY section, keep Privacy in main list (#60)
- UI fixes: declutter menu, shadcn-style help tabs/accordion, compact actions (#59)

## v0.3.7 — 2026-12-23

- Ops, help overhaul, forget-me, demo Tony, real-host e2e (#56)
- Sync uq c0aabd9 — phone perf, cheer fallbacks, StagePhone split (#55)

## v0.3.6 — 2026-12-23

- Sync uq 39c3227 — quest bar: missions, challenges, unlocks, levels (#52)
- Menu: UltraQueue + Download UQ links under Host your own party
- chore: regen version + whatsnew for 218c7d2
- Stop killing the host socket on oversized messages
- Header back button on sub-pages + hide version during gameplay
- Sync: cheerEnabled field parity in stage-shared api.ts
- Sync uq ce5ad28: smart playlists + shake-to-cheer
- PIN brute-force hardening + card copy fix
- Release notes automation: CHANGELOG.md generator + tag-push workflow
- Per-seat DO storage + serialized joins + load/chaos harness
- README logo: current UQ STAGE wordmark + light variant
- What's new menu page (build-time changelog) + privacy data map
- Chrome sharing + request-budget hardening
- Share-card short links: KV store + /c/<id> unfurl page + Copy link button
- Join card logo spacing; diagnostics moved into the Help page
- Menu ALPHA tag + build info, invite-sheet swipe-down, page transitions
- SEO discovery files: robots.txt, sitemap.xml, llms.txt
- Stage chrome: share + mode-options in header, theme-safe static pages
- i18n scaffolding: typed en dictionary + t()/useT() + key-coverage test (#35)
- Header on every menu page: info overlays sit below the bar, static pages get the same bar+menu (external site-menu.js for CSP); join logo restored, theme button next to hamburger (#34)
- Header: icon-only bar (theme + hamburger); menu opens as a full-screen brand page (#33)
- Header bar + hamburger nav: About/Help pages, theme control, privacy links (#32)
- Page speed: lazy StageController + demo, join prefetch, CI size budget (#31)

## v0.3.5 — 2026-12-22

- UX quick wins: a11y, invite share, privacy, OG join cards, name dedupe (#29)
- ci: move pinned uq ref out of ci.yml into ./UQ_REF (#27)
- Room admission policy: host lock + join PIN, plus /api/stats (#28)
- Relay + DO reliability pass for party conditions (#26)
- Sync uq v0.4.63 (UQ_REF bump) (#25)

## v0.3.4 — 2026-12-20

- Stage theme settings + remaining dark-mode leaks (#22)
- Fix sync-uq.yml YAML: dedented multi-line strings broke the workflow (#21)

## v0.3.3 — 2026-12-20

- Stage controller light/dark theme + v0.3.3 (#20)
- Tournament overhaul: bracket tree, hero card, wizard, phone status line
- Pin uq drift check to v0.4.58 (code-display fix)
- Kick controller back to join screen when the host closes the stage
- Build controller before DO tests — miniflare needs assets.directory to exist
- Fix drift check + linux CI: stable CSS header path, regenerated lockfile
- Run CI on all branch pushes so release branches produce required checks
- Fix name sanitization order; pin uq drift check to v0.4.57; v0.3.1
- Stage practice mode + voice-range + worst-lines strip (synced from uq)
- nameRules: strip invisible chars client-side; api type: safeMode
- docs: licensing page + CONTACT.md; sync docs for stage-shared layout
- Extract stage client into @uq-stage/shared workspace package
- feat: demo mode (?demo=1) + synced stage phone improvements
- CSP via _headers asset file — workers static assets serve before the worker sees the request
- hardening: CSP on assets, positive-path rate limits, version on /api/health, drift-guard + deploy CI, CSS pruning, dependabot
- PWA install + 'you're up' queue alerts
- sync: carry cookie-consent avatar gating as StagePhone patches
