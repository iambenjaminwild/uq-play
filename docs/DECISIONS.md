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
