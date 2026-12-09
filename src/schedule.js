// Daily-brief scheduling (Day 3). Pure time math, no side effects —
// safe to import in tests without starting the bot.
//
// The brief goes out at 07:00 WIB (Asia/Jakarta, UTC+7) = 00:00 UTC.
const BRIEF_HOUR_UTC = 0;
const BRIEF_MINUTE_UTC = 0;

// Milliseconds from `now` until the next 07:00 WIB (00:00 UTC).
// At exactly 07:00 WIB it returns 24h (the next day's brief).
export function msUntilDailyBrief(now = new Date()) {
  const next = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
      BRIEF_HOUR_UTC,
      BRIEF_MINUTE_UTC,
      0,
      0,
    ),
  );
  if (next.getTime() <= now.getTime()) next.setUTCDate(next.getUTCDate() + 1);
  return next.getTime() - now.getTime();
}
