# Solana Pool Scout

Autonomous Telegram agent that screens **new Solana pools** and gives a
data-backed safety verdict — **AMAN / WASPADA / HINDARI** — with the reasons
quoted from live on-chain data. It runs on its own schedule (hourly scan +
daily brief), answers chat questions ("cek token X", "kenapa HINDARI?")
with evidence, remembers every verdict, and learns from their outcomes
through a user feedback loop.

Built for the **Long Tail Hackathon — AI Agents track** (Superteam +
CoinGecko), solo. Built 9 Dec 2026 (Day 1: data layer + scoring; Day 2:
agent loop; Day 3: daily brief + feedback loop + demo + polish). Repo:
https://github.com/agitdut/solana-pool-scout — demo video:
`docs/demo.mp4` (≤3 min, no voiceover, captions only).

> **Data by CoinGecko API.** Scores and verdicts are computed by Solana Pool
> Scout (deterministic rule-based scoring) from CoinGecko data — they are
> NOT CoinGecko fields.

## Why this exists

New Solana pools appear every hour, and most of them are traps: tiny
liquidity, mint authority still active, or a handful of wallets holding
almost everything. A trader checking each one by hand loses the hour.
Solana Pool Scout does the checking: it watches new pools, scores each
one against live on-chain data, and tells you — in Telegram, in plain
language — which ones are safe to look at and which ones to avoid, with
the numbers that justify the call.

This is an **autonomous agent** (schedule + chat + memory + learning),
not a screener dashboard — the scoring pipeline exists to feed the
agent's decisions, not as a table to browse.

## How it works

1. **Fetch** — CoinGecko Pro API (Analyst plan): new pools, megafilter,
   token info, top holders, top traders, token price.
2. **Score** — deterministic rule-based scoring, 0–100:
   - token liquidity, pool age, mint/freeze authority, GT Score,
     top-10 holder concentration, 24h volume.
   - Hard rules: liquidity < $500 → HINDARI; mint authority still active
     on a new token → never AMAN.
   - Established tokens (GT Score ≥ 70 + liquidity ≥ $100k) get softer
     authority/concentration treatment — for them the issuer keeping
     mint/freeze authority is a known property (e.g. USDC is issued by
     Circle, which keeps both by design).
3. **Verdict** — AMAN (≥70) / WASPADA (40–69) / HINDARI (<40), with a
   per-factor breakdown quoting the live numbers.
4. **Act** — the agent runs the loop on its own: hourly scan of new
   pools → score → remember → alert the registered Telegram chat about
   new verdicts (riskiest first); a daily brief at 07:00 WIB; and it
   answers chat questions with evidence from its memory.

## Quick start

Requirements: Node.js ≥ 20. Zero dependencies — stdlib only, no
`npm install`.

```bash
cp .env.example .env   # fill in COINGECKO_API_KEY + TELEGRAM_BOT_TOKEN (+ GROQ_API_KEY for LLM narratives; never commit .env)
node cli.js <pool-or-token-address>   # verdict for one pool/token
node cli.js <address> --json          # machine-readable verdict
node cli.js scan --limit 5            # verdicts for the newest pools
node bot.js                           # agent loop: hourly scan + Telegram bot + daily brief
```

Examples (live data, 9 Dec 2026 — see `docs/test-results-day1.md`):

```bash
node cli.js EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v  # USDC -> AMAN 87
node cli.js DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263  # BONK -> AMAN 82
```

## Agent loop (Telegram bot)

Run the bot (needs `COINGECKO_API_KEY` + `TELEGRAM_BOT_TOKEN` in `.env`):

```bash
node bot.js            # or: npm start
```

- On start it runs one scan cycle, then scans every hour: newest pools
  → skip already-scored → `gather()` → `scorePool()` → record in
  `state/verdicts.json` → alert registered chats about new verdicts
  (HINDARI/WASPADA first, max 5 per cycle).
- A daily brief is sent automatically at **07:00 WIB** to every
  registered chat (`src/schedule.js` computes the next 07:00 WIB;
  `node bot.js --send-brief-now` sends one brief immediately, for
  testing).
- Telegram polling runs in parallel. Send `/start` to the bot to
  register your chat (the chat id is saved to state + `.env`
  `TELEGRAM_CHAT_ID` automatically).

Commands:

| Command | What it does |
|---|---|
| `/start` | Register this chat + show the command list |
| `/cek <simbol-atau-alamat>` | Verdict for one token — by symbol (e.g. `/cek BONK`) or mint/pool address. Symbols resolve via CoinGecko search + coin platforms (first exact match with a Solana contract) |
| `/kenapa <address>` | Why that verdict, from the stored reasons |
| `/watchlist` | Stored verdicts, newest first (max 10) |
| `/brief` | Short brief: counts per verdict + top 3 riskiest + feedback accuracy so far |
| `/hasil <simbol-atau-alamat> <benar\|salah>` | Mark whether a stored verdict turned out right — the feedback loop (see below) |
| `/help` | Command list |

- The verdict is always rule-based (`scorePool`); the LLM (Groq
  `openai/gpt-oss-120b`) only turns the verdict's numbers into a short
  Indonesian narrative. Any LLM failure falls back to a deterministic
  template built from the verdict reasons — no invented numbers, ever.
