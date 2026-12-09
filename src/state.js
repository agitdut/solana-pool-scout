// Verdict memory: local JSON state (git-ignored, no external database).
// The agent remembers every pool it scored so it never re-scores the same
// pool, can answer "kenapa HINDARI?" from stored reasons, and Day 3 can
// run a feedback loop over the history.
//
// Shape:
// {
//   version: 1,
//   verdicts: { [poolAddress]: {
//     tokenAddress, tokenName, tokenSymbol, poolAddress,
//     verdict, score, reasons, liquidityUsd, volume24hUsd, priceUsd,
//     top10Share, fetchedAt, source } },
//   watchlist: [poolAddress, ...],
//   chatIds: [number, ...],
//   lastScanAt: string|null,
//   lastBriefAt: string|null,
// }
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const STATE_DIR = join(ROOT, "state");
const STATE_PATH = join(STATE_DIR, "verdicts.json");

function emptyState() {
  return {
    version: 1,
    verdicts: {},
    watchlist: [],
    chatIds: [],
    lastScanAt: null,
    lastBriefAt: null,
  };
}

export function loadState() {
  if (!existsSync(STATE_PATH)) return emptyState();
  try {
    const parsed = JSON.parse(readFileSync(STATE_PATH, "utf8"));
    if (!parsed || typeof parsed !== "object") return emptyState();
    return {
      ...emptyState(),
      ...parsed,
      verdicts: parsed.verdicts && typeof parsed.verdicts === "object" ? parsed.verdicts : {},
      watchlist: Array.isArray(parsed.watchlist) ? parsed.watchlist : [],
      chatIds: Array.isArray(parsed.chatIds) ? parsed.chatIds : [],
    };
  } catch {
    return emptyState();
  }
}

// Atomic write: temp file + rename, so a crash never leaves a half file.
export function saveState(state) {
  mkdirSync(STATE_DIR, { recursive: true });
  const tmp = `${STATE_PATH}.tmp-${process.pid}`;
  writeFileSync(tmp, JSON.stringify(state, null, 2), "utf8");
  renameSync(tmp, STATE_PATH);
  return state;
}

export function recordVerdict(state, entry) {
  const key = entry.poolAddress;
  if (!key) return state;
  state.verdicts[key] = {
    tokenAddress: entry.tokenAddress ?? null,
    tokenName: entry.tokenName ?? null,
    tokenSymbol: entry.tokenSymbol ?? null,
    poolAddress: key,
    verdict: entry.verdict,
    score: entry.score,
    reasons: Array.isArray(entry.reasons) ? entry.reasons : [],
    liquidityUsd: entry.liquidityUsd ?? null,
    volume24hUsd: entry.volume24hUsd ?? null,
    priceUsd: entry.priceUsd ?? null,
    top10Share: entry.top10Share ?? null,
    fetchedAt: entry.fetchedAt || new Date().toISOString(),
    source: entry.source || "scan",
  };
  return state;
}

export function hasVerdict(state, poolAddress) {
  return Boolean(poolAddress && state.verdicts[poolAddress]);
}

export function getVerdict(state, poolAddress) {
  return (poolAddress && state.verdicts[poolAddress]) || null;
}

// Newest first.
export function listVerdicts(state, limit = 10) {
  return Object.values(state.verdicts)
    .sort((a, b) => Date.parse(b.fetchedAt || 0) - Date.parse(a.fetchedAt || 0))
    .slice(0, limit);
}

export function addChatId(state, id) {
  const n = Number(id);
  if (!Number.isFinite(n)) return false;
  if (!state.chatIds.includes(n)) state.chatIds.push(n);
  return true;
}

export function getChatIds(state) {
  return [...state.chatIds];
}

// Feedback loop (Day 3): the user marks whether a stored verdict turned
// out right. Stored on the verdict entry; never changes the score
// automatically — it only measures accuracy, so thresholds can be tuned
// manually with real evidence. outcome must be "benar" or "salah".
export function recordFeedback(state, poolAddress, outcome) {
  const entry = poolAddress && state.verdicts[poolAddress];
  if (!entry) return null;
  if (outcome !== "benar" && outcome !== "salah") return null;
  entry.feedback = { outcome, at: new Date().toISOString() };
  return entry;
}

export function feedbackSummary(state) {
  let benar = 0;
  let salah = 0;
  for (const e of Object.values(state.verdicts)) {
    if (e.feedback?.outcome === "benar") benar += 1;
    else if (e.feedback?.outcome === "salah") salah += 1;
  }
  return { benar, salah, total: benar + salah };
}
