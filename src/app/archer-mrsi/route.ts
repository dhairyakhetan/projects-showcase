import { readFile } from "node:fs/promises";
import path from "node:path";

// His standalone simulator, served as-is outside the portfolio's chrome like
// /blackjack. The page is read once at build time; its scripts, styles and
// three.js live in public/archer-mrsi/ and are loaded deferred.
export const dynamic = "force-static";

export async function GET() {
  const html = await readFile(path.join(process.cwd(), "src/app/archer-mrsi/page.html"), "utf8");
  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}
