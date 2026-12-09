import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";

// Solana Pool Scout — demo video (75s, 1280x720, 30fps).
// No voiceover: captions on screen. Every number is real data from the
// live bot/CLI (9 Dec 2026): BONK AMAN 82, brief counts AMAN 1 / WASPADA 3
// / HINDARI 6, top verdicts MoonGoat 0 / Trending 0 / Suits 20.

const BG = "#0d1117";
const PANEL = "#161b22";
const INK = "#e6edf3";
const DIM = "#8b949e";
const GREEN = "#3fb950";
const AMBER = "#d29922";
const RED = "#f85149";
const BLUE = "#79c0ff";
const FONT = "Arial, Helvetica, sans-serif";

function fade(frame: number, start: number, dur = 15) {
  return interpolate(frame, [start, start + dur], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
}

function rise(frame: number, start: number) {
  return interpolate(frame, [start, start + 18], [24, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
}

const Scene: React.FC<{
  from: number;
  to: number;
  children: React.ReactNode;
}> = ({ from, to, children }) => {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [from, from + 12, to - 12, to], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (
    <AbsoluteFill
      style={{
        opacity,
        backgroundColor: BG,
        fontFamily: FONT,
        color: INK,
        padding: 56,
      }}
    >
      {children}
    </AbsoluteFill>
  );
};

const Caption: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div
    style={{
      position: "absolute",
      bottom: 28,
      left: 56,
      right: 56,
      textAlign: "center",
      fontSize: 22,
      color: DIM,
    }}
  >
    {children}
  </div>
);

const VerdictChip: React.FC<{ verdict: string }> = ({ verdict }) => {
  const color = verdict === "AMAN" ? GREEN : verdict === "WASPADA" ? AMBER : RED;
  return (
    <span
      style={{
        display: "inline-block",
        backgroundColor: color,
        color: "#0d1117",
        fontWeight: 800,
        borderRadius: 6,
        padding: "2px 10px",
        fontSize: 20,
      }}
    >
      {verdict}
    </span>
  );
};

export const Demo: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Scene 1 — title (0–8s)
  const titleScale = spring({ frame, fps, config: { damping: 100, stiffness: 120 } });

  // Scene 2 — loop steps appear one by one (8–22s)
  const steps = ["Scan", "Gather", "Score", "Alert"];
  const stepDesc = [
    "pool Solana terbaru",
    "data on-chain CoinGecko",
    "verdict rule-based 0–100",
    "kirim ke Telegram",
  ];

  // Scene 3 — chat messages appear sequentially (22–48s)
  const chat = [
    { who: "user", at: 660 + 30, text: "/cek BONK" },
    {
      who: "bot",
      at: 660 + 90,
      text: "AMAN 82/100 — Bonk (Bonk)\nLikuiditas $1.31 jt · vol 24j $460.5 rb\nMint + freeze authority sudah dicabut · umur pool 995 hari",
    },
    { who: "user", at: 660 + 300, text: "/brief" },
    {
      who: "bot",
      at: 660 + 360,
      text: "Brief — 10 verdict tersimpan: AMAN 1, WASPADA 3, HINDARI 6.\nPaling menonjol: HINDARI 0/100 MoonGoat · HINDARI 0/100 Trending · HINDARI 20/100 Suits",
    },
    { who: "user", at: 660 + 570, text: "/hasil BONK benar" },
    {
      who: "bot",
      at: 660 + 630,
      text: "Dicatat: Bonk verdict AMAN (82/100) — hasilnya benar. Feedback dipakai untuk mengukur akurasi.",
    },
  ];

  // Scene 4 — BONK factor bars (48–62s)
  const factors = [
    { label: "Likuiditas $1.31 jt", delta: "0", good: true },
    { label: "Umur pool 995 hari", delta: "0", good: true },
    { label: "Mint authority dicabut", delta: "0", good: true },
    { label: "Freeze authority dicabut", delta: "0", good: true },
    { label: "GT Score 54.6", delta: "-8", good: false },
    { label: "Top-10 holder 41.0%", delta: "-10", good: false },
    { label: "Volume 24j $460.5 rb", delta: "0", good: true },
  ];

  return (
    <AbsoluteFill style={{ backgroundColor: BG, fontFamily: FONT }}>
      {/* Scene 1 — title */}
      <Scene from={0} to={240}>
        <div
          style={{
            height: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            alignItems: "center",
            textAlign: "center",
            transform: `scale(${titleScale})`,
          }}
        >
          <div style={{ fontSize: 84, fontWeight: 900, letterSpacing: -2 }}>
            Solana Pool Scout
          </div>
          <div style={{ fontSize: 30, color: BLUE, marginTop: 18 }}>
            Agen Telegram yang menyaring pool Solana baru
          </div>
          <div style={{ fontSize: 26, color: DIM, marginTop: 12 }}>
            Verdict <VerdictChip verdict="AMAN" /> <VerdictChip verdict="WASPADA" />{" "}
            <VerdictChip verdict="HINDARI" /> — dari data CoinGecko, tiap jam
          </div>
          <div style={{ fontSize: 20, color: DIM, marginTop: 40 }}>
            Long Tail Hackathon — AI Agents track · Built 9 Dec 2026
          </div>
        </div>
        <Caption>Data by CoinGecko API</Caption>
      </Scene>

      {/* Scene 2 — the agent loop */}
      <Scene from={240} to={660}>
        <div style={{ fontSize: 44, fontWeight: 800, marginTop: 20 }}>
          Pool Solana baru muncul tiap jam.
        </div>
        <div style={{ fontSize: 28, color: DIM, marginTop: 10 }}>
          Mana yang aman — dan mana yang jebakan? Agen ini yang mengecek.
        </div>
        <div style={{ display: "flex", gap: 24, marginTop: 60 }}>
          {steps.map((s, i) => {
            const start = 280 + i * 90;
            return (
              <div
                key={s}
                style={{
                  flex: 1,
                  backgroundColor: PANEL,
                  borderRadius: 16,
                  padding: 28,
                  opacity: fade(frame, start),
                  transform: `translateY(${rise(frame, start)}px)`,
                  borderTop: `6px solid ${BLUE}`,
                }}
              >
                <div style={{ fontSize: 20, color: DIM }}>0{i + 1}</div>
                <div style={{ fontSize: 34, fontWeight: 800, marginTop: 8 }}>{s}</div>
                <div style={{ fontSize: 20, color: DIM, marginTop: 10 }}>{stepDesc[i]}</div>
              </div>
            );
          })}
        </div>
        <Caption>
          Otonom: scan tiap jam → nilai → simpan ke memori → alert ke Telegram
        </Caption>
      </Scene>

      {/* Scene 3 — Telegram chat (real messages) */}
      <Scene from={660} to={1440}>
        <div style={{ fontSize: 36, fontWeight: 800 }}>
          Tanya agennya langsung di Telegram
        </div>
        <div
          style={{
            marginTop: 24,
            backgroundColor: PANEL,
            borderRadius: 16,
            padding: 24,
            height: 460,
            overflow: "hidden",
          }}
        >
          <div style={{ fontSize: 18, color: DIM, marginBottom: 16 }}>
            @olana_pool_scout_bot
          </div>
          {chat.map((m, i) => {
            const visible = frame >= m.at;
            if (!visible) return null;
            const isUser = m.who === "user";
            return (
              <div
                key={i}
                style={{
                  display: "flex",
                  justifyContent: isUser ? "flex-end" : "flex-start",
                  marginBottom: 14,
                  opacity: fade(frame, m.at, 10),
                }}
              >
                <div
                  style={{
                    maxWidth: "82%",
                    backgroundColor: isUser ? "#1f6feb" : "#21262d",
                    color: INK,
                    borderRadius: 14,
                    padding: "12px 16px",
                    fontSize: 20,
                    lineHeight: 1.45,
                    whiteSpace: "pre-line",
                  }}
                >
                  {m.text}
                </div>
              </div>
            );
          })}
        </div>
        <Caption>
          /cek · /brief · /watchlist · /kenapa · /hasil — semua dari data live
        </Caption>
      </Scene>

      {/* Scene 4 — scoring breakdown (real BONK numbers) */}
      <Scene from={1440} to={1860}>
        <div style={{ fontSize: 36, fontWeight: 800 }}>
          Kenapa BONK dapat <VerdictChip verdict="AMAN" /> 82/100?
        </div>
        <div style={{ fontSize: 22, color: DIM, marginTop: 8 }}>
          Setiap faktor dikutip dari angka CoinGecko — bukan tebakan.
        </div>
        <div style={{ marginTop: 28 }}>
          {factors.map((f, i) => {
            const start = 1470 + i * 40;
            return (
              <div
                key={f.label}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "9px 4px",
                  borderBottom: "1px solid #21262d",
                  opacity: fade(frame, start, 10),
                  fontSize: 22,
                }}
              >
                <span>{f.label}</span>
                <span
                  style={{
                    fontWeight: 800,
                    color: f.good ? GREEN : AMBER,
                  }}
                >
                  {f.delta}
                </span>
              </div>
            );
          })}
        </div>
        <div
          style={{
            marginTop: 22,
            display: "flex",
            gap: 16,
            opacity: fade(frame, 1780, 12),
          }}
        >
          <span
            style={{
              backgroundColor: PANEL,
              borderRadius: 8,
              padding: "10px 16px",
              fontSize: 20,
            }}
          >
            Brief harian otomatis · 07:00 WIB
          </span>
          <span
            style={{
              backgroundColor: PANEL,
              borderRadius: 8,
              padding: "10px 16px",
              fontSize: 20,
            }}
          >
            Feedback loop · /hasil benar/salah
          </span>
        </div>
      </Scene>

      {/* Scene 5 — end card */}
      <Scene from={1860} to={2250}>
        <div
          style={{
            height: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            alignItems: "center",
            textAlign: "center",
          }}
        >
          <div style={{ fontSize: 56, fontWeight: 900 }}>Solana Pool Scout</div>
          <div style={{ fontSize: 28, color: BLUE, marginTop: 16 }}>
            github.com/agitdut/solana-pool-scout
          </div>
          <div style={{ fontSize: 24, color: DIM, marginTop: 24 }}>
            Node.js · zero dependencies · CoinGecko Analyst API · Groq LLM
          </div>
          <div style={{ fontSize: 24, color: DIM, marginTop: 10 }}>
            Data by CoinGecko API
          </div>
          <div style={{ fontSize: 20, color: DIM, marginTop: 36 }}>
            Long Tail Hackathon — AI Agents track · Built 9 Dec 2026
          </div>
        </div>
      </Scene>
    </AbsoluteFill>
  );
};
