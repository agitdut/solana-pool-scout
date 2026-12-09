// Shared .env loader (Node stdlib only). Reads .env next to the project
// root, parses KEY=VALUE lines, and sets process.env entries that are not
// already set. Never prints values.
import { readFileSync, writeFileSync, chmodSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const ENV_PATH = join(ROOT, ".env");

export function loadEnv() {
  if (!existsSync(ENV_PATH)) return;
  for (const line of readFileSync(ENV_PATH, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    const key = m[1];
    let val = m[2].trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = val;
  }
}

// Read one env value without ever logging it. Returns "" when missing.
export function envVal(name) {
  return (process.env[name] || "").trim();
}

// Upsert one KEY=VALUE line in .env, preserving every other line and
// keeping the file at mode 600. Used for TELEGRAM_CHAT_ID (filled in
// automatically when the user sends /start) and GROQ_API_KEY (copied
// from the user's existing setup). Never prints the value.
export function setEnvValue(name, value) {
  let lines = [];
  if (existsSync(ENV_PATH)) {
    lines = readFileSync(ENV_PATH, "utf8").split("\n");
  }
  const re = new RegExp(`^\\s*${name}\\s*=`);
  let found = false;
  lines = lines.map((l) => {
    if (re.test(l)) {
      found = true;
      return `${name}=${value}`;
    }
    return l;
  });
  if (!found) lines.push(`${name}=${value}`);
  while (
    lines.length > 1 &&
    lines[lines.length - 1] === "" &&
    lines[lines.length - 2] === ""
  ) {
    lines.pop();
  }
  writeFileSync(ENV_PATH, lines.join("\n"), "utf8");
  chmodSync(ENV_PATH, 0o600);
}
