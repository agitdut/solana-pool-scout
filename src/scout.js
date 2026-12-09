// Data layer: gather everything the scorer needs for one pool/token,
// straight from the CoinGecko API. No caching here (Day 2 adds state).
// Data by CoinGecko API.
//
// Response shapes learned live (9 Des 2026):
// - GET /tokens/{addr} -> data.attributes has price_usd, fdv_usd,
//   market_cap_usd, total_reserve_in_usd, volume_usd.h24. Top pools live
//   in `included` (type "pool"), NOT in attributes.top_pools. For major
//   tokens those "top pools" are often impersonator pairs (fake STELLAR /
//   MONERO pools with inflated reserves), so token-level fields are the
//   source of truth for liquidity/volume/price — the pool is only used
//   for an address + an age signal.
// - GET /tokens/{addr}/info -> attributes.mint_authority / freeze_authority
//   are "yes" / "no" strings. attributes.holders = { count,
//   distribution_percentage: { top_10, "11_20", ... } } (percent strings).
// - GET /tokens/{addr}/top_holders -> data is a SINGLE object;
//   the list is data.attributes.holders[] with percentage as a percent
//   string ("19.8717" = 19.87%).

import {
  attrs,
  attrList,
  getCoinPlatforms,
  getNewPools,
  getPool,
  getPoolOhlcv,
  getToken,
  getTokenInfo,
  getTokenPrice,
  getTopHolders,
  getTopTraders,
  megafilter,
  searchCoins,
} from "./coingecko.js";

// A Solana address is base58, 32–44 chars (no 0, O, I, l).
export function isSolanaAddress(s) {
  return typeof s === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s.trim());
}

// Resolve a token SYMBOL (e.g. "BONK") to its Solana mint address.
// Verified live (9 Des 2026): GET /search?query=<symbol> returns exact
// symbol matches; GET /coins/<id> (lightweight) returns platforms.solana.
// Several symbols exist on multiple chains (BONK on Base/ETH too, PEPE on
// ETH first), so we iterate exact matches in order and take the first one
// that actually has a Solana platform. Returns the mint address, or null
// when the symbol is unknown or has no Solana contract.
// NOTE: /onchain/search does NOT exist on the Pro API (404, verified) —
// do not use it.
export async function resolveSymbol(symbol) {
  const sym = String(symbol || "").trim().toUpperCase();
  if (!sym || isSolanaAddress(sym)) return null;
  const res = await searchCoins(sym);
  const coins = Array.isArray(res?.coins) ? res.coins : [];
  const exact = coins.filter((c) => String(c?.symbol || "").toUpperCase() === sym);
  for (const c of exact) {
    if (!c?.id) continue;
    try {
      const platforms = await getCoinPlatforms(c.id);
      const mint = platforms?.solana;
      if (typeof mint === "string" && isSolanaAddress(mint)) return mint;
    } catch (e) {
      // One coin failing must not kill the whole resolution — try the next.
      continue;
    }
  }
  return null;
}

// "solana_<address>" -> "<address>"
function stripNetwork(id) {
  if (!id) return null;
  return String(id).replace(/^solana_/, "");
}