- State is local JSON (`state/`, git-ignored): verdicts, watchlist,
  chat ids, last scan/brief times. No external database.

## Feedback loop (Day 3)

Verdicts are only useful if they turn out right. After a verdict, the
user can mark the outcome:

```
/hasil BONK benar
/hasil DERPCAT salah
```

The outcome is stored on the verdict entry (`feedback: {outcome, at}`)
and counted in every `/brief` and in the daily brief
("Feedback user: X benar / Y salah dari Z verdict yang ditandai").
Feedback never changes a score automatically — it measures accuracy,
so the scoring thresholds can be tuned manually with real evidence
instead of guesswork. See `docs/test-results-day3.md` for the test
run.

## How CoinGecko API is used

Base URL `https://pro-api.coingecko.com/api/v3`, header
`x-cg-pro-api-key` (Analyst plan, 500 calls/min). CoinGecko data is
the core of the product — every number in every verdict comes from
these endpoints:

| Need | Endpoint |
|---|---|
| New pools | `GET /onchain/networks/solana/new_pools` |
| Pool filter | `GET /onchain/pools/megafilter` (Analyst+, `checks=good_gt_score`; `no_honeypot` is not supported on Solana) |
| Token + top pools | `GET /onchain/networks/solana/tokens/{address}?include=top_pools` |
| Token info (GT Score, authorities, holders) | `GET /onchain/networks/solana/tokens/{address}/info` |
| Top holders | `GET /onchain/networks/solana/tokens/{address}/top_holders` (Analyst+) |
| Top traders | `GET /onchain/networks/solana/tokens/{address}/top_traders` (Analyst+, Beta) |
| Price / 24h change | `GET /onchain/simple/networks/solana/token_price/{addresses}` |
| Pool candles | `GET /onchain/networks/solana/pools/{pool}/ohlcv/{timeframe}` |
| Symbol → mint address | `GET /search` + `GET /coins/{id}` (platforms.solana) |

Notes from live testing: token `mint_authority` / `freeze_authority`
arrive as `"yes"` / `"no"` strings; holder distribution lives in
`info.holders.distribution_percentage.top_10`; `top_holders` returns a
single object (`data.attributes.holders[]`); and `include=top_pools`
for major tokens can surface impersonator pairs (fake STELLAR / MONERO
pools with inflated reserves) — so token-level fields
(`total_reserve_in_usd`, `volume_usd`, `price_usd`) are the source of
truth for liquidity/volume/price, and the pool is only used for an
address + an age signal. Very new pools often return no liquidity or
holder data yet; the scorer treats missing data as a deduction, so
fresh pools lean HINDARI — the safe direction.

## How Solana is used

100% on-chain data: pool reserves, token mint/freeze authorities, holder
distribution, top traders, and OHLCV candles — all for Solana
(`network = solana`). Tokens are addressed by their Solana mint
address; pools by their on-chain pool address. No transactions are
signed and no funds move; the agent only reads public on-chain data
through CoinGecko and reports verdicts. (Stretch goal: wallet watchlist
mode via `/onchain/wallets/{address}/balances` + `/pnl`.)

## Screenshots

![Telegram bot — /brief and /cek](docs/screenshots/telegram-brief.png)
*Real Telegram chat with the bot: `/brief` (10 verdicts: AMAN 1,
WASPADA 3, HINDARI 6) and `/cek BONK`.*

![CLI — scan of newest pools](docs/screenshots/cli-scan.png)
*`node cli.js scan --limit 3` — live verdicts for the newest Solana pools.*

![CLI — verdict for one token](docs/screenshots/cli-cek-bonk.png)
*`node cli.js DezXAZ8z…` (BONK) — AMAN 82, with the per-factor
breakdown.*

Demo video (≤3 min, no voiceover, captions only): `docs/demo.mp4`
— the agent loop in action: hourly scan, Telegram `/cek` / `/brief` /
`/watchlist`, scoring breakdown, and the feedback loop.

## Project layout

```
bot.js                 # agent entry: hourly scan + Telegram polling + daily brief (07:00 WIB)
cli.js                 # CLI entry: verdict / scan
src/
  coingecko.js         # Pro API client (fetch, retry, pacing) + search/coins
  scout.js             # data layer: gather() + scanNewPools() + resolveSymbol()
  score.js             # deterministic rule-based scoring
  env.js               # shared .env loader (+ setEnvValue, mode 600)
  state.js             # verdict memory (state/verdicts.json, atomic write) + feedback
  llm.js               # Groq narration (strict grounding) + template fallback
  telegram.js          # Telegram Bot API client (plain text only)
  agent.js             # runScanCycle() + handleCommand() + runBot() + sendDailyBrief()
  schedule.js          # msUntilDailyBrief() — next 07:00 WIB
docs/
  test-results-day1.md # live test results (data layer + scoring)
  test-results-day2.md # live test results (agent loop, bot commands, LLM)
  test-results-day3.md # live test results (daily brief, feedback loop)
  submission-day3.md   # submission package (repo, video, checklist)
  demo.mp4             # demo video (≤3 min, no voiceover)
  screenshots/         # real Telegram + CLI screenshots
demo-video/            # Remotion source for docs/demo.mp4
.env.example           # env template (no real keys)
```

## License

MIT — see `LICENSE`.
