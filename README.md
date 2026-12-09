# Solana Pool Scout

Autonomous Telegram agent that screens **new Solana pools** and gives a
data-backed safety verdict — **AMAN / WASPADA / HINDARI** — with the reasons
quoted from live on-chain data. It also answers chat questions ("cek token
X", "kenapa HINDARI?") with evidence, remembers its verdicts, and learns
from their outcomes (feedback loop).

Built for the **Long Tail Hackathon — AI Agents track** (Superteam +
CoinGecko), solo. Built 9–15 Dec 2026 (Day 1: data layer + scoring,
9 Dec 2026; Day 2: agent loop, 9 Dec 2026).

> **Data by CoinGecko API.** Scores and verdicts are computed by Solana Pool
> Scout (deterministic rule-based scoring) from CoinGecko data — they are
> NOT CoinGecko fields.

## How it works (Day 1: data layer + scoring)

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

Day 2 adds the agent loop: hourly scheduler, verdict memory + feedback
loop, Telegram bot (polling, `/cek`, `/watchlist`, `/brief`), and Groq LLM
narratives grounded strictly in tool numbers. Day 3: daily brief, polish,
demo video, submit.

## Agent loop (Day 2)

Run the bot (needs `COINGECKO_API_KEY` + `TELEGRAM_BOT_TOKEN` in `.env`):

```bash
node bot.js            # or: npm start
```

- On start it runs one scan cycle, then scans every hour: newest pools
  → skip already-scored → `gather()` → `scorePool()` → record in
  `state/verdicts.json` → alert registered chats about new verdicts
  (HINDARI/WASPADA first, max 5 per cycle).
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
| `/brief` | Short brief: counts per verdict + top 3 riskiest |
| `/help` | Command list |

- The verdict is always rule-based (`scorePool`); the LLM (Groq
  `openai/gpt-oss-120b`) only turns the verdict's numbers into a short
  Indonesian narrative. Any LLM failure falls back to a deterministic
  template built from the verdict reasons — no invented numbers, ever.
- State is local JSON (`state/`, git-ignored): verdicts, watchlist,
  chat ids, last scan/brief times. No external database.

This is an **autonomous agent** (schedule + chat + memory + learning), not
a screener dashboard — the scoring pipeline exists to feed the agent's
decisions, not as a table to browse.

## Quick start

Requirements: Node.js ≥ 20. Zero dependencies — stdlib only, no
`npm install`.

```bash
cp .env.example .env   # fill in COINGECKO_API_KEY + TELEGRAM_BOT_TOKEN (never commit .env)
node cli.js <pool-or-token-address>   # verdict for one pool/token
node cli.js <address> --json          # machine-readable verdict
node cli.js scan --limit 5            # verdicts for the newest pools
node bot.js                           # agent loop: hourly scan + Telegram bot
```

Examples (live data, 9 Dec 2026 — see `docs/test-results-day1.md`):

```bash
node cli.js EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v  # USDC -> AMAN 87
node cli.js DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263  # BONK -> AMAN 82
```

## How CoinGecko API is used

Base URL `https://pro-api.coingecko.com/api/v3`, header
`x-cg-pro-api-key` (Analyst plan, 500 calls/min). Endpoints:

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

Notes from live testing: token `mint_authority` / `freeze_authority`
arrive as `"yes"` / `"no"` strings; holder distribution lives in
`info.holders.distribution_percentage.top_10`; `top_holders` returns a
single object (`data.attributes.holders[]`); and `include=top_pools`
for major tokens can surface impersonator pairs (fake STELLAR / MONERO
pools with inflated reserves) — so token-level fields
(`total_reserve_in_usd`, `volume_usd`, `price_usd`) are the source of
truth for liquidity/volume/price, and the pool is only used for an
address + an age signal.

## How Solana is used

100% on-chain data: pool reserves, token mint/freeze authorities, holder
distribution, top traders, and OHLCV candles — all for Solana
(`network = solana`). No transactions are signed and no funds move;
the agent only reads public on-chain data through CoinGecko and reports
verdicts. (Stretch goal, Day 2/3: wallet watchlist mode via
`/onchain/wallets/{address}/balances` + `/pnl`.)

## Project layout

```
bot.js                 # agent entry: hourly scan + Telegram polling
cli.js                 # CLI entry: verdict / scan
src/
  coingecko.js         # Pro API client (fetch, retry, pacing)
  scout.js             # data layer: gather() + scanNewPools()
  score.js             # deterministic rule-based scoring
  env.js               # shared .env loader (+ setEnvValue, mode 600)
  state.js             # verdict memory (state/verdicts.json, atomic write)
  llm.js               # Groq narration (strict grounding) + template fallback
  telegram.js          # Telegram Bot API client (plain text only)
  agent.js             # runScanCycle() + handleCommand() + runBot()
docs/
  test-results-day1.md # live test results (3+ real pools)
  test-results-day2.md # live test results (scan cycle, bot commands, LLM)
.env.example           # env template (no real keys)
```

## License

MIT — see `LICENSE`.
