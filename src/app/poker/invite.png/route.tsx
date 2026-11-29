import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import { OG_SIZE, ogFont } from "@/lib/og";

// The preview for an invite link: the table's code, big, beside the table.
const C = { bg: "#0b0c0a", panel: "#0f110d", rule: "#23261f", ink: "#ebe8df", dim: "#9fa294", accent: "#c8f55a", dot: "#262a20" };

export async function GET(request: NextRequest) {
  const raw = (request.nextUrl.searchParams.get("table") || "").toUpperCase();
  const code = /^[A-Z]{4}$/.test(raw) ? raw : "????";
  const [serif, serifItalic, mono, table] = await Promise.all([
    ogFont("InstrumentSerif-Regular.ttf"),
    ogFont("InstrumentSerif-Italic.ttf"),
    ogFont("MartianMono-Regular.ttf"),
    readFile(path.join(process.cwd(), "src/app/poker/table.jpg")),
  ]);
  const shot = `data:image/jpeg;base64,${table.toString("base64")}`;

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
          <span style={{ marginLeft: 22, fontSize: 14, color: C.dim }}>Poker.js</span>
        </div>
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 56px" }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontFamily: "Instrument Serif", fontStyle: "italic", fontSize: 64, lineHeight: 1 }}>
              you&apos;re invited<span style={{ color: C.accent, fontStyle: "normal" }}>.</span>
            </div>
            <div style={{ display: "flex", marginTop: 26, fontSize: 18, color: C.dim }}>poker table</div>
            <div style={{ display: "flex", marginTop: 6, fontSize: 112, letterSpacing: "0.12em", color: C.accent }}>{code}</div>
            <div style={{ display: "flex", marginTop: 14, fontSize: 18, color: C.dim }}>tap to ask to join</div>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element -- the OG renderer takes plain <img> */}
          <img src={shot} width={560} height={315} alt="" style={{ border: `2px solid ${C.accent}`, boxShadow: "0 24px 60px rgba(0,0,0,0.6)" }} />
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", height: 38, padding: "0 22px", borderTop: `1px solid ${C.rule}`, backgroundColor: C.panel, fontSize: 13 }}>
          <span style={{ color: C.ink }}>dhairyakhetan.vercel.app/poker?table={code}</span>
        </div>
      </div>
    ),
    {
      ...OG_SIZE,
      headers: { "cache-control": "public, max-age=86400, s-maxage=86400" },
      fonts: [
        { name: "Instrument Serif", data: serif, style: "normal", weight: 400 },
        { name: "Instrument Serif", data: serifItalic, style: "italic", weight: 400 },
        { name: "Martian Mono", data: mono, style: "normal", weight: 400 },
      ],
    },
  );
}
