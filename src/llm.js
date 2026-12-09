// LLM narration (Groq, free) with strict grounding + deterministic
// template fallback.
//
// The verdict itself is ALWAYS rule-based (scorePool). The LLM only
// turns the numbers into a short Indonesian Telegram narrative. It may
// only use numbers that appear in the verdict object — it must never
// change the verdict and never invent a number. Any failure (no key,
// network, non-200, empty content) falls back to a deterministic
// template built from v.reasons, with no LLM call at all.
//
// The Groq key is read from env (GROQ_API_KEY) and is never logged or
// written anywhere except .env.
import { fmtPct, fmtUsd } from "./score.js";

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_MODEL = "openai/gpt-oss-120b";

function groqKey() {
  return (process.env.GROQ_API_KEY || "").trim();
}

function fmtPrice(v) {
  if (v === null || v === undefined) return "n/a";
  const n = Number(v);
  if (!Number.isFinite(n)) return "n/a";
  if (n >= 1) return `$${n.toFixed(4)}`;
  return `$${n.toPrecision(3)}`;
}

// Deterministic narrative from the verdict reasons (no LLM).
export function templateNarrative(v) {
  const t = v.token || {};
  const p = v.pool || {};
  const name = t.name || t.symbol || "Token ini";
  const lines = [];
  lines.push(`Verdict: ${v.verdict} (skor ${v.score}/100) — ${name}${t.symbol ? ` (${t.symbol})` : ""}.`);
  const facts = [];
  if (p.liquidityUsd != null) facts.push(`likuiditas ${fmtUsd(p.liquidityUsd)}`);
  if (p.volume24hUsd != null) facts.push(`volume 24j ${fmtUsd(p.volume24hUsd)}`);
  if (p.priceUsd != null) facts.push(`harga ${fmtPrice(p.priceUsd)}`);
  if (facts.length) lines.push(`Angka kunci: ${facts.join(", ")}.`);
  const top = (v.reasons || []).slice(0, 3);
  for (const r of top) lines.push(`- ${r}`);
  lines.push("Data by CoinGecko API. Skor/verdict dihitung rule-based oleh Solana Pool Scout.");
  return lines.join("\n");
}

async function groqChat(messages, timeoutMs = 20000) {
  const key = groqKey();
  if (!key) throw new Error("GROQ_API_KEY is not set");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(GROQ_URL, {
      method: "POST",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        temperature: 0.2,
        max_tokens: 400,
        messages,
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Groq ${res.status}: ${body.slice(0, 200)}`);
    }
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content?.trim() || "";
    if (!text) throw new Error("Groq returned empty content");
    return text;
  } finally {
    clearTimeout(timer);
  }
}

// Narrative for one verdict. Returns { text, via: "groq" | "template" }.
export async function narrateVerdict(v) {
  const t = v.token || {};
  const p = v.pool || {};
  const facts = [
    `Token: ${t.name || "?" } (${t.symbol || "?"}) — alamat ${t.address || "?"}`,
    `Verdict (rule-based, JANGAN diubah): ${v.verdict}, skor ${v.score}/100`,
    `Likuiditas: ${p.liquidityUsd != null ? fmtUsd(p.liquidityUsd) : "n/a"}`,
    `Volume 24j: ${p.volume24hUsd != null ? fmtUsd(p.volume24hUsd) : "n/a"}`,
    `Harga: ${p.priceUsd != null ? fmtPrice(p.priceUsd) : "n/a"}`,
    `Top-10 holder: ${v.top10Share != null ? fmtPct(v.top10Share) : "n/a"}`,
    `Pool: ${p.address || "n/a"}, dibuat: ${p.poolCreatedAt || "n/a"}`,
    `Alasan (angka dari CoinGecko API):`,
    ...(v.reasons || []).map((r) => `  - ${r}`),
  ].join("\n");

  const system =
    "Kamu menulis narasi singkat berbahasa Indonesia untuk pesan Telegram " +
    "tentang verdict keamanan sebuah token Solana. Aturan keras: " +
    "(1) JANGAN ubah verdict dan skor yang diberikan. " +
    "(2) Hanya pakai angka yang ada di data di bawah — JANGAN karang angka, harga, atau alasan baru. " +
    "(3) Bila sebuah data tidak ada (n/a), jangan sebutkan seolah-olah ada. " +
    "(4) 2-4 kalimat + satu baris verdict di awal. " +
    "(5) Jangan memberi saran beli/jual; ini verdict keamanan, bukan ajakan investasi.";
  const user = `Tulis narasi untuk verdict berikut:\n${facts}`;

  try {
    const text = await groqChat([
      { role: "system", content: system },
      { role: "user", content: user },
    ]);
    return { text, via: "groq" };
  } catch {
    return { text: templateNarrative(v), via: "template" };
  }
}

// Answer "kenapa HINDARI?" from a stored verdict entry.
// Never invents: if there is no stored data, it says so honestly.
export function answerWhy(entry) {
  if (!entry) {
    return "Belum ada verdict tersimpan untuk token/pool itu. Coba /cek <alamat> dulu.";
  }
  const t = entry.tokenName || entry.tokenSymbol || "Token ini";
  const lines = [];
  lines.push(`Kenapa ${t} verdict ${entry.verdict} (skor ${entry.score}/100)?`);
  for (const r of entry.reasons || []) lines.push(`- ${r}`);
  if (entry.liquidityUsd != null) lines.push(`Likuiditas: ${fmtUsd(entry.liquidityUsd)}.`);
  if (entry.top10Share != null) lines.push(`Top-10 holder: ${fmtPct(entry.top10Share)} dari supply.`);
  lines.push("Data by CoinGecko API. Skor/verdict dihitung rule-based oleh Solana Pool Scout.");
  return lines.join("\n");
}
