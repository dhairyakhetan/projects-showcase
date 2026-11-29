// The socket to a table. Reconnects by itself, and says hello again each time
// so the server hands the same seat back (the token is the player's identity).
const LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);
const WORKER = LOCAL ? (new URLSearchParams(location.search).get("ws") || "ws://localhost:8787") : "wss://poker.dhairyaplayz97.workers.dev";

import { random as randomAvatar, parse as parseAvatar, toId } from "./avatar.js";

export function identity() {
  let id = null;
  try { id = JSON.parse(localStorage.getItem("poker-id")); } catch { /* none yet */ }
  if (!id || !/^[\w-]{16,64}$/.test(id.token || "")) {
    const b = crypto.getRandomValues(new Uint8Array(18));
    id = { token: [...b].map((x) => (x % 36).toString(36)).join(""), name: "" };
  }
  if (typeof id.avatar === "string" && id.avatar.includes("-")) { id.avatar = toId(parseAvatar(id.avatar)); saveIdentity(id); }   // older saves
  if (!Number.isInteger(id.avatar)) { id.avatar = randomAvatar(); saveIdentity(id); }
  return id;
}
export function saveIdentity(id) { try { localStorage.setItem("poker-id", JSON.stringify(id)); } catch { /* blocked */ } }

// Consonant-vowel-consonant-vowel (MOKA, TIVE): easy to say over a call, still four letters for the server.
const C = "BDFGKLMNPRSTVZ", V = "AEIOU", BAD = new Set(["PUTA", "PUTO", "SUKA", "NIGA", "NIGE", "FAGO", "KIKE", "NAZI", "RAPE", "PEDO", "LODA", "LODU", "KUTA", "KUTI", "BEGO", "DAGO", "GOTI", "TATI", "MADA", "SEKS"]);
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
      this.send({ t: "hello", token: id.token, name: id.name, avatar: id.avatar, ...this.hello });
      this.hello = { ...this.hello, create: false };
      clearInterval(this.ping);
      this.ping = setInterval(() => this.send({ t: "ping" }), 25000);
    };
    ws.onmessage = (e) => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === "state") this.on.state?.(m);
      else if (m.t === "error") { this.on.error?.(m.msg, !!m.fatal); if (m.fatal) this.close(); }
      else if (m.t === "info") this.on.info?.(m.msg);
      else if (m.t === "nametaken") { if (this.on.nametaken) this.on.nametaken(m.name); else this.nameTaken = m.name; }
      else if (m.t === "denied") { this.on.denied?.(m.by); this.close(); }
      else if (m.t === "closed") { this.on.closed?.(); this.close(); }
      else if (m.t === "kicked") { this.on.kicked?.(); this.close(); }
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
  close() { this.closed = true; clearInterval(this.ping); try { this.ws?.close(); } catch { /* gone */ } }
}
