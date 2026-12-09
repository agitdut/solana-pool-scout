# Day 1 test results — live CoinGecko data (9 Dec 2026, ~18:10 WIB)

CLI: `node cli.js <address>`. All numbers are live API values at test
time, not fabricated. Data by CoinGecko API. Scores/verdicts are computed
by Solana Pool Scout (rule-based, deterministic).

## 1. USDC — AMAN (87/100)

- Address: `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`
- Price $1.004 | liquidity (token-level) $297.84 jt | vol 24j $491.00 jt
- FDV $8.583,83 jt | market cap $69.804,57 jt | GT Score 79.2
- Top-10 holder 42.7% of supply (9.683.205 holder total)
- Mint + freeze authority retained by issuer (Circle) — noted, softened
  because the token is established (GT ≥ 70 + liquidity ≥ $100rb).
- Deductions: mint −5, freeze −5, GT Score −3. Everything else 0.

## 2. BONK — AMAN (82/100)

- Address: `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`
- Price $0.00000189 | liquidity $1.31 jt | vol 24j $531.4 rb
- FDV / market cap $166.33 jt | GT Score 56.6
- Top-10 holder 41.0% of supply | pool age 995.3 hari
- Mint + freeze authority revoked.
- Deductions: GT Score −8, top-10 −10. Everything else 0.
- Determinism check: two runs seconds apart → AMAN 82 both times.

## 3. Fresh pools from `scan --limit 3` (new_pools)

### DERPCAT (DERP) — HINDARI (30/100)
- Pool `6GscnU7hThDM7q1FJ1qey2FZne7xEzoM29Q9MA769QCm` (DERP / SOL)
- Price $0.00000213 | liquidity $1.4 rb | vol 24j $59.06 | FDV $4.3 rb
- Pool age ~0 jam (just created); mint + freeze revoked; GT Score n/a;
  top-holder data n/a.
- Deductions: liquidity −40, age −15, GT −5, top-10 −5, volume −5.

### wind — WASPADA (40/100)
- Pool `J52qW1RozAF7JKTnfmGeCvWmt7W6JGjo2umjcnRyxmx5` (wind / SOL)
- Price $0.00000277 | liquidity $3.1 rb | vol 24j $29.36 | FDV $5.5 rb
- Pool age ~0 jam; mint + freeze revoked; GT Score 19.7.
- Deductions: liquidity −20, age −15, GT −15, top-10 −5, volume −5.

### Fly Wizko (fly) — HINDARI (20/100)
- Pool `GPgXhAjFRb7k8iSWnECdrGAf11bUZwUzvkGmwr27zQv1` (fly / wizko)
- Price $0.00000107 | liquidity $845.60 | vol 24j $1.83 | FDV $1.1 rb
- Pool age ~0 jam; mint/freeze status n/a; GT Score 1.0.
- Deductions: liquidity −40, age −15, GT −15, top-10 −5, volume −5.

## Findings from live testing (fed back into the code)

1. `mint_authority` / `freeze_authority` arrive as `"yes"` / `"no"`
   strings, not addresses — normalized in `score.js`.
2. Top-10 share comes from `info.holders.distribution_percentage.top_10`
   (primary); `top_holders` returns a single object whose
   `data.attributes.holders[]` is the list (fallback).
3. `include=top_pools` for major tokens surfaces impersonator pairs
   (fake STELLAR / MONERO pools with inflated reserves) — token-level
   fields (`total_reserve_in_usd`, `volume_usd`, `price_usd`) are the
   source of truth; the pool is only an address + age signal.
4. Risk-based scoring (start 100, subtract) replaced the first
   points-based draft: the draft scored USDC HINDARI 15/100 because it
   punished Circle's retained authorities at full weight. Established
   tokens (GT ≥ 70 + liquidity ≥ $100rb) now get softer authority /
   concentration treatment, and USDC correctly scores AMAN 87.
