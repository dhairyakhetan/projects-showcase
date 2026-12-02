import { readFile } from "node:fs/promises";
import path from "node:path";

// A single self-contained HTML page (the game is a few hundred lines of plain
// JS), served outside the portfolio's layout like /blackjack. force-static reads
// it once at build time.
export const dynamic = "force-static";

export async function GET() {
  const html = await readFile(path.join(process.cwd(), "src/app/blockgame/page.html"), "utf8");
  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}
