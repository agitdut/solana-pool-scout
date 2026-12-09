// CoinGecko Pro API client — Node stdlib only (fetch).
// Base: https://pro-api.coingecko.com/api/v3
// Auth: header x-cg-pro-api-key. Key comes from env (COINGECKO_API_KEY),
// never hard-coded, never logged.
// Data by CoinGecko API.

const BASE = "https://pro-api.coingecko.com/api/v3";
const NETWORK = "solana";

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// Read the key lazily so importing this module never throws when the key
// is missing; the error surfaces on the first call instead.
function apiKey() {
  const k = (process.env.COINGECKO_API_KEY || "").trim();
  if (!k) throw new Error("COINGECKO_API_KEY is not set (see .env.example)");
  return k;
}

// One GET with retry on 429 / 5xx (max 3 attempts, backoff 1s -> 2s -> 4s).
// A 250ms gap between calls keeps us far below the 500 calls/min Analyst limit.
let lastCallAt = 0;
async function cg(path, params = {}) {
  const now = Date.now();
  const gap = now - lastCallAt;
  if (gap < 250) await sleep(250 - gap);

  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    url.searchParams.set(k, String(v));
  }

  let attempt = 0;
  for (;;) {
    attempt++;
    lastCallAt = Date.now();
    const res = await fetch(url, {
      headers: { "x-cg-pro-api-key": apiKey(), accept: "application/json" },
    });
    if (res.ok) return res.json();
    const body = await res.text().catch(() => "");
    const retryable = res.status === 429 || res.status >= 500;
    if (retryable && attempt < 3) {
      await sleep(1000 * 2 ** (attempt - 1));
      continue;
    }
    throw new Error(
      `CoinGecko ${res.status} ${res.statusText} on ${path}: ${body.slice(0, 300)}`,
    );
  }
}

// --- Onchain endpoints (all under /onchain) --------------------------------

// New pools on Solana, most recent first.
// Returns the raw JSON: { data: [ { id, type, attributes: {...} } ], ... }
export async function getNewPools({ page = 1 } = {}) {
  return cg(`/onchain/networks/${NETWORK}/new_pools`, { page });
}

// Trending pools on Solana.
export async function getTrendingPools({ page = 1 } = {}) {
  return cg(`/onchain/networks/${NETWORK}/trending_pools`, { page });
}

// Megafilter (Analyst+): filter pools across networks.
// NOTE: checks=no_honeypot is NOT supported on Solana — use good_gt_score.
// Returns { data: [ { id, type, attributes: {...} } ] }.
export async function megafilter({
  page = 1,
  checks = "good_gt_score",
  minLiquidity,
  minVolume24h,
  minPoolAgeHours,
  include = "base_token,quote_token,dex",
} = {}) {
  return cg("/onchain/pools/megafilter", {
    networks: NETWORK,
    include,
    page,
    checks,
    min_liquidity: minLiquidity,
    min_volume_24h: minVolume24h,
    min_pool_age_hours: minPoolAgeHours,
  });
}

// Token market data + top pools (include=top_pools).
// attributes: name, symbol, decimals, price_usd, fdv_usd, market_cap_usd,
// total_reserve_in_usd, volume_usd, top_pools: [{ id, attributes: {...} }]
export async function getToken(address, { include = "top_pools" } = {}) {
  return cg(`/onchain/networks/${NETWORK}/tokens/${address}`, { include });
}

// Token info: name, symbol, GT score, mint/freeze authority, holders count.
// attributes: name, symbol, decimals, total_supply, gt_score,
// mint_authority, freeze_authority, coingecko_coin_id, ...
export async function getTokenInfo(address) {
  return cg(`/onchain/networks/${NETWORK}/tokens/${address}/info`);
}

// Top holders (Analyst+). Returns { data: [ { attributes: { address, amount, percentage } } ] }.
// May be empty for very new tokens.
export async function getTopHolders(address) {
  return cg(`/onchain/networks/${NETWORK}/tokens/${address}/top_holders`);
}

// Top traders (Analyst+, Beta). Only tokens created after 1 Sep 2023,
// no stablecoins / wrapped native. May 404 for those — caller must tolerate.
export async function getTopTraders(address) {
  return cg(`/onchain/networks/${NETWORK}/tokens/${address}/top_traders`);
}

// Price + 24h change + liquidity for one or more token addresses.
// Returns { data: { id, type, attributes: { token_prices: { addr: {...} } } } }
export async function getTokenPrice(addresses) {
  const list = Array.isArray(addresses) ? addresses.join(",") : addresses;
  return cg(`/onchain/simple/networks/${NETWORK}/token_price/${list}`, {
    include_24hr_change: true,
    include_24hr_vol: true,
    include_market_cap: true,
  });
}

// OHLCV candles for a pool. timeframe: minute | hour | day (also 5m etc. via aggregate).
// Returns { data: { id, type, attributes: { ohlcv_list: [[ts, o, h, l, c, v], ...] } } }
export async function getPoolOhlcv(poolAddress, timeframe = "hour", { limit = 24 } = {}) {
  return cg(
    `/onchain/networks/${NETWORK}/pools/${poolAddress}/ohlcv/${timeframe}`,
    { limit },
  );
}

// Single pool detail (used to resolve a pool address to its tokens).
// attributes: name, base_token_price_usd, quote_token_price_usd,
// reserve_in_usd, pool_created_at, market_cap_usd, volume_usd, ...
export async function getPool(poolAddress) {
  return cg(`/onchain/networks/${NETWORK}/pools/${poolAddress}`, {
    include: "base_token,quote_token,dex",
  });
}

// --- Coin search (symbol -> coin id -> Solana mint) -------------------------

// Search coins by name/symbol. Returns { coins: [ { id, name, symbol, ... } ], ... }
export async function searchCoins(query) {
  return cg("/search", { query });
}

// Lightweight coin detail: only the platforms map (chain -> contract address).
// Used to resolve a symbol to its Solana mint address.
export async function getCoinPlatforms(coinId) {
  const res = await cg(`/coins/${encodeURIComponent(coinId)}`, {
    localization: false,
    tickers: false,
    market_data: false,
    community_data: false,
    developer_data: false,
  });
  return res?.platforms || {};
}

// /key — plan + monthly quota left (handy for a health check, not used in scoring).
export async function getKeyInfo() {
  return cg("/key");
}

// --- Small helpers to read GeckoTerminal-style payloads ----------------------

// data.attributes (single resource) or data[0].attributes (list, first item)
export function attrs(payload, index = 0) {
  if (!payload) return null;
  if (Array.isArray(payload.data)) return payload.data[index]?.attributes ?? null;
  return payload.data?.attributes ?? null;
}

export function attrList(payload) {
  if (!payload || !Array.isArray(payload.data)) return [];
  return payload.data.map((d) => d.attributes ?? {}).filter(Boolean);
}
