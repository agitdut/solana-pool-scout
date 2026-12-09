// Deterministic rule-based scoring for Solana pools/tokens.
// Risk-based: start at 100, subtract risk points. Verdict:
//   AMAN (>=70) / WASPADA (40-69) / HINDARI (<40).
// Every deduction comes from a number returned by the CoinGecko API —
// the score itself is OUR calculation, not a CoinGecko field.
// (That distinction is required by the hackathon rules and is stated
// wherever a verdict is shown.)
//
// "Established" tokens (GT score >= 70 AND token liquidity >= $100k)
// get softer authority / concentration treatment: for them the issuer
// retaining mint/freeze authority is a known property (e.g. USDC is
// issued by Circle, which keeps both by design), and a high top-10
// share usually means exchanges/custodians hold the supply — not a
// single insider. New tokens get the strict treatment.
//
// Risk table (deductions):
//   liquidity (token-level total reserve)   <500 -80 | <2k -40 | <10k -20
//                                           <25k -12 | <100k -5 | else 0
//   pool age                                <24h -15 | <7d -8 | <30d -3 | else 0
//                                           (0 for established tokens)
//   mint authority present                  -25 (new) / -5 (established)
//   freeze authority present                -12 (new) / -5 (established)
//   GT score                                <40 -15 | <60 -8 | <80 -3 | else 0
//   top-10 holder share                     >50% -20 | >35% -10 | >20% -5 | else 0
//                                           (established: >65% -10 | >50% -5)
//   24h volume                              <10k -5 | <100k -2 | else 0
//
// Hard rules:
//   - token liquidity < $500        -> HINDARI (score capped at 19)
//   - mint authority present AND token is NOT established
//                                   -> never AMAN (score capped at 69)

export const VERDICTS = ["AMAN", "WASPADA", "HINDARI"];

function num(v, fallback = null) {
  if (v === null || v === undefined || v === "") return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function fmtUsd(v) {
  if (v === null || v === undefined) return "n/a";
  const n = Number(v);
  if (!Number.isFinite(n)) return "n/a";
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)} jt`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)} rb`;
  return `$${n.toFixed(2)}`;
}

function fmtPct(v) {
  if (v === null || v === undefined) return "n/a";
  const n = Number(v);
  if (!Number.isFinite(n)) return "n/a";
  return `${(n * 100).toFixed(1)}%`;
}

// GeckoTerminal returns mint/freeze authority as "yes" / "no" (or an
// address / null in other shapes). Normalize to present:true/false/null
// (null = unknown).
export function authorityPresent(v) {
  if (v === null || v === undefined || v === "") return null;
  const s = String(v).trim().toLowerCase();
  if (s === "no" || s === "false" || s === "revoked" || s === "null") return false;
  return true; // "yes", an address, or anything else means it exists
}

