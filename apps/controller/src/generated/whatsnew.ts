/** Generated at build time by scripts/gen-changelog.mjs — do not edit. */
export const WHATS_NEW: { version: string; commits: string[] }[] = [
  {
    "version": "v0.3.23",
    "commits": [
      "Sync uq v0.16.0 — Hit List on phones: Sing It Back bonus round (hear a section, sing it back karaoke-style, TV scores pitch vs chart notes up to 600 pts), kind accents and proportional score bars, crowd tally, reveal quips, worst-line ribbons and tips; Tony now calls duel steals and buzzer lockouts; in-app roadmap removed (website-only now)",
      "Stage JS lazy-chunk budget raised 68 → 69 KB gz for the synced sing-back scorer + karaoke replay"
    ]
  },
  {
    "version": "v0.3.22",
    "commits": [
      "Sync uq v0.13.0 — Studio epic on the host side (publish/render queue, per-page workspaces, video clip editor) plus stage phone parity updates",
      "Sync patch: strip the uqCore WASM delegate from chartUtils — uq parses charts through WASM behind ?core=wasm, but the worker bundle ships no wasm so the TS parser stays the only path"
    ]
  },
  {
    "version": "v0.3.21",
    "commits": [
      "Sync uq v0.12.0 — stage phone sources from the v0.12.0 host",
      "Sync uq v0.11.0 — hitlist naming + typed request-path bindings",
      "Relay fix: phones now echo host `__ping` probes as `__pong` — per-player RTT is real instead of falling back to the relay estimate, which fixes mic latency calibration for pitch timestamps"
    ]
  },
  {
    "version": "v0.3.20",
    "commits": [
      "Sync uq v0.10.0 (#116)"
    ]
  },
  {
    "version": "v0.3.19",
    "commits": [
      "Sync uq v0.9.2 (#113)"
    ]
  },
  {
    "version": "v0.3.18",
    "commits": [
      "Stage wire-contract: hostRestartedAt for host-restart restore",
      "Phone: \"host restarted — your seat was saved\" on the seat-saved banner",
      "Singing canvas gap-hold: short pitch transport gaps no longer erase held notes",
      "Stage CSS token sync"
    ]
  },
  {
    "version": "v0.3.17",
    "commits": [
      "Sync uq v0.9.0 — stage-shared picks up the party batch: intermission + finale ritual, per-mode feature flags, audience skip votes, room score, challenge of the week, mic input-health hints, ghost replay in practice, expandable lyric sheet",
      "Sync fix: stageGhost module added to the verbatim list; stageLastSong binding ported to the manual api surface"
    ]
  },
  {
    "version": "v0.3.16",
    "commits": [
      "Stage contract is a single synced source — protocol types, caps and song/track mix consumed from uq's stage-shared package instead of copied fragments"
    ]
  },
  {
    "version": "v0.3.15",
    "commits": [
      "Relay carries the stage caps contract + host PIN through the room",
      "Stage settings sheet + room players popup (synced from uq v0.7.5)"
    ]
  },
  {
    "version": "v0.3.14",
    "commits": [
      "Sync uq v0.7.4 (#90)",
      "stage: settings sheet + room players popup (uq sync) (#88)"
    ]
  },
  {
    "version": "v0.3.13",
    "commits": [
      "Stage TV elements stay reachable on resize and Large/Huge text scale",
      "Phone mic drops self-heal (~1s) with an on-phone warning toast",
      "iOS 'interrupted' AudioContext handled; TV signal-lost grace 2.5s"
    ]
  },
  {
    "version": "v0.3.12",
    "commits": [
      "Trivia screen follows TV light/dark theme",
      "Auto-advance after each reveal (~9s countdown on the TV)",
      "Game settings gear in the mini-game ready lobby",
      "UQ STAGE wordmark + light-context color fixes"
    ]
  },
  {
    "version": "v0.3.11",
    "commits": [
      "Sync uq v0.7.0 (#79)"
    ]
  },
  {
    "version": "v0.3.10",
    "commits": [
      "**Mid-song jump-in** — late joiners can start singing mid-round (\"Jump in — sing this song too!\")",
      "**Queue management** — remove songs; pick singer + duet/1v1 partner when queueing",
      "**Player management** — room roster on the controller: rename, kick, move roles, add TV-mic players",
      "**\"Everyone\" launch format** — all mic'd players sing together (up to 4)",
      "**Mic fixes** — same-name USB mics disambiguated, instant pause/resume, mic revive on control events, USB mic picker on the phone",
      "**Join/ready clarity** — step labels, \"I'm Ready to Sing!\", players-ready count, room-code validation",
      "Room code shown on the TV during songs; light-theme button fixes"
    ]
  },
  {
    "version": "v0.3.9",
    "commits": [
      "Sync uq @0015cbb — iOS search-zoom fix + BPM disambiguation by @iambenjaminwild in https://github.com/iambenjaminwild/uq-play/pull/72",
      "sync uq @fccfc7c — song-select fixes + compact launch bar (v0.6.5) by @iambenjaminwild in https://github.com/iambenjaminwild/uq-play/pull/73"
    ]
  },
  {
    "version": "v0.3.8",
    "commits": [
      "fix(stage): phone song select — covers over relay, smart playlists, sync uq (#69)",
      "help: add reconnecting/mic-drops/name rules + host restart/songs/TV-lag topics; favicon.ico (#68)",
      "demo: recover from stale chunks — reload once when imports 404 (#66)",
      "gitignore uq-src/ (sync/ci/realhost checkout dir) (#65)",
      "sync: drop uq-src gitlink + gitignore the checkout dir (#64)",
      "Sync uq v0.5.2 (#63)",
      "stage: demo identity isolation + quest sheet icons/light theming (uq@f2a5fa3) (#61)",
      "Menu: drop Forget me item + PRIVACY section, keep Privacy in main list (#60)",
      "UI fixes: declutter menu, shadcn-style help tabs/accordion, compact actions (#59)"
    ]
  },
  {
    "version": "v0.3.7",
    "commits": [
      "Ops, help overhaul, forget-me, demo Tony, real-host e2e (#56)",
      "Sync uq c0aabd9 — phone perf, cheer fallbacks, StagePhone split (#55)"
    ]
  },
  {
    "version": "v0.3.6",
    "commits": [
      "Sync uq 39c3227 — quest bar: missions, challenges, unlocks, levels (#52)",
      "Menu: UltraQueue + Download UQ links under Host your own party",
      "chore: regen version + whatsnew for 218c7d2",
      "Stop killing the host socket on oversized messages",
      "Header back button on sub-pages + hide version during gameplay",
      "Sync: cheerEnabled field parity in stage-shared api.ts",
      "Sync uq ce5ad28: smart playlists + shake-to-cheer",
      "PIN brute-force hardening + card copy fix",
      "Release notes automation: CHANGELOG.md generator + tag-push workflow",
      "Per-seat DO storage + serialized joins + load/chaos harness",
      "README logo: current UQ STAGE wordmark + light variant",
      "What's new menu page (build-time changelog) + privacy data map",
      "Chrome sharing + request-budget hardening",
      "Share-card short links: KV store + /c/<id> unfurl page + Copy link button",
      "Join card logo spacing; diagnostics moved into the Help page",
      "Menu ALPHA tag + build info, invite-sheet swipe-down, page transitions",
      "SEO discovery files: robots.txt, sitemap.xml, llms.txt",
      "Stage chrome: share + mode-options in header, theme-safe static pages",
      "i18n scaffolding: typed en dictionary + t()/useT() + key-coverage test (#35)",
      "Header on every menu page: info overlays sit below the bar, static pages get the same bar+menu (external site-menu.js for CSP); join logo restored, theme button next to hamburger (#34)",
      "Header: icon-only bar (theme + hamburger); menu opens as a full-screen brand page (#33)",
      "Header bar + hamburger nav: About/Help pages, theme control, privacy links (#32)",
      "Page speed: lazy StageController + demo, join prefetch, CI size budget (#31)"
    ]
  },
  {
    "version": "v0.3.5",
    "commits": [
      "UX quick wins: a11y, invite share, privacy, OG join cards, name dedupe (#29)",
      "ci: move pinned uq ref out of ci.yml into ./UQ_REF (#27)",
      "Room admission policy: host lock + join PIN, plus /api/stats (#28)",
      "Relay + DO reliability pass for party conditions (#26)",
      "Sync uq v0.4.63 (UQ_REF bump) (#25)"
    ]
  },
  {
    "version": "v0.3.4",
    "commits": [
      "Stage theme settings + remaining dark-mode leaks (#22)",
      "Fix sync-uq.yml YAML: dedented multi-line strings broke the workflow (#21)"
    ]
  },
  {
    "version": "v0.3.3",
    "commits": [
      "Stage controller light/dark theme + v0.3.3 (#20)",
      "Tournament overhaul: bracket tree, hero card, wizard, phone status line",
      "Pin uq drift check to v0.4.58 (code-display fix)",
      "Kick controller back to join screen when the host closes the stage",
      "Build controller before DO tests — miniflare needs assets.directory to exist",
      "Fix drift check + linux CI: stable CSS header path, regenerated lockfile",
      "Run CI on all branch pushes so release branches produce required checks",
      "Fix name sanitization order; pin uq drift check to v0.4.57; v0.3.1",
      "Stage practice mode + voice-range + worst-lines strip (synced from uq)",
      "nameRules: strip invisible chars client-side; api type: safeMode",
      "docs: licensing page + CONTACT.md; sync docs for stage-shared layout",
      "Extract stage client into @uq-stage/shared workspace package",
      "feat: demo mode (?demo=1) + synced stage phone improvements",
      "CSP via _headers asset file — workers static assets serve before the worker sees the request",
      "hardening: CSP on assets, positive-path rate limits, version on /api/health, drift-guard + deploy CI, CSS pruning, dependabot",
      "PWA install + 'you're up' queue alerts",
      "sync: carry cookie-consent avatar gating as StagePhone patches"
    ]
  }
];
