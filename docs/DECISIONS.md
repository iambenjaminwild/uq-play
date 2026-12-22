# Decisions (ambiguous → simplest option)

| # | decision | why |
|---|----------|-----|
| 1 | **Workers Static Assets**, not Pages | requested; assets + worker + DO in one deploy |
| 2 | **SQLite-backed DO** (`new_sqlite_classes`) | works on free plan; `seats`/`info` as KV-style `ctx.storage` ops |
| 3 | **HMAC tokens** (not JWT lib) | WebCrypto-only, zero deps; `uqh_<ts>.<rand>.<sig>` / `uqp_<pid>.<sig>` |
| 4 | **Host auth = first message** (not URL/subprotocol) | requirement; token stays out of access logs |
| 5 | **playerToken for rejoin** | phones need seat continuity across socket drops without accounts |
| 6 | **In-isolate rate limits** (not a DO counter) | a shared counter adds a hop to every request; soft limits suffice for a party game — noted in SECURITY.md |
| 7 | **4-char codes**, alphabet `ABCDEFGHJKMNPQRSTUVWXYZ23456789` | no 0/O/1/I/L; ~19 bits; collision → retry up to 8× |
| 8 | **Relay stamps playerId**, phones never set it | prevents trivial impersonation on forwarded messages |
| 9 | **Pitch-only mic data** | no audio streaming (non-goal); ≤60fps batched |
| 10 | **12 default seat cap → 32** | spec said default 12; 32 chosen so audience mode isn't crippled — configurable per-room + via `MAX_PHONES_PER_ROOM` |
| 11 | **Seats survive disconnects** (grace via playerToken) | flaky home Wi-Fi shouldn't kick a player mid-song; the host runs its own ghost-seat reaper like today |
| 12 | **SPA fallback** (`not_found_handling: single-page-application`) | `/<CODE>` deep links serve index.html without a router worker |
| 13 | **vitest-pool-workers** (deprecated pkg name) | it works with vitest 3.2 today; migrate to `@cloudflare/vitest-plugin` when upgrading vitest |
| 14 | **`isolatedStorage: false` in DO tests** | DO alarms keep running past test boundaries and break isolation; rooms are code-keyed so tests stay independent |
| 15 | **404/400 bad-code tracking + temp IP ban** | stops code-scanning bots without a CAPTCHA on the join page |
| 16 | **Tokens bind to `roomId`** (per-registration nonce) | prevents replaying a hostToken/playerToken into a room that recycled the same code after expiry |
| 17 | **Per-IP seat cap = max(8, ⌈maxPhones/2⌉)**, self excluded | a party is typically one Wi-Fi behind NAT — 4/IP blocked real guests; the cap's job is abuse control, not counting friends |
| 18 | **Bad-code ban exempts `/ws/host`** + split ws buckets (30 host / 120 phone) | a scanner sharing the host's IP must not end the night; the host's token is its auth, phones get headroom for join churn |
| 19 | **5-minute host-silence grace** before room teardown | a laptop sleep/wake or brief network blip used to end the party; phones already show "host offline", seats + room outlive the gap — 12h absolute cap unchanged |
| 20 | **`kick` = persisted kicked list + close 4001** | deleting the seat alone let a stored playerToken rejoin silently; 4001 is a distinct fatal code so the client shows "removed", clears its seat, and never retries |
| 21 | **Fail closed without `HOST_TOKEN_SECRET`** (503, dev-only fallback) | a missing secret would silently sign tokens with a public value — anyone could forge host seats; `ENVIRONMENT=dev` is opt-in via wrangler `dev.vars` |
| 22 | **Phone-side liveness = 15s app ping, 5s deadline** | mobile browsers keep dead sockets half-open — `onclose` may never fire; any inbound message clears the deadline, a miss closes + retries |
| 23 | **Library: first-page render + IndexedDB cache by revision** | "Getting set…" blocked on every page through the relay; rev = `total:hash(last page)` validates a cached list in 2 requests |
| 24 | **Lock + PIN live in the Room DO, set via `settings`** | admission is a relay concern (it gates joins anyway); the host toggles over its existing socket — no extra HTTP surface, and policy survives a host reconnect inside the grace |
| 25 | **PIN errors don't close the socket** | a typo'd PIN mustn't cost a reconnect cycle; `bad-pin` is the only admission error left open for retry — `room-locked` closes 4403 because there's nothing to retry |
| 26 | **`/api/stats` = aggregate counters in a `__stats__` DO, bearer-gated** | usage signal (rooms/day, join-failure causes) without per-room data worth protecting; fire-and-forget `report()` keeps stats off the hot path; no token → 503 not 200-with-nothing |
| 27 | **All paths run_worker_first** | `/<CODE>` needs the OG head rewrite for link unfurls — and it surfaced that `ASSET_HDRS` never applied to static files at all (they bypassed the worker); one `/*` rule closes both |
| 28 | **Name dedupe lives in the DO, suffixes on write** | the relay owns seat state — suffixing there means `player-joined`, `joined`, and every roster downstream agree without host involvement |