// d: normalized data from scout.js gather()
//   {
//     token: { address, name, symbol, gtScore, mintAuthority, freezeAuthority,
//              totalSupply, holdersCount, coingeckoCoinId },
//     pool:  { address, name, liquidityUsd, volume24hUsd, poolCreatedAt,
//              priceUsd, fdvUsd, marketCapUsd },
//     liquidityUsd: number|null (token-level total reserve, preferred),
//     top10Share: number|null (fraction 0..1 of supply held by top 10),
//     topHoldersCount: number|null,
//   }
export function scorePool(d) {
  const factors = [];
  const add = (key, label, points, detail) =>
    factors.push({ key, label, points, detail });

  const pool = d.pool || {};
  const token = d.token || {};

  // Liquidity: prefer token-level total reserve (aggregate across pools),
  // fall back to the top pool's reserve.
  const liq = num(d.liquidityUsd ?? pool.liquidityUsd);

  // Established? (GT score + deep liquidity)
  const gt = num(token.gtScore);
  const established = gt !== null && gt >= 70 && liq !== null && liq >= 100_000;

  // 1. Liquidity — deduction
  let liqPts = 0;
  if (liq === null) liqPts = -10;
  else if (liq < 500) liqPts = -80;
  else if (liq < 2_000) liqPts = -40;
  else if (liq < 10_000) liqPts = -20;
  else if (liq < 25_000) liqPts = -12;
  else if (liq < 100_000) liqPts = -5;
  add("liquidity", "Likuiditas", liqPts,
    liq === null ? "likuiditas tidak tersedia" : `likuiditas total ${fmtUsd(liq)}`);

  // 2. Pool age — deduction (0 for established tokens)
  let ageH = null;
  if (pool.poolCreatedAt) {
    const t = Date.parse(pool.poolCreatedAt);
    if (Number.isFinite(t)) ageH = (Date.now() - t) / 3_600_000;
  }
  let agePts = 0;
  if (!established && ageH !== null) {
    if (ageH < 24) agePts = -15;
    else if (ageH < 24 * 7) agePts = -8;
    else if (ageH < 24 * 30) agePts = -3;
  }
  add("pool_age", "Umur pool", agePts,
    established
      ? "token mapan (GT Score + likuiditas tinggi) — umur bukan risiko"
      : ageH === null
        ? "tanggal pembuatan pool tidak tersedia"
        : ageH >= 24
          ? `pool berumur ${(ageH / 24).toFixed(1)} hari`
          : `pool berumur ${ageH.toFixed(1)} jam (sangat baru)`);

  // 3. Mint authority
  const mint = authorityPresent(token.mintAuthority);
  let mintPts = 0;
  if (mint === true) mintPts = established ? -5 : -25;
  add("mint_authority", "Mint authority", mintPts,
    mint === null
      ? "status mint authority tidak tersedia"
      : mint
        ? established
          ? "mint authority dipegang issuer (normal untuk token mapan/regulated)"
          : "mint authority MASIH AKTIF — pemilik bisa mencetak token baru"
        : "mint authority sudah dicabut (tidak bisa cetak token baru)");

  // 4. Freeze authority
  const freeze = authorityPresent(token.freezeAuthority);
  let freezePts = 0;
  if (freeze === true) freezePts = established ? -5 : -12;
  add("freeze_authority", "Freeze authority", freezePts,
    freeze === null
      ? "status freeze authority tidak tersedia"
      : freeze
        ? established
          ? "freeze authority dipegang issuer (normal untuk token mapan/regulated)"
          : "freeze authority MASIH AKTIF — pemilik bisa membekukan akun holder"
        : "freeze authority sudah dicabut");

  // 5. GT score — deduction
  let gtPts = 0;
  if (gt === null) gtPts = -5;
  else if (gt < 40) gtPts = -15;
  else if (gt < 60) gtPts = -8;
  else if (gt < 80) gtPts = -3;
  add("gt_score", "GT Score (CoinGecko)", gtPts,
    gt === null ? "GT Score tidak tersedia" : `GT Score ${gt.toFixed(1)}`);

  // 6. Top-10 holder concentration — deduction
  const top10 = num(d.top10Share);
  let topPts = 0;
  if (top10 === null) topPts = -5;
  else if (established) {
    if (top10 > 0.65) topPts = -10;
    else if (top10 > 0.5) topPts = -5;
  } else {
    if (top10 > 0.5) topPts = -20;
    else if (top10 > 0.35) topPts = -10;
    else if (top10 > 0.2) topPts = -5;
  }
  add("top10_holders", "Konsentrasi top-10 holder", topPts,
    top10 === null
      ? "data top holder tidak tersedia"
      : `top-10 holder menguasai ${fmtPct(top10)} dari supply`);

  // 7. 24h volume — deduction
  const vol = num(d.volume24hUsd ?? pool.volume24hUsd);
  let volPts = 0;
  if (vol === null) volPts = -2;
  else if (vol < 10_000) volPts = -5;
  else if (vol < 100_000) volPts = -2;
  add("volume_24h", "Volume 24 jam", volPts,
    vol === null ? "volume tidak tersedia" : `volume 24j ${fmtUsd(vol)}`);

  // Total + hard rules
  let score = 100 + factors.reduce((s, f) => s + f.points, 0);
  const hardRules = [];
  if (liq !== null && liq < 500) {
    score = Math.min(score, 19);
    hardRules.push("likuiditas di bawah $500 — pool hampir tidak bisa diperdagangkan");
  }
  if (mint === true && !established) {
    score = Math.min(score, 69);
    hardRules.push("mint authority masih aktif pada token baru — tidak bisa AMAN");
  }
  score = Math.max(0, Math.min(100, score));

  const verdict = score >= 70 ? "AMAN" : score >= 40 ? "WASPADA" : "HINDARI";

  const reasons = factors.map(
    (f) => `${f.points <= 0 ? "" : "+"}${f.points} — ${f.label}: ${f.detail}`,
  );
  for (const h of hardRules) reasons.push(`ATURAN KERAS — ${h}`);
  if (established) {
    reasons.push("KONTEKS — token mapan (GT Score >= 70 + likuiditas >= $100rb): otoritas issuer dan konsentrasi holder dinilai lebih lunak.");
  }

  return {
    verdict,
    score,
    established,
    factors,
    reasons,
    hardRules,
    token: {
      address: token.address ?? null,
      name: token.name ?? null,
      symbol: token.symbol ?? null,
    },
    pool: {
      address: pool.address ?? null,
      name: pool.name ?? null,
      liquidityUsd: liq,
      volume24hUsd: vol,
      poolCreatedAt: pool.poolCreatedAt ?? null,
      priceUsd: num(d.priceUsd ?? pool.priceUsd),
      fdvUsd: num(pool.fdvUsd),
      marketCapUsd: num(pool.marketCapUsd),
    },
    attribution: "Data by CoinGecko API",
    scoreNote:
      "Skor dan verdict dihitung oleh Solana Pool Scout (rule-based, deterministik) dari data CoinGecko — bukan field CoinGecko.",
  };
}

export { fmtUsd, fmtPct };
