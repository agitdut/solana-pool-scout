// Agent orchestrator: hourly scan cycle + Telegram command handling.
// The verdict is always rule-based (scorePool); the LLM only narrates
// numbers that already exist in the verdict object.
import { gather, isSolanaAddress, resolveSymbol, scanNewPools } from "./scout.js";
import { scorePool, fmtUsd, fmtPct } from "./score.js";
import {
  addChatId,
  feedbackSummary,
  getChatIds,
  getVerdict,
  hasVerdict,
  listVerdicts,
  loadState,
  recordFeedback,
  recordVerdict,
  saveState,
} from "./state.js";
import { answerWhy, narrateVerdict } from "./llm.js";
import { getUpdates, sendMessage } from "./telegram.js";
import { setEnvValue } from "./env.js";

const SCAN_LIMIT = 5;
const MAX_ALERTS_PER_CYCLE = 5;

function verdictLine(v) {
  const t = v.token || {};
  const p = v.pool || {};
  const name = t.name || t.symbol || "Unknown token";
  return `${v.verdict} ${v.score}/100 — ${name}${t.symbol ? ` (${t.symbol})` : ""} — likuiditas ${fmtUsd(p.liquidityUsd)}, vol 24j ${fmtUsd(p.volume24hUsd)}`;
}

// One scan cycle: newest pools -> skip already-scored -> gather -> score
// -> record -> alert registered chats about new verdicts. Returns the
// list of newly scored verdict entries (full scorePool objects).
export async function runScanCycle() {
  const state = loadState();
  const fresh = await scanNewPools({ limit: SCAN_LIMIT });
  const freshVerdicts = [];
  for (const { pool, baseMint } of fresh) {
    const poolAddr = pool.address;
    if (poolAddr && hasVerdict(state, poolAddr)) continue;
    let data;
    try {
      data = await gather(baseMint);
    } catch (e) {
      console.error(`[scan] gather ${baseMint} failed: ${e.message}`);
      continue;
    }
    const v = scorePool(data);
    const entry = {
      tokenAddress: data.token.address,
      tokenName: data.token.name,
      tokenSymbol: data.token.symbol,
      poolAddress: poolAddr || data.pool?.address || baseMint,
      verdict: v.verdict,
      score: v.score,
      reasons: v.reasons,
      liquidityUsd: data.liquidityUsd,
      volume24hUsd: data.volume24hUsd,
      priceUsd: data.priceUsd,
      top10Share: data.top10Share,
      fetchedAt: data.fetchedAt,
      source: "scan",
    };
    recordVerdict(state, entry);
    freshVerdicts.push({ ...v, entry });
  }
  state.lastScanAt = new Date().toISOString();
  saveState(state);

  // Alert registered chats about the new verdicts (HINDARI/WASPADA first,
  // then AMAN). Never spam: at most MAX_ALERTS_PER_CYCLE per cycle.
  const chatIds = getChatIds(state);
  if (chatIds.length && freshVerdicts.length) {
    const sorted = [...freshVerdicts].sort((a, b) => a.score - b.score);
    for (const item of sorted.slice(0, MAX_ALERTS_PER_CYCLE)) {
      const { text } = await narrateVerdict(item);
      const msg = [
        `Pool baru Solana — ${verdictLine(item)}`,
        "",
        text,
        "",
        "Data by CoinGecko API.",
      ].join("\n");
      for (const chatId of chatIds) {
        try {
          await sendMessage(chatId, msg);
        } catch (e) {
          console.error(`[scan] send to chat ${chatId} failed: ${e.message}`);
        }
      }
    }
  }
  return freshVerdicts;
}

function helpText() {
  return [
    "Solana Pool Scout — agen yang menyaring pool Solana baru dan memberi verdict keamanan dari data CoinGecko.",
    "",
    "Perintah:",
    "/cek <simbol-atau-alamat> — verdict satu token/pool (contoh: /cek BONK atau /cek DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263)",
    "/watchlist — verdict tersimpan, terbaru dulu",
    "/brief — brief singkat dari verdict terbaru",
    "/kenapa <alamat-token-atau-pool> — kenapa verdict itu?",
    "/hasil <simbol-atau-alamat> <benar|salah> — tandai apakah verdict itu terbukti benar (feedback loop)",
    "",
    "Brief harian otomatis dikirim tiap pagi 07:00 WIB ke chat terdaftar.",
    "",
    "Verdict: AMAN / WASPADA / HINDARI (skor rule-based 0–100). Data by CoinGecko API.",
  ].join("\n");
}

function fmtTop10(v) {
  return v != null ? fmtPct(v) : "n/a";
}

