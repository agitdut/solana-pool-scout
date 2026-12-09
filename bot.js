#!/usr/bin/env node
// Solana Pool Scout — bot entry point (Day 2: agent loop).
//   node bot.js
// Runs the hourly scan cycle (new pools -> score -> record -> alert)
// and the Telegram polling loop at the same time.
// Data by CoinGecko API. Scores/verdicts are computed by this agent
// (rule-based, deterministic) — not CoinGecko fields.
import { loadEnv, envVal } from "./src/env.js";
import { runScanCycle, runBot } from "./src/agent.js";

loadEnv();

const SCAN_INTERVAL_MS = 60 * 60 * 1000; // 1 hour

function failFast() {
  const missing = [];
  if (!envVal("COINGECKO_API_KEY")) missing.push("COINGECKO_API_KEY");
  if (!envVal("TELEGRAM_BOT_TOKEN")) missing.push("TELEGRAM_BOT_TOKEN");
  if (missing.length) {
    console.error(`Missing env: ${missing.join(", ")} (see .env.example)`);
    process.exit(1);
  }
}

failFast();

let stopping = false;
async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  console.log(`[bot] ${signal} received — shutting down...`);
  process.exit(0);
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

console.log("[bot] Solana Pool Scout starting (Day 2 agent loop)");
console.log("[bot] scan interval: 1 hour; Telegram polling: on");

(async () => {
  // One scan at start, then hourly.
  try {
    const fresh = await runScanCycle();
    console.log(`[bot] initial scan: ${fresh.length} new verdict(s)`);
  } catch (e) {
    console.error(`[bot] initial scan failed: ${e.message}`);
  }
  const timer = setInterval(async () => {
    try {
      const fresh = await runScanCycle();
      console.log(`[bot] hourly scan: ${fresh.length} new verdict(s)`);
    } catch (e) {
      console.error(`[bot] hourly scan failed: ${e.message}`);
    }
  }, SCAN_INTERVAL_MS);
  timer.unref?.();

  // Telegram polling loop (runs until SIGINT/SIGTERM).
  await runBot();
})();
