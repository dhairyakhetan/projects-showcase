import { readFile } from "node:fs/promises";
import path from "node:path";
import type { NextRequest } from "next/server";

// The page is a plain HTML shell around public/poker/: the game draws on its
// own canvas, so it lives outside the portfolio's layout like /product-funny.
// It runs per request only so an invite link (/poker?table=MOKA) gets its own
// preview naming the table; next.config.ts traces page.html into the function.
const SHELL = readFile(path.join(process.cwd(), "src/app/poker/page.html"), "utf8");
const SITE = "https://dhairyakhetan.vercel.app";

export async function GET(request: NextRequest) {
  let html = await SHELL;
  const code = (request.nextUrl.searchParams.get("table") || "").toUpperCase();
  if (/^[A-Z]{4}$/.test(code)) {
    const title = `Join poker table ${code}`;
    const description = `You're invited to a Texas Hold'em table. Open the link to ask to join ${code}. Play money only.`;
    html = html
      .replaceAll("Poker | Dhairya Khetan", `${title} | Dhairya Khetan`)
      .replaceAll(
        "Texas Hold'em with friends: make a table, share the code, play with up to six people. Play money only.",
        description,
      )
      .replaceAll(`${SITE}/poker/og.png`, `${SITE}/poker/invite.png?table=${code}`)
      .replace(`<meta property="og:url" content="${SITE}/poker">`, `<meta property="og:url" content="${SITE}/poker?table=${code}">`);
  }
  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=0, s-maxage=300" },
  });
}
