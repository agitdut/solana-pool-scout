# Submission package — Long Tail Hackathon, AI Agents track

Project: **Solana Pool Scout** — autonomous Telegram agent that screens
new Solana pools and gives data-backed safety verdicts (AMAN / WASPADA /
HINDARI). Built solo, 9 Dec 2026 (inside the 1–15 Dec build window).

## What to submit (Superteam Earn — Long Tail AI Agents)

| Field | Value |
|---|---|
| Track | AI Agents |
| Repo (public) | https://github.com/agitdut/solana-pool-scout |
| Live demo | Telegram bot @olana_pool_scout_bot (send `/start`, then `/cek BONK`, `/brief`, `/watchlist`) — no separate web UI; the agent IS the product |
| Demo video | `docs/demo.mp4` in the repo (75 s, ≤3 min, no voiceover, captions only) — upload to YouTube/Loom/X (public link) and paste the link in the form |
| Description | Autonomous Telegram agent that screens new Solana pools hourly, scores each one against live CoinGecko on-chain data (liquidity, pool age, mint/freeze authority, GT Score, top-10 holder concentration, volume), gives an AMAN / WASPADA / HINDARI verdict with reasons, sends a daily brief at 07:00 WIB, and learns from user feedback (/hasil). Verdicts are deterministic and rule-based; a Groq LLM only narrates the numbers, with a template fallback. |
| Team | Solo — Agit Dut (agitdut / agitdut123@gmail.com) |

## Submission checklist (from the Builder Kit)

- [x] Repo GitHub publik, branch `master`, commit terbaru Hari 3
- [x] Video demo ≤3 menit, tanpa voiceover (75 s, `docs/demo.mp4`)
- [x] README lengkap: setup, `.env.example` (tanpa key asli),
  "How CoinGecko API is used", "How Solana is used", 2–4
  screenshot/GIF, atribusi "Data by CoinGecko API"
- [x] `.env` tidak pernah di-commit (git-ignored, mode 600); tidak ada
  key/token di file yang ter-track (diperiksa sebelum tiap commit)
- [x] Atribusi "Data by CoinGecko API" di README, di pesan bot, dan di
  video demo
- [x] Skor/verdict dinyatakan sebagai hasil hitungan agen (rule-based),
  bukan field CoinGecko — tertulis di README, CLI, dan pesan bot
- [x] Proyek dibangun selama hackathon (9 Dec 2026, di dalam jendela
  1–15 Des); bukan reskin recipe Builder Kit (bentuknya agen otonom:
  jadwal + chat + memori verdict + feedback loop, bukan dashboard
  screener)
- [x] **Form Superteam Earn — SUBMITTED 9 Des 2026 ~20:27 WIB** (sebagai @agitdut, via device browser). Video demo di-upload ke YouTube Unlisted: https://youtu.be/RcNqfM_9G8A (75 dtk, badge "Tidak publik", terverifikasi bisa diputar). Konfirmasi situs: "Submission Received!", tombol berubah jadi "Edit Submission", jumlah submission 332 → 334. Nilai terverifikasi via Edit Submission (repo, video, pitch, peran CoinGecko, penggunaan Solana, tim solo, link bot https://t.me/olana_pool_scout_bot). Tidak ada nomor ID submission / email konfirmasi dari situs. Pemenang diumumkan 22 Des 2026.

## How to submit (for the user)

1. (Opsional tapi disarankan) Upload `docs/demo.mp4` ke YouTube
   (Unlisted) atau Loom, salin link publiknya.
2. Buka listing Long Tail — AI Agents di Superteam Earn, klik submit.
3. Isi: repo URL, link video demo, deskripsi singkat (lihat tabel),
   track AI Agents.
4. Kirim sebelum **16 Des 2026 06:59 WIB** (15 Des 23:59 UTC).
5. Simpan bukti konfirmasi (screenshot halaman "submitted" / email).

## Judging criteria — where the project stands

- **Usefulness** — trader Solana yang takut rug/honeypot; workflow
  nyata (audit token harian) yang diotomasi.
- **CoinGecko data at work** — data adalah inti produk; memakai
  endpoint eksklusif Analyst (megafilter, top holders, top traders)
  plus `/search` + `/coins` untuk resolusi simbol.
- **Execution** — end-to-end dan bisa dijalankan dari README
  (zero-dependency Node 22; CLI + bot teruji live, 21 verdict
  tersimpan saat submit).
- **Solana integration** — 100% data on-chain Solana (pool, mint
  address, authorities, holder, trader, OHLCV); tanpa transaksi.
- **Design/demo** — bot Telegram sebagai UX; video 75 detik
  menunjukkan loop agen, bukan tabel skor.
