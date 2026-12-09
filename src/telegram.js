// Telegram Bot API client (Node stdlib fetch only).
// The bot token comes from env (TELEGRAM_BOT_TOKEN) and is never logged.
const API_BASE = "https://api.telegram.org";

function token() {
  const t = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  if (!t) throw new Error("TELEGRAM_BOT_TOKEN is not set (see .env.example)");
  return t;
}

export async function api(method, params = {}) {
  const res = await fetch(`${API_BASE}/bot${token()}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    throw new Error(
      `Telegram ${method} failed (${res.status}): ${(data.description || "").slice(0, 200)}`,
    );
  }
  return data.result;
}

export function getMe() {
  return api("getMe");
}

// Long-polling. Returns the array of updates (may be empty on timeout).
export async function getUpdates(offset, timeout = 25) {
  const params = { timeout };
  if (offset) params.offset = offset;
  return api("getUpdates", params);
}

// Plain-text messages only (no parse_mode — avoids Markdown injection
// from token names or LLM output). Telegram caps a message at 4096 chars.
export async function sendMessage(chatId, text) {
  const safe = String(text ?? "").slice(0, 4000);
  return api("sendMessage", { chat_id: chatId, text: safe });
}
