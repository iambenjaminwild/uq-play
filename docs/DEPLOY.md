# Deploying UQ Play

## Zero-DNS option (works out of the box)

```bash
npm install
npm run build               # builds apps/controller → dist/
wrangler secret put HOST_TOKEN_SECRET   # paste a random 32+ char string
wrangler deploy
# → https://uq-play.<your-subdomain>.workers.dev
```

The `workers.dev` URL is already HTTPS → phones get a secure context →
`getUserMedia` works. Done.

**If you're deploying someone else's fork** (not this account): first remove
the `routes` block and the `ALLOWED_ORIGINS`/`PUBLIC_ORIGIN` values for
`play.benjaminwild.co.uk` from `wrangler.jsonc` — custom-domain routes only
provision on a zone you control.

**Share cards (`/c/<id>` links) need two resources** — create them once and
paste the ids into `wrangler.jsonc`, or delete the `r2_buckets` +
`kv_namespaces` blocks entirely (the Copy-link button then just reports
"Could not create link"; Share/Save still works):

```bash
wrangler r2 bucket create uq-play-cards
wrangler r2 bucket lifecycle add uq-play-cards expire-cards --expire-days 30
wrangler kv namespace create CARD_COUNT        # put id + preview_id in wrangler.jsonc
```

The worker hardens this endpoint: PNG magic + exact 1080×1920 card geometry,
2 MB cap, 20 uploads/hour per IP, ~800 new cards/day fleet-wide, content-hash
dedupe, 30-day auto-expiry via the lifecycle rule.

## Custom domain — play.benjaminwild.co.uk

**Prerequisite: the `benjaminwild.co.uk` zone must be active on Cloudflare
before deploying** (nameservers pointed at Cloudflare, zone status "Active").
`custom_domain` routes fail to provision on pending/external zones.

1. Cloudflare dashboard → `benjaminwild.co.uk` zone → confirm status Active.
2. `wrangler.jsonc` already ships:

```jsonc
"routes": [
  { "pattern": "play.benjaminwild.co.uk", "custom_domain": true }
],
"vars": {
  "ALLOWED_ORIGINS": "https://play.benjaminwild.co.uk,https://uq-play.joinuq.workers.dev"
}
```

3. `wrangler secret put HOST_TOKEN_SECRET`, then `wrangler deploy`.
   Cloudflare auto-provisions the cert for `play.benjaminwild.co.uk` — no DNS
   record needed (custom_domain routes create it).
4. Verify: `curl https://play.benjaminwild.co.uk/api/health` → `{"ok":true,...}`.
5. The `workers.dev` subdomain stays live as a fallback (its origin is in
   `ALLOWED_ORIGINS`) — handy if the zone hiccups.

**Controller share links** come from `PUBLIC_ORIGIN`
(`apps/controller/src/config.ts`), defaulting to
`https://play.benjaminwild.co.uk`. To build for a different origin:
`VITE_PUBLIC_ORIGIN=https://example.com npm run build`.

## CI deploys (GitHub Actions)

`wrangler deploy` needs `CLOUDFLARE_API_TOKEN` (Workers Scripts:Edit +
Account Settings:Read on your account) and `CLOUDFLARE_ACCOUNT_ID` as
repo secrets. The included `.github/workflows/ci.yml` only builds/tests;
add a deploy job:

```yaml
deploy:
  if: github.ref == 'refs/heads/main'
  needs: test
  steps:
    - uses: actions/checkout@v4
    - run: npm ci && npm run deploy
      env:
        CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
        CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
```

Or use **Workers Builds** (Cloudflare dashboard → Workers → uq-play →
Settings → Builds → connect repo) for push-to-deploy without tokens in CI.

## Local development

```bash
npm run dev                 # wrangler dev on :8787 (worker + assets + local DO)
npm run dev:controller      # vite on :5173, proxies /api + /ws → :8787
npm run fake-host           # registers a room + heartbeats + echoes
npm test                    # unit tests (protocol + auth)
cd worker && npx vitest run # DO integration tests (miniflare)
```

## Secrets

| name | where | what |
|------|-------|------|
| `HOST_TOKEN_SECRET` | `wrangler secret put` | signs hostTokens (HMAC). Rotate → all live hostTokens die. **Required outside dev** — without it the worker fails closed: `POST /api/rooms` and `/ws/host` return 503 rather than signing with a known fallback secret |
| `STATS_TOKEN` | `wrangler secret put` | bearer for `GET /api/stats` (aggregate room/join counters — no per-room data). Optional: unset → the endpoint 503s, which is the safe default. Rotate → old dashboards 401 |
| `RESEND_API_KEY` | `wrangler secret put` | sends feedback email (`POST /api/feedback` and the email copy of `/api/site-feedback`). Unset → feedback 503s / the email channel silently skips |
| `RECAPTCHA_SECRET` | `wrangler secret put` | legacy secret for the reCAPTCHA Enterprise key `6LebAlYuAAAAADY2n7uJWsoOi3lGD6Qu4RLiST8m` — verifies tokens from the ultraqueue.benjaminwild.co.uk feedback popup (`POST /api/site-feedback`). GCP console → Fraud Defense → Keys → key details → Integration → legacy key. Unset → endpoint 503s |
| `GITHUB_TOKEN` | `wrangler secret put` | files landing-page submissions as issues in `iambenjaminwild/uq` (labels `bug`/`enhancement` + `from-website`). Fine-grained PAT scoped to that repo, issues:write. Unset → submissions are email-only |
| `.dev.vars` | repo-root, gitignored | local overrides. `npm run dev` = `wrangler dev --var ENVIRONMENT:dev` — that alone permits the `dev-insecure-secret` fallback |

## Notes / things I couldn't verify from docs

- **SQLite-backed DO free tier**: `new_sqlite_classes` migration is the current
  syntax (verified against wrangler 4.x + miniflare locally). Free-plan DO
  limits (storage, request units) change — check the dashboard before a big
  party.
- **WS hibernation + `ctx.getWebSockets()`** is exercised by tests; long-idle
  hibernate→wake under real production load was not verified.
- **Assets `run_worker_first`** patterns (`/api/*`, `/ws/*`) work on wrangler
  4.176 local dev; verify on first real deploy.
- **Rate limiting**: the Worker enforces per-isolate buckets (room creation,
  room-info reads, WS upgrades, bad-code bans — see SECURITY.md). For hard
  zone-wide limits add a **rate-limiting rule** in the dashboard:
  Security → WAF → Rate limiting rules → expression
  `(http.request.uri.path eq "/ws/phone" or starts_with(http.request.uri.path, "/api/rooms"))`,
  requests `100` per `1 minute` per IP → block. The zone rule can't be set
  from wrangler — it's a one-time dashboard step.

## Releasing

Tag the version bump commit with an **annotated** tag carrying the release
notes — the tag body is the single source of truth:

```sh
git tag -a vX.Y.Z -m "UQ Play vX.Y.Z — headline" -m "- note one
- note two
- note three"
git push origin vX.Y.Z
```

On tag push, `release.yml` publishes (or edits) the GitHub release from the
tag body via `--notes-from-tag`, regenerates `CHANGELOG.md`, and posts the
notes on open sync PRs. The in-app **What's new** page reads the same
annotations at build time (`scripts/gen-changelog.mjs`); lightweight tags
fall back to filtered commit subjects, which read poorly — always annotate.
