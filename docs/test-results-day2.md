# Test results — Day 2 (agent loop: scheduler + Telegram bot + LLM)
9 Des 2026. Live data, no mocks. Code: `bot.js`, `src/agent.js`,
`src/telegram.js`, `src/llm.js`, `src/state.js`, `src/env.js`.

## Bot identity (getMe)

- `getMe` OK. Bot id `9139655419`, first name "Solana Pool Scout",
  username `olana_pool_scout_bot` (note: the user called it `solana_bot`
  when handing over the token — the live username returned by Telegram
  is `olana_pool_scout_bot`).
- Token + CoinGecko key live in `.env` (mode 600, git-ignored); Groq key
  copied into `.env` from the user's existing setup (never displayed).

## getUpdates / chat id — BLOCKED (needs the user)

- `getUpdates` returns **0 updates** (checked 3×). The user said they
  sent `/start`, but nothing arrived at **this** bot — they most likely
  messaged a different username (`solana_bot` is not this bot's
  username). So `TELEGRAM_CHAT_ID` is still empty and no chat is
  registered (`chatIds: []`).
- **To finish the end-to-end Telegram test:** send `/start` to
  `@olana_pool_scout_bot`. The bot then registers the chat id
  (state `chatIds` + `.env` `TELEGRAM_CHAT_ID`) and answers in chat.
- Because of this, the live Telegram **send** was not tested in Day 2.
  Everything else (polling loop code, command handlers, scan → alert
  path) was tested in-process; the send path itself (`sendMessage`)
  is a thin wrapper over the Bot API `sendMessage` method.

## 1 scan cycle (runScanCycle, live)

5 fresh pools scored and stored in `state/verdicts.json`:

| Token | Verdict | Skor | Pool |
|---|---|---|---|
| Solana Queen | HINDARI | 20 | `F54EBce6…` |
| DERPCAT | WASPADA | 40 | `9vtiNbGX…` |
| Crispurr | HINDARI | 20 | `QGPRT4CW…` |
| HDG | HINDARI | 20 | `7v15vxdo…` |
| Just Start Whistleblowing | HINDARI | 20 | `BDtC29qr…` |

- `state.verdicts` grew to 5 entries; `lastScanAt` set. No alerts sent
  (no registered chat — expected, see above).
- **Note:** all 5 fresh pools returned `liquidityUsd = null` and
  `top10Share = null` from `gather()` — very new pools often have no
  reserve/holder-distribution data yet. The scorer handles nulls
  gracefully (deductions for missing data), so fresh pools skew
  HINDARI — the safe direction. (Day 1's DERPCAT had $1.4 rb liquidity
  hours earlier; the same pool now returns null — fresh-pool data is
  unstable, which is itself a risk signal.)

## /cek BONK (in-process, no Telegram send)

- `handleCommand("/cek DezXAZ8z…")` → **AMAN 82/100** (same as Day 1:
  liquidity $1.31 jt, vol 24j $460.6 rb, pool age 995.3 days, mint +
  freeze revoked). Stored to state (6th verdict).