function toNum(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// Top-holder "percentage" may arrive as a fraction (0.123) or percent (12.3).
function toFraction(v) {
  const n = toNum(v);
  if (n === null) return null;
  return n > 1 ? n / 100 : n;
}

// Normalize one pool resource (from `included` or a pool payload).
function normPool(p) {
  if (!p) return null;
  const a = p.attributes || p;
  return {
    address: stripNetwork(p.id) || a.address || null,
    name: a.name ?? null,
    liquidityUsd: toNum(a.reserve_in_usd ?? a.total_reserve_in_usd),
    volume24hUsd: toNum(a.volume_usd?.h24 ?? a.volume_usd),
    poolCreatedAt: a.pool_created_at ?? null,
    priceUsd: toNum(a.base_token_price_usd),
    fdvUsd: toNum(a.fdv_usd),
    marketCapUsd: toNum(a.market_cap_usd),
  };
}

// All top pools for a token payload (from `included`, type "pool").
function allTopPools(tokenPayload) {
  if (!Array.isArray(tokenPayload?.included)) return [];
  return tokenPayload.included
    .filter((x) => x.type === "pool")
    .map(normPool)
    .filter((p) => p && p.address);
}

// Gather all scoring inputs for one address.
// address may be a token mint OR a pool address (auto-detected).
// Returns { kind, token, pool, liquidityUsd, volume24hUsd, priceUsd,
//           top10Share, topHoldersCount, traders, price, fetchedAt }
export async function gather(address) {
  const fetchedAt = new Date().toISOString();
  let kind = null;
  let token = null;
  let pool = null;
  let pools = [];

  // 1. Try as a token first.
  let tokenPayload = null;
  try {
    tokenPayload = await getToken(address);
  } catch (e) {
    if (!/404/.test(e.message)) throw e;
    tokenPayload = null;
  }

  // Token-level aggregates (source of truth for liquidity/volume/price).
  let liquidityUsd = null;
  let volume24hUsd = null;
  let priceUsd = null;
  let fdvUsd = null;
  let marketCapUsd = null;

  if (tokenPayload?.data) {
    kind = "token";
    const a = attrs(tokenPayload);
    token = { address, name: a?.name ?? null, symbol: a?.symbol ?? null };
    liquidityUsd = toNum(a?.total_reserve_in_usd);
    volume24hUsd = toNum(a?.volume_usd?.h24);
    priceUsd = toNum(a?.price_usd);
    fdvUsd = toNum(a?.fdv_usd);
    marketCapUsd = toNum(a?.market_cap_usd);
    pools = allTopPools(tokenPayload);
    // Display pool = highest reserve; age signal = oldest pool.
    const byReserve = [...pools].sort((x, y) => (y.liquidityUsd ?? -1) - (x.liquidityUsd ?? -1));
    const byAge = [...pools]
      .filter((p) => p.poolCreatedAt)
      .sort((x, y) => Date.parse(x.poolCreatedAt) - Date.parse(y.poolCreatedAt));
    pool = byReserve[0] || null;
    if (pool && byAge[0] && byAge[0].address !== pool.address) {
      // Keep the top pool for display, but use the oldest pool's date.
      pool = { ...pool, poolCreatedAt: byAge[0].poolCreatedAt };
    }
    if (!pool && a) {
      pool = {
        address: null, name: null,
        liquidityUsd, volume24hUsd, poolCreatedAt: null,
        priceUsd, fdvUsd, marketCapUsd,
      };
    }
  } else {
    // 2. Try as a pool.
    const poolPayload = await getPool(address);
    const pa = attrs(poolPayload);
    if (!pa) throw new Error(`Address ${address} is neither a known token nor a pool on Solana (CoinGecko).`);
    kind = "pool";
    pool = normPool({ id: address, attributes: pa });
    const baseId =
      poolPayload?.data?.relationships?.base_token?.data?.id ||
      poolPayload?.included?.find((x) => x.type === "token")?.id ||
      null;
    const baseMint = stripNetwork(baseId);
    if (!baseMint) throw new Error(`Pool ${address} has no resolvable base token.`);
    token = { address: baseMint, name: null, symbol: null };
    liquidityUsd = pool.liquidityUsd;
    volume24hUsd = pool.volume24hUsd;
    priceUsd = pool.priceUsd;
    fdvUsd = pool.fdvUsd;
    marketCapUsd = pool.marketCapUsd;
  }

  // 3. Token info (name, symbol, GT score, authorities, holder distribution).
  let top10Share = null;
  try {
    const info = attrs(await getTokenInfo(token.address));
    if (info) {
      token.name = info.name ?? token.name;
      token.symbol = info.symbol ?? token.symbol;
      token.gtScore = toNum(info.gt_score);
      token.mintAuthority = info.mint_authority ?? null;
      token.freezeAuthority = info.freeze_authority ?? null;
      token.totalSupply = toNum(info.total_supply);
      token.holdersCount = toNum(info.holders?.count);
      token.coingeckoCoinId = info.coingecko_coin_id ?? null;
      // Primary top-10 source: distribution_percentage.top_10 (percent string).
      top10Share = toFraction(info.holders?.distribution_percentage?.top_10);
    }
  } catch (e) {
    // Token info is best-effort; scoring tolerates missing fields.
  }

  // 4. Top holders -> top-10 share (fallback if info lacked distribution).
  let topHoldersCount = null;
  if (top10Share === null) {
    try {
      const raw = await getTopHolders(token.address);
      // Shape: data = { attributes: { holders: [...] } } (single object).
      const list = raw?.data?.attributes?.holders || [];
      topHoldersCount = list.length;
      if (list.length) {
        const shares = list
          .slice(0, 10)
          .map((h) => toFraction(h.percentage))
          .filter((x) => x !== null);
        if (shares.length) top10Share = shares.reduce((s, x) => s + x, 0);
      }
    } catch (e) {
      top10Share = null;
    }
  }

  // 5. Top traders (Beta; skips stablecoins / wrapped / pre-Sep-2023 tokens).
  let traders = null;
  try {
    const raw = await getTopTraders(token.address);
    const list = raw?.data?.attributes?.traders || attrList(raw);
    traders = { count: Array.isArray(list) ? list.length : 0 };
  } catch (e) {
    traders = null; // not available for this token — fine, evidence only
  }

  // 6. Price + 24h change (best-effort; token payload already has a price).
  let price = null;
  try {
    const p = attrs(await getTokenPrice(token.address));
    const entry = p?.token_prices?.[token.address] || p?.[token.address] || null;
    if (entry) {
      price = {
        usd: toNum(entry.usd_price),
        change24h: toNum(entry.h24_change_percentage),
        volume24h: toNum(entry.h24_volume),
        marketCap: toNum(entry.market_cap),
      };
    }
  } catch (e) {
    price = null;
  }
  if (priceUsd === null && price?.usd !== null) priceUsd = price.usd;
  if (volume24hUsd === null && price?.volume24h !== null) volume24hUsd = price.volume24h;

  // Fill pool display numbers from token-level aggregates when present.
  if (pool) {
    pool = {
      ...pool,
      liquidityUsd: pool.liquidityUsd ?? liquidityUsd,
      volume24hUsd: pool.volume24hUsd ?? volume24hUsd,
      priceUsd: priceUsd ?? pool.priceUsd,
      fdvUsd: fdvUsd ?? pool.fdvUsd,
      marketCapUsd: marketCapUsd ?? pool.marketCapUsd,
    };
  }

  return {
    kind, token, pool,
    liquidityUsd, volume24hUsd, priceUsd,
    top10Share, topHoldersCount, holdersCount: token.holdersCount ?? null,
    traders, price, fetchedAt,
  };
}

// List fresh pools with their base token (for `scan` and Day 2 hourly loop).
export async function scanNewPools({ limit = 5, minLiquidity = 0 } = {}) {
  const page = await getNewPools({ page: 1 });
  const items = Array.isArray(page?.data) ? page.data : [];
  const out = [];
  for (const item of items) {
    if (out.length >= limit) break;
    const p = normPool({ id: item.id, attributes: item.attributes || {} });
    const baseId = item.relationships?.base_token?.data?.id || null;
    const baseMint = stripNetwork(baseId);
    if (!baseMint) continue;
    if (minLiquidity && (p.liquidityUsd ?? 0) < minLiquidity) continue;
    out.push({ pool: p, baseMint });
  }
  return out;
}

// Megafilter passthrough (Day 2: pre-filter before scoring).
export async function filterPools(opts) {
  const res = await megafilter(opts);
  return attrList(res).map((a) => normPool(a));
}

export { getPoolOhlcv };
