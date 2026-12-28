# Changelog

Generated from commit history by `scripts/changelog.mjs` (release workflow).

## v0.3.23 — 2026-12-28

- chore: bump version to 0.3.23 (#129)
- Sync uq v0.16.0 (#128)
- chore: bump version to 0.3.22 (#126)

## v0.3.22 — 2026-12-28

- Sync uq v0.13.0 (#125)

## v0.3.21 — 2026-12-28

- chore: bump version to 0.3.21 (#122)
- Sync uq v0.12.0 (#121)
- Sync uq v0.11.0 (#120)
- fix(relay): echo host __ping probes as __pong (#119)
- CHANGELOG for v0.3.20 (#118)

## v0.3.20 — 2026-12-27

- chore: bump version to 0.3.20 (#117)
- Sync uq v0.10.0 (#116)
- CHANGELOG for v0.3.19 (#115)

## v0.3.19 — 2026-12-27

- chore: bump version to 0.3.19 (#114)
- Sync uq v0.9.2 (#113)
- CHANGELOG for v0.3.18 (#112)

## v0.3.18 — 2026-12-27

- chore: bump version to 0.3.18 (#111)
- Sync uq v0.9.1 (#110)
- CHANGELOG for v0.3.17 (#109)

## v0.3.17 — 2026-12-27

- chore: bump version to 0.3.17 (#108)
- Sync uq v0.9.0 (#107)
- chore: release notes pipeline — annotated tags feed What's New + releases (#104)
- CHANGELOG for v0.3.16 (#102)
- chore: bump version to 0.3.16 (#101)
- Sync uq v0.7.6 — extract the stage contract to a single synced source (#100)
- CHANGELOG for v0.3.15 (#95)

## v0.3.16 — 2026-12-26

- chore: bump version to 0.3.16 (#101)
- Sync uq v0.7.6 — extract the stage contract to a single synced source (#100)
- CHANGELOG for v0.3.15 (#95)
- chore: bump version to 0.3.15 (#94)
- Sync uq v0.7.5 (#93)
- relay: carry stage caps contract + host PIN through the room (#92)
- CHANGELOG for v0.3.14 (#91)

## v0.3.14 — 2026-12-26

- Sync uq v0.7.4 (#90)
- chore: bump version to 0.3.14 (#89)
- stage: settings sheet + room players popup (uq sync) (#88)
- CHANGELOG for v0.3.13 (#87)

## v0.3.13 — 2026-12-25

- chore: bump version to 0.3.13 (#86)
- Sync uq v0.7.2 (#85)
- CHANGELOG for v0.3.12 (#84)

## v0.3.12 — 2026-12-25

- chore: bump version to 0.3.12 (#83)
- Sync uq v0.7.1 (#82)
- CHANGELOG for v0.3.11 (#81)

## v0.3.11 — 2026-12-25

- chore: bump version to 0.3.11 (#80)
- Sync uq v0.7.0 (#79)
- CHANGELOG for v0.3.10 (#78)

## v0.3.10 — 2026-12-24

- chore: bump version to 0.3.10 (#77)
- Sync uq v0.6.9 (#76)

## v0.3.9 — 2026-12-24

- sync uq @fccfc7c — song-select fixes + compact launch bar (v0.6.5) (#73)
- sync uq @0015cbb — iOS search-zoom fix + chart BPM disambiguation (#72)

## v0.3.8 — 2026-12-24

- chore: bump version to 0.3.8 (#70)
- fix(stage): phone song select — covers over relay, smart playlists, sync uq (#69)
- help: add reconnecting/mic-drops/name rules + host restart/songs/TV-lag topics; favicon.ico (#68)
- demo: recover from stale chunks — reload once when imports 404 (#66)
- gitignore uq-src/ (sync/ci/realhost checkout dir) (#65)
- sync: drop uq-src gitlink + gitignore the checkout dir (#64)
- Sync uq v0.5.2 (#63)
- stage: demo identity isolation + quest sheet icons/light theming (uq@f2a5fa3) (#61)
- Menu: drop Forget me item + PRIVACY section, keep Privacy in main list (#60)
- UI fixes: declutter menu, shadcn-style help tabs/accordion, compact actions (#59)
- CHANGELOG for v0.3.7 (#58)

## v0.3.7 — 2026-12-23

- Ops, help overhaul, forget-me, demo Tony, real-host e2e (#56)
- Sync uq c0aabd9 — phone perf, cheer fallbacks, StagePhone split (#55)
- CHANGELOG for v0.3.6 (#54)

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
- cookie banner: use surface-2 so it's visible in light mode
- controller: cookie consent banner + settings, footer version, drop old UQ logo
- Bug sweep: host rate bucket, req-id rejection, auto-kick + fatal guards
- stage.css: bigger add-to-queue + icon (synced from uq styles)
- Phone parity fixes: icon font, carousel sync, auto-kick, keyframes scoping
- protocol: allow 'host-offline' error code (sent when host socket is temporarily down)
- fix: phones dying on host blips + relay socket flap guards
- join + relay polish: code shake, reconnect overlay, faster load
- fix: room-code entry blocked on the last letter
- PR4: unit tests, Playwright smoke, stage-emulator fake host
- PR3: port the real StagePhone controller onto the relay
- PR2: RelaySocket shim + typed req paths + REQ-PATHS.md
- PR1: join screen + name field with live room preview
- Replace emoji with Bootstrap Icons; 4-char codes; room-bound tokens
- Rebrand to UQ STAGE + light-first visual refresh + custom domain
- Add controller app shell (join page + mic test)
- Add docs and CI
- Add Room Durable Object relay, host auth, and tests
- Scaffold + versioned wire protocol