- Narrative: first call used **Groq** (`openai/gpt-oss-120b`) — fluent
  Indonesian prose, numbers only from the verdict
  ("Token Bonk memiliki likuiditas total $1.31 jt dan volume 24 jam
  sebesar $460.6 rb … pool berumur 995.3 hari, mint authority dan
  freeze authority sudah dicabut"). A second, immediate `narrateVerdict`
  call fell back to the **template** (transient Groq failure — a direct
  probe right after returned HTTP 200 with model `openai/gpt-oss-120b`,
  so the key is valid; the fallback path works as designed).
- `templateNarrative` is deterministic and quotes only `v.reasons` +
  the verdict numbers.

## /watchlist, /brief, /kenapa (in-process)

- `/watchlist` — lists 6 stored verdicts, newest first, with verdict +
  score + token + liquidity + top-10. Correct.
- `/brief` — "6 verdict tersimpan: AMAN 1, WASPADA 1, HINDARI 4" +
  3 lowest-score entries. Correct.
- `/kenapa <BONK>` — lists the per-factor reasons for AMAN 82
  (liquidity 0, pool age 0, mint revoked 0, freeze revoked 0,
  GT Score -8, top-10 -10, volume 0) + liquidity/top-10 lines. Correct.
- Unknown address for `/cek` / `/kenapa` returns a clear error / "belum
  ada verdict" message, no invented data.

## CLI regression (after env.js refactor)

- `node cli.js DezXAZ8z…` (BONK) → AMAN 82/100, identical to Day 1.
  The shared `.env` loader works; no behavior change.

## Files (Day 2)

- `src/env.js` — shared .env loader + `setEnvValue` (mode 600).
- `src/state.js` — JSON state (`state/verdicts.json`, atomic write).
- `src/llm.js` — Groq narration (strict grounding) + template fallback.
- `src/telegram.js` — Bot API client (plain-text only, 4000-char cap).
- `src/agent.js` — `runScanCycle()` + `handleCommand()` (`/start`,
  `/help`, `/cek`, `/kenapa`, `/watchlist`, `/brief`) + `runBot()`
  long-polling loop.
- `bot.js` — entry point (fail-fast on missing keys, initial scan +
  hourly `setInterval`, SIGINT/SIGTERM shutdown).
- `package.json` — `start` / `bot` scripts (`node bot.js`).
- `cli.js` — now imports the shared loader (no behavior change).

## Fix: /cek accepts token symbols (9 Des 2026, after Day 2)

Bug (reported live by the user): `/cek BONK` returned "CoinGecko 404 Not
Found on /onchain/networks/solana/pools/BONK" — the handler passed the
string "BONK" straight to `gather()` as an address. Root cause: no
symbol resolution; the Day 2 in-process "/cek BONK" test had used the mint
address directly, so the symbol path was never exercised live.

Fix: `/cek` now detects a Solana address (base58, 32–44 chars) and uses it
as-is; anything else is resolved as a symbol via CoinGecko Pro API
(`GET /search?query=<symbol>` → exact symbol matches → `GET /coins/<id>`
lightweight → first match with a `platforms.solana` contract). Symbols on
several chains are disambiguated by iterating exact matches (BONK also
exists on Base/ETH; PEPE's first match is the ETH one, so the resolver
skips it for the SOL one). `/onchain/search` does NOT exist on the Pro API
(404, verified) — not used. Unknown symbols get a clear error suggesting a
mint address; no data is invented.

In-process test (`/tmp/test-cek-symbol.mjs`, no Telegram sends):

- `isSolanaAddress`: BONK → false, mint → true, ZZZQQQ → false.
- `resolveSymbol("BONK")` → `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`
  (correct mint); lowercase "bonk" → same.
- `resolveSymbol("PEPE")` → `B5WTLaRwaUQpKk7ir1wniNB6m5o8GgMrimhKMYan2R6B`
  (Solana Pepe, ETH pepe skipped).
- `resolveSymbol("ZZZQQQ")` → null.
- `/cek BONK` → `BONK → DezXAZ8z…` + AMAN 82/100, identical to Day 1.
- `/cek ZZZQQQ` → clear "tidak ditemukan" error, no invented data.
- `/cek DezXAZ8z…` (mint, regression) → AMAN 82/100, no resolution line.
- Resolved BONK gather → score: AMAN 82, identical to Day 1.

## Ready for Day 3

- Brief harian + feedback loop read `state/verdicts.json`.
- README + 2–4 screenshots/GIF + video demo ≤3 menit + submit
  before 16 Des 06:59 WIB.
- Remaining blocker for the live Telegram demo: user sends `/start` to
  `@olana_pool_scout_bot` (not `solana_bot`).
