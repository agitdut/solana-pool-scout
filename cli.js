#!/usr/bin/env node
// Solana Pool Scout — CLI (Day 1: data layer + scoring).
//   node cli.js <pool-or-token-address> [--json]   verdict for one pool/token
//   node cli.js scan [--limit N] [--json]          verdicts for fresh pools
// Data by CoinGecko API. Scores/verdicts are computed by this agent
// (rule-based, deterministic) — not CoinGecko fields.

import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gather, scanNewPools } from "./src/scout.js";
import { scorePool, fmtUsd, fmtPct } from "./src/score.js";

const HERE = dirname(fileURLToPath(import.meta.url));

// --- Minimal .env loader (stdlib only; never prints values) ------------------
function loadEnv() {
  const p = join(HERE, ".env");
  if (!existsSync(p)) return;
  for (const line of readFileSync(p, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    const key = m[1];
    let val = m[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = val;
  }
}
loadEnv();

function usage() {
  console.log(`Solana Pool Scout — Day 1 CLI
Usage:
  node cli.js <pool-or-token-address> [--json]   verdict for one pool/token
  node cli.js scan [--limit N] [--json]          verdicts for the newest pools

Env: COINGECKO_API_KEY (see .env.example). Data by CoinGecko API.`);
}

function verdictText(v) {
  const t = v.token;
  const p = v.pool;
  const lines = [];
  lines.push(`\n=== ${t.name || "Unknown token"} (${t.symbol || "?"}) ===`);
  lines.push(`Token : ${t.address}`);
  lines.push(`Pool  : ${p.address || "n/a"}${p.name ? ` (${p.name})` : ""}`);
  lines.push(`Harga : ${p.priceUsd != null ? `$${p.priceUsd}` : "n/a"}   Likuiditas: ${fmtUsd(p.liquidityUsd)}   Vol 24j: ${fmtUsd(p.volume24hUsd)}`);
  lines.push(`FDV   : ${fmtUsd(p.fdvUsd)}   Market cap: ${fmtUsd(p.marketCapUsd)}`);
  lines.push(`\nVERDICT: ${v.verdict}   (skor ${v.score}/100)`);
  lines.push(`\nAlasan (angka dari CoinGecko API):`);
  for (const r of v.reasons) lines.push(`  ${r}`);
  lines.push(`\n${v.attribution}. ${v.scoreNote}`);
  return lines.join("\n");
}

async function cmdVerdict(address, asJson) {
  const data = await gather(address);
  const v = scorePool(data);
  v.address = address;
  v.kind = data.kind;
  v.top10Share = data.top10Share;
  v.topHoldersCount = data.topHoldersCount;
  v.traders = data.traders;
  v.price = data.price;
  v.fetchedAt = data.fetchedAt;
  if (asJson) {
    console.log(JSON.stringify(v, null, 2));
  } else {
    console.log(verdictText(v));
    if (data.top10Share !== null) {
      console.log(`Top-10 holder: ${fmtPct(data.top10Share)} dari supply${data.holdersCount ? ` (${data.holdersCount.toLocaleString("id-ID")} holder total)` : ""}`);
    }
    if (data.traders) {
      console.log(`Top traders terdata: ${data.traders.count} (Beta, bukti pendukung)`);
    }
  }
  return v;
}

async function cmdScan(limit, asJson) {
  const fresh = await scanNewPools({ limit });
  console.log(`Pool Solana terbaru (CoinGecko new_pools), ${fresh.length} pool:`);
  const results = [];
  for (const { pool, baseMint } of fresh) {
    try {
      const v = await cmdVerdict(baseMint, asJson);
      results.push(v);
    } catch (e) {
      console.log(`\n--- pool ${pool.address} (token ${baseMint}) ---`);
      console.log(`GAGAL dinilai: ${e.message}`);
    }
    if (!asJson) console.log("---");
  }
  return results;
}

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const filtered = args.filter((a) => a !== "--json");

if (!filtered.length || filtered[0] === "--help" || filtered[0] === "-h") {
  usage();
  process.exit(filtered.length ? 0 : 1);
}

try {
  if (filtered[0] === "scan") {
    const li = filtered.indexOf("--limit");
    const limit = li >= 0 ? Number(filtered[li + 1]) || 5 : 5;
    await cmdScan(limit, asJson);
  } else {
    await cmdVerdict(filtered[0], asJson);
  }
} catch (e) {
  console.error(`\nERROR: ${e.message}`);
  process.exit(1);
}
