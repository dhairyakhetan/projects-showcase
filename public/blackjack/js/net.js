// The socket to an online table. It reconnects by itself and says hello again each
// time, so the server hands the same seat back (the token is the person's identity).
const LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);
const WORKER = LOCAL ? (new URLSearchParams(location.search).get("ws") || "ws://localhost:8787") : "wss://blackjack.dhairyaplayz97.workers.dev";

export function identity() {
  let id = null;
  try { id = JSON.parse(localStorage.getItem("bj-online-id")); } catch { /* none yet */ }
  if (!id || !/^[\w-]{16,64}$/.test(id.token || "")) {
    const b = crypto.getRandomValues(new Uint8Array(18));
    let name = "";
    try { name = JSON.parse(localStorage.getItem("poker-id"))?.name || ""; } catch { /* no poker name either */ }
    id = { token: [...b].map((x) => (x % 36).toString(36)).join(""), name };
    saveIdentity(id);
  }
  return id;
}
/** The table you are sitting at, so reloading the page (or opening its invite link) drops you back in your seat. */
export function rememberTable(room, role) { const id = identity(); id.last = room ? { room, role } : null; saveIdentity(id); }
export function saveIdentity(id) { try { localStorage.setItem("bj-online-id", JSON.stringify(id)); } catch { /* blocked */ } }

// Consonant-vowel-consonant-vowel (MOKA, TIVE): easy to say over a call, still four letters for the server.
const C = "BDFGKLMNPRSTVZ", V = "AEIOU", BAD = new Set(["PUTA", "PUTO", "SUKA", "NIGA", "FAGO", "KIKE"]);
export function newCode() {
  for (;;) {
    const b = crypto.getRandomValues(new Uint8Array(4));
    const code = C[b[0] % C.length] + V[b[1] % V.length] + C[b[2] % C.length] + V[b[3] % V.length];
    if (!BAD.has(code)) return code;
  }
}

export class Net {
  constructor(room, hello) {
    this.room = room; this.hello = hello; this.status = "connecting";
    this.on = {}; this.tries = 0; this.closed = false; this.opened = false;
    this.connect();
  }
  connect() {
    if (this.closed) return;
    const ws = (this.ws = new WebSocket(`${WORKER}/ws?room=${this.room}`));
    ws.onopen = () => {
      this.tries = 0; this.opened = true; this.setStatus("open");
      const id = identity();
      // after the first hello the table exists; reconnecting never tries to create it again
      this.send({ t: "hello", token: id.token, name: id.name, ...this.hello });
      this.hello = { ...this.hello, create: false };
      clearInterval(this.ping);
      this.ping = setInterval(() => this.send({ t: "ping" }), 25000);
    };
    ws.onmessage = (e) => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === "state") this.on.state?.(m);
      else if (m.t === "error") { this.on.error?.(m.msg, !!m.fatal); if (m.fatal) this.close(); }
      else if (m.t === "taken") this.on.taken?.(m);
      else if (m.t === "left") { this.on.left?.(); this.close(); }
    };
    ws.onclose = () => {
      clearInterval(this.ping);
      if (this.closed) return;
      if (++this.tries > 8) { this.setStatus("down"); this.on.down?.(); return; }
      this.setStatus(this.opened ? "reconnecting" : "connecting");
      setTimeout(() => this.connect(), Math.min(4000, 400 * 2 ** (this.tries - 1)));
    };
    ws.onerror = () => {};
  }
  setStatus(s) { if (s !== this.status) { this.status = s; this.on.status?.(s); } }
  send(o) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(o)); }
  /** Seat in the other role on the same connection (after "taken"). */
  rehello(extra) { this.hello = { ...this.hello, ...extra }; const id = identity(); this.send({ t: "hello", token: id.token, name: id.name, ...this.hello, create: false }); }
  close() { this.closed = true; clearInterval(this.ping); try { this.ws?.close(); } catch { /* gone */ } }
}
