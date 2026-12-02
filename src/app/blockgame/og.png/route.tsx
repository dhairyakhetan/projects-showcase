import { ImageResponse } from "next/og";
import { OG_SIZE, ogFont } from "@/lib/og";

// /blockgame sits outside the portfolio's layout, so its link preview is a
// route of its own, built once at build time: the site's editor frame around a
// board drawn in the game's own colours.
export const dynamic = "force-static";

const C = {
  bg: "#0b0c0a",
  panel: "#0f110d",
  rule: "#23261f",
  ink: "#ebe8df",
  dim: "#9fa294",
  accent: "#c8f55a",
  dot: "#262a20",
};
const BLOCK = ["", "#29b6f6", "#e040fb", "#ffca28", "#66bb6a", "#ff7043", "#ef5350", "#7c83ff"];

// A game in progress: row 5 lit up, about to clear.
const BOARD = [
  "00000000",
  "00000000",
  "00330000",
  "00330007",
  "10000077",
  "88888888",
  "11250664",
  "12256644",
];
const TRAY = [
  ["11", "10"],
  ["2", "2", "2"],
  ["44", "44"],
];

const CELL = 50;
const GAP = 4;

function Block({ color, size }: { color: string; size: number }) {
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.12,
        backgroundColor: color,
        boxShadow: `inset 0 ${size * 0.08}px 0 rgba(255,255,255,0.38), inset 0 -${size * 0.08}px 0 rgba(0,0,0,0.25)`,
      }}
    />
  );
}

export async function GET() {
  const [serif, serifItalic, mono] = await Promise.all([
    ogFont("InstrumentSerif-Regular.ttf"),
    ogFont("InstrumentSerif-Italic.ttf"),
    ogFont("MartianMono-Regular.ttf"),
  ]);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          backgroundColor: C.bg,
          backgroundImage: `radial-gradient(circle at 14px 14px, ${C.dot} 1.4px, transparent 1.6px)`,
          backgroundSize: "28px 28px",
          color: C.ink,
          fontFamily: "Martian Mono",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", height: 60, borderBottom: `1px solid ${C.rule}`, padding: "0 28px", fontSize: 20 }}>
          dk<span style={{ color: C.accent }}>_</span>
          <span style={{ marginLeft: 22, fontSize: 14, color: C.dim }}>Blocks.js</span>
        </div>

        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 56px 0 64px" }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontFamily: "Instrument Serif", fontSize: 150, lineHeight: 0.9, letterSpacing: "-0.03em" }}>
              <span style={{ fontStyle: "italic" }}>Blocks</span>
              <span style={{ color: C.accent }}>.</span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", marginTop: 30, fontSize: 19, color: C.dim, lineHeight: 1.7 }}>
              <span>fill a row or column to clear it</span>
              <span>three modes · plays offline</span>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              padding: 22,
              backgroundImage: "linear-gradient(#6f78d6, #2b2f6b)",
              border: `2px solid ${C.accent}`,
              boxShadow: "0 24px 60px rgba(0,0,0,0.6)",
            }}
          >
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: GAP,
                padding: 6,
                borderRadius: 10,
                backgroundColor: "#1b1f4a",
                boxShadow: "0 0 0 3px #3e4596",
              }}
            >
              {BOARD.map((row, r) => (
                <div key={r} style={{ display: "flex", gap: GAP }}>
                  {[...row].map((k, c) =>
                    k === "0" ? (
                      <div key={c} style={{ width: CELL, height: CELL, borderRadius: 4, backgroundColor: "#232858" }} />
                    ) : (
                      <Block key={c} color={k === "8" ? "#7be35a" : BLOCK[+k]} size={CELL} />
                    ),
                  )}
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 34 }}>
            {TRAY.map((shape, i) => (
              <div key={i} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                {shape.map((row, r) => (
                  <div key={r} style={{ display: "flex", gap: 3 }}>
                    {[...row].map((k, c) =>
                      k === "0" ? <div key={c} style={{ width: 26, height: 26 }} /> : <Block key={c} color={BLOCK[+k]} size={26} />,
                    )}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
            height: 38,
            padding: "0 22px",
            borderTop: `1px solid ${C.rule}`,
            backgroundColor: C.panel,
            fontSize: 13,
            color: C.dim,
          }}
        >
          <span style={{ color: C.ink }}>dhairyakhetan.vercel.app/blockgame</span>
        </div>
      </div>
    ),
    {
      ...OG_SIZE,
      fonts: [
        { name: "Instrument Serif", data: serif, style: "normal", weight: 400 },
        { name: "Instrument Serif", data: serifItalic, style: "italic", weight: 400 },
        { name: "Martian Mono", data: mono, style: "normal", weight: 400 },
      ],
    },
  );
}
