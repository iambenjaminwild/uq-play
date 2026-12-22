/** Generated at build time by scripts/gen-changelog.mjs — do not edit. */
export const WHATS_NEW: { version: string; commits: string[] }[] = [
  {
    "version": "v0.3.5",
    "commits": [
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
      "Page speed: lazy StageController + demo, join prefetch, CI size budget (#31)",
      "UX quick wins: a11y, invite share, privacy, OG join cards, name dedupe (#29)",
      "ci: move pinned uq ref out of ci.yml into ./UQ_REF (#27)",
      "Room admission policy: host lock + join PIN, plus /api/stats (#28)",
      "Relay + DO reliability pass for party conditions (#26)"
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