// Build the daily-brief text from state (shared by /brief and the
// automatic daily brief). Pure: takes a state object, returns text.
export function buildBriefText(state) {
  const items = listVerdicts(state, 10);
  if (!items.length) return "Belum ada verdict tersimpan. Bot menilai pool baru tiap jam — atau coba /cek <alamat>.";
  const counts = { AMAN: 0, WASPADA: 0, HINDARI: 0 };
  for (const e of items) counts[e.verdict] = (counts[e.verdict] || 0) + 1;
  const lines = [
    `Brief Solana Pool Scout — ${items.length} verdict tersimpan: AMAN ${counts.AMAN}, WASPADA ${counts.WASPADA}, HINDARI ${counts.HINDARI}.`,
    "",
    "Paling menonjol:",
  ];
  const top = [...items].sort((a, b) => a.score - b.score).slice(0, 3);
  for (const e of top) {
    const name = e.tokenName || e.tokenSymbol || "Unknown token";
    lines.push(`- ${e.verdict} ${e.score}/100 — ${name}${e.tokenSymbol ? ` (${e.tokenSymbol})` : ""} — likuiditas ${fmtUsd(e.liquidityUsd)}`);
  }
  const fb = feedbackSummary(state);
  if (fb.total > 0) {
    lines.push("", `Feedback user: ${fb.benar} benar / ${fb.salah} salah dari ${fb.total} verdict yang ditandai.`);
  } else {
    lines.push("", "Belum ada feedback — tandai hasil verdict dengan /hasil <alamat> <benar|salah>.");
  }
  lines.push("", "Data by CoinGecko API.");
  return lines.join("\n");
}

// Send the daily brief to every registered chat (Day 3). Updates
// lastBriefAt. Returns the number of chats it was sent to.
export async function sendDailyBrief() {
  const state = loadState();
  const text = buildBriefText(state);
  const chatIds = getChatIds(state);
  let sent = 0;
  for (const chatId of chatIds) {
    try {
      await sendMessage(chatId, text);
      sent += 1;
    } catch (e) {
      console.error(`[brief] send to chat ${chatId} failed: ${e.message}`);
    }
  }
  state.lastBriefAt = new Date().toISOString();
  saveState(state);
  return sent;
}

