// ある席から見える情報だけを取り出す。助言・bot・AI は必ずここを通る
import { legal, remaining, doraInds, seatWind, isClosed, furiten, waitsOf } from "./game.js";
import { kindOf, HONORS } from "./tiles.js";

export function viewOf(s, seat, { length = "east", first = 0 } = {}) {
  const me = s.players[seat];
  const options = legal(s, seat);
  const v = {
    seat, wind: s.wind, kyoku: s.kyoku, honba: s.honba, sticks: s.sticks, dealer: s.dealer, scores: [...s.scores], length, first,
    remaining: remaining(s), doraInd: doraInds(s), turn: s.turn, phase: s.phase,
    hand: [...me.hand], drawn: s.turn === seat && s.phase === "discard" ? s.drawn : null, furiten: furiten(me, me.hand.length % 3 === 1 ? waitsOf(me) : []),
    pending: s.phase === "react" ? { tile: s.pending.tile, from: s.pending.from, kind: s.pending.kind } : null,
    options: JSON.parse(JSON.stringify(options)),
    players: s.players.map((p, i) => ({
      seat: i, wind: seatWind(s, i), riichi: p.riichi, riichiPending: !!p.pendingRiichi, closed: isClosed(p), handCount: p.hand.length,
      melds: JSON.parse(JSON.stringify(p.melds)), river: p.river.map((r) => ({ ...r })),
    })),
  };
  const seen = new Array(34).fill(0);
  for (const t of v.hand) seen[kindOf(t)]++;
  for (const k of v.doraInd) seen[k]++;
  for (const p of v.players) {
    for (const m of p.melds) for (const t of m.tiles) seen[kindOf(t)]++;
    for (const r of p.river) if (r.called === null) seen[kindOf(r.tile)]++;
  }
  v.left = seen.map((n) => 4 - n);
  v.turnNo = me.river.length + (s.turn === seat && s.phase === "discard" ? 1 : 0);
  v.isLast = s.wind === (length === "east" ? 0 : 1) && s.kyoku === 3;
  return v;
}
export const roundName = (v) => (v.wind ? "南" : "東") + (v.kyoku + 1) + "局" + (v.honba ? ` ${v.honba}本場` : "");
export const windName = (w) => HONORS[w];
export const relName = (seat, me = 0) => ["あなた", "下家", "対面", "上家"][(seat - me + 4) % 4];
export const rankOf = (v, seat = v.seat) => [0, 1, 2, 3].sort((a, b) => v.scores[b] - v.scores[a] || ((a - v.first + 4) % 4) - ((b - v.first + 4) % 4)).indexOf(seat) + 1;
