// Sharing an invite from a canvas button, on any phone or computer: the phone's share
// sheet if there is one, else the clipboard, else the link in a box to copy by hand
// (some phone browsers refuse the clipboard, which used to make the button do nothing).
export async function shareLink(app, { url, code, game }) {
  const touch = matchMedia("(pointer: coarse)").matches;
  if (touch && navigator.share) {
    try { await navigator.share({ title: `${game} table ${code}`, text: `Join my ${game.toLowerCase()} table: ${code}`, url }); return; }
    catch (e) { if (e?.name === "AbortError") return; }          // they closed the sheet: that's fine
  }
  try { await navigator.clipboard.writeText(url); app.toast("Invite link copied", "good", 1.8); return; }
  catch { /* blocked: show it instead */ }
  await app.ask({ label: `Copy this link and send it to your friend (table code ${code}):`, value: url, max: 200 });
}