// Handle one incoming Telegram text message. Returns the reply text
// (also sent). Pure command routing + data calls; no secrets in replies.
export async function handleCommand(text, chatId) {
  const state = loadState();
  const raw = String(text || "").trim();
  const [cmd, ...rest] = raw.split(/\s+/);
  const arg = rest.join(" ").trim();

  if (cmd === "/start") {
    const isNew = addChatId(state, chatId);
    saveState(state);
    if (isNew) {
      // Persist the chat id for the hourly alerts (best-effort).
      try {
        setEnvValue("TELEGRAM_CHAT_ID", String(chatId));
      } catch (e) {
        console.error(`[bot] setEnvValue TELEGRAM_CHAT_ID failed: ${e.message}`);
      }
    }
    return [
      "Halo! Saya Solana Pool Scout. Saya menyaring pool Solana baru tiap jam dan memberi verdict keamanan (AMAN / WASPADA / HINDARI) dari data CoinGecko.",
      "",
      helpText(),
    ].join("\n");
  }

  if (cmd === "/help") return helpText();

  if (cmd === "/cek") {
    if (!arg) return "Pakai: /cek <simbol-atau-alamat> — contoh: /cek BONK atau /cek DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
    // Resolve the input to a mint/pool address: a Solana address is used
    // as-is; anything else is treated as a token symbol (e.g. BONK) and
    // resolved via CoinGecko search + coin platforms.
    let address = arg;
    let resolvedFrom = null;
    if (!isSolanaAddress(arg)) {
      let mint = null;
      try {
        mint = await resolveSymbol(arg);
      } catch (e) {
        return `Tidak bisa mencari simbol ${arg}: ${e.message}\nCoba alamat token (mint) atau pool Solana, contoh: /cek DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`;
      }
      if (!mint) {
        return `Simbol ${arg} tidak ditemukan atau tidak punya alamat Solana di CoinGecko.\nCoba alamat token (mint) atau pool Solana, contoh: /cek DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`;
      }
      resolvedFrom = arg.toUpperCase();
      address = mint;
    }
    let data;
    try {
      data = await gather(address);
    } catch (e) {
      return `Tidak bisa menilai alamat itu: ${e.message}\nCoba alamat token (mint) atau pool Solana yang terdaftar di CoinGecko.`;
    }
    const v = scorePool(data);
    const entry = {
      tokenAddress: data.token.address,
      tokenName: data.token.name,
      tokenSymbol: data.token.symbol,
      poolAddress: data.pool?.address || address,
      verdict: v.verdict,
      score: v.score,
      reasons: v.reasons,
      liquidityUsd: data.liquidityUsd,
      volume24hUsd: data.volume24hUsd,
      priceUsd: data.priceUsd,
      top10Share: data.top10Share,
      fetchedAt: data.fetchedAt,
      source: "cek",
    };
    recordVerdict(state, entry);
    saveState(state);
    const { text } = await narrateVerdict({
      ...v,
      top10Share: data.top10Share,
      traders: data.traders,
      price: data.price,
      fetchedAt: data.fetchedAt,
    });
    const head = resolvedFrom
      ? `${resolvedFrom} → ${address}\n${verdictLine(v)}`
      : verdictLine(v);
    return [head, "", text].join("\n");
  }

  if (cmd === "/kenapa") {
    if (!arg) return "Pakai: /kenapa <alamat-token-atau-pool>";
    const state2 = loadState();
    // Look up by pool address first, then by token address.
    let entry = getVerdict(state2, arg);
    if (!entry) {
      entry = Object.values(state2.verdicts).find(
        (e) => e.tokenAddress === arg,
      ) || null;
    }
    if (!entry) {
      return "Belum ada verdict tersimpan untuk alamat itu. Coba /cek <alamat> dulu.";
    }
    return answerWhy(entry);
  }

  if (cmd === "/watchlist") {
    const items = listVerdicts(state, 10);
    if (!items.length) return "Belum ada verdict tersimpan. Bot menilai pool baru tiap jam — atau coba /cek <alamat>.";
    const lines = ["Verdict tersimpan (terbaru dulu):", ""];
    for (const e of items) {
      const name = e.tokenName || e.tokenSymbol || "Unknown token";
      lines.push(`- ${e.verdict} ${e.score}/100 — ${name}${e.tokenSymbol ? ` (${e.tokenSymbol})` : ""} — likuiditas ${fmtUsd(e.liquidityUsd)}, top-10 ${fmtTop10(e.top10Share)}`);
    }
    lines.push("", "Data by CoinGecko API.");
    return lines.join("\n");
  }

  if (cmd === "/brief") {
    return buildBriefText(state);
  }

  if (cmd === "/hasil") {
    // /hasil <simbol-atau-alamat> <benar|salah>
    const parts = arg.split(/\s+/).filter(Boolean);
    const outcome = (parts[parts.length - 1] || "").toLowerCase();
    const target = parts.slice(0, -1).join(" ").trim();
    if (!target || (outcome !== "benar" && outcome !== "salah")) {
      return "Pakai: /hasil <simbol-atau-alamat> <benar|salah> — contoh: /hasil BONK benar";
    }
    // Resolve target to a pool address (same as /cek): Solana address
    // as-is, otherwise a symbol via CoinGecko search.
    let address = target;
    if (!isSolanaAddress(target)) {
      let mint = null;
      try {
        mint = await resolveSymbol(target);
      } catch (e) {
        return `Tidak bisa mencari simbol ${target}: ${e.message}`;
      }
      if (!mint) return `Simbol ${target} tidak ditemukan atau tidak punya alamat Solana di CoinGecko.`;
      address = mint;
    }
    // Look up the stored verdict by pool address, then token address.
    let entry = getVerdict(state, address);
    if (!entry) {
      entry = Object.values(state.verdicts).find(
        (e) => e.tokenAddress === address,
      ) || null;
    }
    if (!entry) {
      return "Belum ada verdict tersimpan untuk alamat itu. Coba /cek <alamat> dulu, lalu tandai hasilnya.";
    }
    const updated = recordFeedback(state, entry.poolAddress, outcome);
    if (!updated) return "Gagal mencatat feedback — coba lagi.";
    saveState(state);
    const name = entry.tokenName || entry.tokenSymbol || "Token ini";
    return `Dicatat: ${name} verdict ${entry.verdict} (${entry.score}/100) — hasilnya ${outcome}. Terima kasih, feedback ini dipakai untuk mengukur akurasi verdict.`;
  }

  return helpText();
}

// Telegram long-polling loop. Runs until aborted (SIGINT/SIGTERM in bot.js).
export async function runBot({ onMessage } = {}) {
  let offset = 0;
  console.log("[bot] polling Telegram for updates...");
  for (;;) {
    let updates;
    try {
      updates = await getUpdates(offset, 25);
    } catch (e) {
      console.error(`[bot] getUpdates failed: ${e.message} — retrying in 5s`);
      await new Promise((r) => setTimeout(r, 5000));
      continue;
    }
    for (const u of updates || []) {
      offset = u.update_id + 1;
      const msg = u.message;
      if (!msg || typeof msg.text !== "string") continue;
      const chatId = msg.chat?.id;
      if (!chatId) continue;
      try {
        const reply = await handleCommand(msg.text, chatId);
        if (reply) await sendMessage(chatId, reply);
        if (onMessage) onMessage({ chatId, text: msg.text, reply });
      } catch (e) {
        console.error(`[bot] handle message failed: ${e.message}`);
        try {
          await sendMessage(chatId, "Maaf, ada yang gagal saat memproses pesan itu. Coba lagi atau pakai /help.");
        } catch {}
      }
    }
  }
}
