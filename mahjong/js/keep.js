// 覚えておきたい局。1局だけの対局として写しを残すので、元の対局が消えても見返せる
import { pastText, handName } from "./flow.js";
export const KEEP_MAX = 20;
const copy = (x) => JSON.parse(JSON.stringify(x));
const only = (o, h) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => k.startsWith(h + ":")).map(([k, v]) => ["0" + k.slice(String(h).length), copy(v)]));
export const keepId = (g, h) => g.id + "-" + h;
export const kept = (db) => db.saved.filter((x) => !x.gone);
export const isKept = (db, g, h) => kept(db).some((x) => x.id === keepId(g, h));
// n: 残した時に見ていた場面。戻り値: "ok" | "had" | "full"
export function keepHand(db, g, h, n = null) {
  if (isKept(db, g, h)) return "had";
  if (kept(db).length >= KEEP_MAX) return "full";
  const id = keepId(g, h), hand = copy(g.hands[h]);
  const entry = { id, date: Date.now(), name: handName(hand.init), memo: "", n, g: { id, date: g.date, length: g.length, level: g.level, first: g.first, hands: [hand], notes: only(g.notes, h), chats: only(g.chats, h), past: pastText(g, h) } };
  db.saved = [entry, ...db.saved.filter((x) => x.id !== id)];
  return "ok";
}
// 別の端末でも消えるように、消した印だけを残す
export function dropHand(db, id) { db.saved = db.saved.map((x) => (x.id === id ? { id, date: x.date, gone: true } : x)); }
