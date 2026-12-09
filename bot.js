#!/usr/bin/env node
// Solana Pool Scout — bot entry point (Day 2: agent loop).
//   node bot.js
// Runs the hourly scan cycle (new pools -> score -> record -> alert)
// and the Telegram polling loop at the same time.
// Data by CoinGecko API. Scores/verdicts are computed by this agent
// (rule-based, deterministic) — not CoinGecko fields.
import { loadEnv, envVal } from "./src/env.js";
import { runScanCycle, runBot, sendDailyBrief } from "./src/agent.js";
import { msUntilDailyBrief } from "./src/schedule.js";

loadEnv();

const SCAN_INTERVAL_MS = 60 * 60 * 1000; // 1 hour
const BRIEF_INTERVAL_MS = 24 * 60 * 60 * 1000; // 1 day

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
console.log("[bot] daily brief: 07:00 WIB to registered chats");

// Manual one-off: `node bot.js --send-brief-now` sends the daily brief
// once and exits (used to test the brief channel without waiting for
// 07:00 WIB). No other work is done in this mode.
if (process.argv.includes("--send-brief-now")) {
  const sent = await sendDailyBrief();
  console.log(`[bot] brief sent to ${sent} chat(s)`);
  process.exit(0);
}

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

  // Daily brief: fire at the next 07:00 WIB, then every 24 hours.
  const briefDelay = msUntilDailyBrief();
  const briefDate = new Date(Date.now() + briefDelay);
  console.log(`[bot] next daily brief: ${briefDate.toISOString()} (07:00 WIB)`);
  const briefTimer = setTimeout(() => {
    const daily = setInterval(async () => {
      try {
        const sent = await sendDailyBrief();
        console.log(`[bot] daily brief sent to ${sent} chat(s)`);
      } catch (e) {
        console.error(`[bot] daily brief failed: ${e.message}`);
      }
    }, BRIEF_INTERVAL_MS);
    daily.unref?.();
    sendDailyBrief()
      .then((sent) => console.log(`[bot] daily brief sent to ${sent} chat(s)`))
      .catch((e) => console.error(`[bot] daily brief failed: ${e.message}`));
  }, briefDelay);
  briefTimer.unref?.();

  // Telegram polling loop (runs until SIGINT/SIGTERM).
  await runBot();
})();
