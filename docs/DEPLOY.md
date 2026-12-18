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

## Custom domain

1. Add the domain (or subdomain zone) to Cloudflare.
2. In `wrangler.jsonc`, uncomment:

```jsonc
"routes": [
  { "pattern": "play.uq.example.com", "custom_domain": true }
]
```

3. Set the CORS allowlist so only your origin can call `/api`:

```jsonc
"vars": { "ALLOWED_ORIGINS": "https://play.uq.example.com" }
```

4. `wrangler deploy` — custom domains auto-provision certs.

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
| `HOST_TOKEN_SECRET` | `wrangler secret put` | signs hostTokens (HMAC). Rotate → all live hostTokens die |
| `.dev.vars` | repo-root, gitignored | local overrides (`HOST_TOKEN_SECRET=dev-insecure-secret` also falls back if unset — dev only, set the real secret for prod) |

## Notes / things I couldn't verify from docs

- **SQLite-backed DO free tier**: `new_sqlite_classes` migration is the current
  syntax (verified against wrangler 4.x + miniflare locally). Free-plan DO
  limits (storage, request units) change — check the dashboard before a big
  party.
- **WS hibernation + `ctx.getWebSockets()`** is exercised by tests; long-idle
  hibernate→wake under real production load was not verified.
- **Assets `run_worker_first`** patterns (`/api/*`, `/ws/*`) work on wrangler
  4.176 local dev; verify on first real deploy.
- **Rate limiting** is per-isolate (see SECURITY.md). If you need hard limits:
  Cloudflare zone rate-limiting rules on `/api/rooms` and `/ws/phone`.
