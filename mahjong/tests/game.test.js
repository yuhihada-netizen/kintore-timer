import test from "node:test";
import assert from "node:assert/strict";
import { newGame, newHand, apply, legal, nextHand, replay, shuffledWall } from "../js/game.js";
export function rng(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pick = (s, rnd) => {
  for (let i = 0; i < 4; i++) {
    const o = legal(s, i); if (!o.length) continue;
    const w = o.find((x) => x.t === "tsumo" || x.a === "ron"); if (w) return w;
    return o[Math.floor(rnd() * o.length)];
  }
  throw new Error("誰も動けない " + s.phase);
};
test("ランダムに打っても牌136枚・点数合計・再現が保たれる", () => {
  const rnd = rng(7);
  let ends = {};
  for (let n = 0; n < 150; n++) {
    const g = newGame({ rnd, length: n % 2 ? "south" : "east" });
    for (let guard = 0; ; guard++) {
      assert.ok(guard < 60);
      const h = g.hands.at(-1), s = newHand(h.init);
      while (s.phase !== "end") {
        const a = pick(s, rnd); apply(s, a); h.actions.push(a);
        const all = [...s.players.flatMap((p) => [...p.hand, ...p.melds.flatMap((m) => m.tiles), ...p.river.filter((r) => r.called === null).map((r) => r.tile)])];
        const kakan = s.phase === "react" && s.pending.kind === "kakan" ? 0 : 0;
        assert.equal(new Set(all).size, all.length + kakan);
        assert.equal(all.length, s.pos + s.kans);
        assert.equal(s.scores.reduce((x, y) => x + y) + s.sticks * 1000 * (s.phase === "end" ? 0 : 1) + (s.phase === "end" ? s.result.sticks * 1000 : 0), 100000);
      }
      ends[s.result.type] = (ends[s.result.type] || 0) + 1;
      assert.deepEqual(replay(h), s);
      if (!nextHand(g, s, rnd)) break;
    }
    assert.equal(g.final.scores.reduce((x, y) => x + y), 100000);
  }
  assert.ok(ends.draw > 50, JSON.stringify(ends));
});
test("牌山は136枚", () => assert.equal(new Set(shuffledWall()).size, 136));
