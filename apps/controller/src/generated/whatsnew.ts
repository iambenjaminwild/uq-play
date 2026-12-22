/** Generated at build time by scripts/gen-changelog.mjs — do not edit. */
export const WHATS_NEW: { version: string; commits: string[] }[] = [
  {
    "version": "v0.3.5",
    "commits": [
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
      "Stage chrome: share + mode-options in header, theme-safe static pages"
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
      "hardening: CSP on assets, positive-path rate limits, version on /api/health, drift-guard + deploy CI, CSS pruning, dependabot"
    ]
  }
];
