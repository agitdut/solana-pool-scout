# Test results — Day 3 (9 Dec 2026)

Daily brief + feedback loop + README + screenshots + demo video.

## 1. Daily brief scheduler (`src/schedule.js`)

`msUntilDailyBrief()` — pure function, tested against 4 cases (all OK):

| Now (UTC) | Now (WIB) | Fires in | Fires at (UTC) |
|---|---|---|---|
| 2026-12-09 11:30 | 18:30 | 12.50 h | 2026-12-10 00:00 (= 07:00 WIB) |
| 2026-12-09 23:30 | 06:30 | 0.50 h | 2026-12-10 00:00 (= 07:00 WIB) |
| 2026-12-10 00:00 | 07:00 | 24.00 h | 2026-12-11 00:00 (next day) |
| 2026-12-10 00:00:01 | 07:00:01 | 24.00 h | 2026-12-11 00:00 (next day) |

`bot.js` schedules the first brief at the next 07:00 WIB, then every
24 h (`setInterval`). Manual trigger: `node bot.js --send-brief-now`
sends one brief and exits (used for the live test below).

## 2. Feedback loop (`/hasil`)

In-memory test (synthetic state, no disk writes):
- `recordFeedback(poolA, "benar")` → `{outcome: "benar", at: ...}`.
- `recordFeedback(poolB, "salah")` → `{outcome: "salah", at: ...}`.
- Unknown pool → `null`; invalid outcome (`"maybe"`) → `null`.
- `feedbackSummary()` → `{benar: 1, salah: 1, total: 2}`.
- `buildBriefText()` without feedback ends with "Belum ada feedback —
  tandai hasil verdict dengan /hasil <alamat> <benar|salah>."; with
  feedback it shows "Feedback user: 1 benar / 1 salah dari 2 verdict
  yang ditandai."

End-to-end in-process test (real state file, snapshot → test → restore):
- `/hasil BONK benar` → "Dicatat: Bonk verdict AMAN (82/100) — hasilnya
  benar. Terima kasih, feedback ini dipakai untuk mengukur akurasi verdict."
- `/brief` right after → includes "Feedback user: 1 benar / 0 salah
  dari 1 verdict yang ditandai." (brief counts at the time: 10 verdict
  tersimpan — AMAN 1, WASPADA 3, HINDARI 6; top: MoonGoat 0, Trending 0,
  Suits 20).
- `/hasil ZZZQQQ benar` → "Simbol ZZZQQQ tidak ditemukan atau tidak
  punya alamat Solana di CoinGecko." (no hallucination).
- `/hasil BONK maybe` → usage text. `/hasil` (no args) → usage text.
- State restored after the test: 0 feedback entries left (verified).

## 3. Live brief trigger

`node bot.js --send-brief-now` (9 Dec 18:38 WIB): 1 brief sent to the
registered chat. `lastBriefAt` updated in `state/verdicts.json` to
2026-12-09T11:38:01Z. The brief channel works live.

## 4. Screenshots (all real)

- `docs/screenshots/telegram-brief.png` — real Telegram screenshot
  sent by the user (9 Dec, /brief + /cek BONK).
- `docs/screenshots/cli-cek-bonk.png` — PIL render of verbatim live
  output of `node cli.js DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`
  (BONK → AMAN 82).
- `docs/screenshots/cli-scan.png` — PIL render of verbatim live output
  of `node cli.js scan --limit 3` (COUGAR WASPADA 60, MAGTOOSO HINDARI
  30, laptop HINDARI 30).

## 5. Demo video

`docs/demo.mp4` — Remotion (`demo-video/`, 1280×720, 30 fps, h264).
75.0 s, 954 KB, no voiceover, captions only. 5 scenes: title → agent
loop (Scan/Gather/Score/Alert) → Telegram chat (real messages: /cek
BONK AMAN 82, /brief 10 verdicts, /hasil BONK benar) → BONK scoring
breakdown (real factor numbers) → end card (repo URL). Frames verified
at 4 s / 15 s / 35 s / 55 s / 70 s. No music (none available locally;
captions carry it).

## 6. Bot restart (Day 3 code live)

Bot was stopped during testing (to avoid two pollers). Restarted with
`nohup node bot.js` with the Day 3 code; log shows "daily brief:
07:00 WIB to registered chats" and "next daily brief:
2026-12-10T00:00:00.000Z (07:00 WIB)". Initial scan after restart
added 5 new verdicts (21 total). Chat id still registered; state
intact.
