import test from "node:test";
import assert from "node:assert/strict";
import { newGame, newHand, apply, replay } from "../js/game.js";
import { viewOf } from "../js/view.js";
import { analyze, tileDanger, dangerOf, threatsOf, grade } from "../js/advisor.js";
import { explain } from "../js/explain.js";
import { positionText, ask, errorText } from "../js/ai.js";
import { decide } from "../js/bot.js";
import { kindOf, kindsToIds, parseKinds, kindName } from "../js/tiles.js";
import { rng } from "./game.test.js";

// 指定した手牌から局面を作る
function setup(hand, { rivers = {}, riichi = [], dora = "9p", remaining = 50 } = {}) {
  const g = newGame({ rnd: rng(1) }); g.hands[0].init.dealer = 1;
  const s = newHand(g.hands[0].init);
  s.turn = 0; s.phase = "discard"; s.players[0].hand = kindsToIds(parseKinds(hand)); s.drawn = s.players[0].hand.at(-1);
  s.wall = [...s.wall]; s.wall[126] = kindsToIds(parseKinds(dora))[0]; s.pos = 122 - remaining; s.calls = 1;
  for (let i = 0; i < 4; i++) {
    s.players[i].river = parseKinds(rivers[i] || "").map((k, j) => ({ tile: k * 4 + 1, tsumogiri: false, riichi: riichi.includes(i) && j === 2, called: null, no: j * 4 + i }));
    if (riichi.includes(i)) s.players[i].riichi = true;
  }
  return s;
}
const bestName = (s) => { const v = viewOf(s, 0), a = analyze(v); return { a, v, k: a.best.action.tile !== undefined ? kindName(kindOf(a.best.action.tile)) : a.best.action.t }; };
test("基本の打牌", () => {
  assert.equal(bestName(setup("234m567m34p567s99s西")).k, "西");
  assert.equal(bestName(setup("234m567m34p567s99s西")).a.best.action.riichi, true);
  assert.equal(bestName(setup("234m567m345p567s99s")).k, "tsumo");
  assert.ok(["北", "西"].includes(bestName(setup("235m46m3458p67s白白西北")).k));
});
test("遠くて安い手でリーチを受けたら現物を切る", () => {
  const s = setup("147m258p369s東南9p1s5m", { rivers: { 2: "9p1s北西" }, riichi: [2], remaining: 28 });
  const { a, v, k } = bestName(s);
  assert.equal(a.mode, "defend"); assert.ok(["9筒", "1索"].includes(k), k);
  const x = explain(v, a, a.best.action); assert.match(x.reasons[0].text, /現物|ほぼ当たりません/); assert.equal(x.reasons[0].hl.seat, 2);
});
test("危険度: 現物0、スジは無スジより安全", () => {
  const v = viewOf(setup("147m258p369s東南9p1s5m", { rivers: { 2: "4m1s北" }, riichi: [2] }), 0);
  assert.equal(tileDanger(v, 2, 3).rate, 0);
  assert.ok(tileDanger(v, 2, 0).rate < tileDanger(v, 2, 13).rate);
  assert.equal(dangerOf(v, threatsOf(v), 13).label, "危険");
});
const playSome = (seed) => {
  const rnd = rng(seed), g = newGame({ rnd }), h = g.hands[0], s = newHand(h.init), stops = [];
  while (s.phase !== "end") for (let i = 0; i < 4 && s.phase !== "end"; i++) {
    const v = viewOf(s, i); if (!v.options.length) continue;
    if (i === 0) stops.push(h.actions.length);
    const a = decide(v, "normal", rnd); apply(s, a); h.actions.push(a);
  }
  return { h, stops, s };
};
test("見えない牌を入れ替えても、助言・理由・AIへの文が変わらない", () => {
  let checked = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const { h, stops } = playSome(seed), rnd = rng(seed + 99);
    for (const n of stops) {
      const s = replay(h, n), v = viewOf(s, 0);
      const out = (st) => { const w = viewOf(st, 0), a = analyze(w); return JSON.stringify([w, a, a.options.map((o) => explain(w, a, o.action)), positionText(w, a, a.options.at(-1).action)]); };
      const before = out(s);
      // 相手の手牌・山(表示牌以外)を混ぜる
      const slots = [];
      for (const i of [1, 2, 3]) s.players[i].hand.forEach((_, j) => slots.push([s.players[i].hand, j]));
      s.wall = [...s.wall];
      for (let i = s.pos; i < 136; i++) if (!(i >= 126 && (i - 126) % 2 === 0 && (i - 126) / 2 <= s.kans)) slots.push([s.wall, i]);
      const vals = slots.map(([a, i]) => a[i]);
      for (let i = vals.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [vals[i], vals[j]] = [vals[j], vals[i]]; }
      slots.forEach(([a, i], j) => (a[i] = vals[j]));
      if (s.phase === "react") for (const x of [1, 2, 3]) if (s.pending.opts[x]) s.pending.opts[x] = [];
      assert.equal(out(s), before); checked++; void v;
    }
  }
  assert.ok(checked > 60, String(checked));
});
test("すべての選択肢に理由と評価が付く", () => {
  const { h, stops } = playSome(21);
  for (const n of stops) { const v = viewOf(replay(h, n), 0), a = analyze(v); for (const o of a.options) { const x = explain(v, a, o.action); assert.ok(x.reasons.length && x.macro.text && x.bestName); assert.ok(!/undefined|NaN/.test(JSON.stringify(x))); assert.ok(grade(a, o.action).loss >= 0); } }
});
test("AIの失敗は、分かる文章になる", async () => {
  for (const [st, re] of [[401, /キー/], [429, /上限/], [529, /混み合/], [undefined, /つながりません/]]) assert.match(errorText({ status: st }), re);
  const r = await ask({ key: "x", model: "m", messages: [], load: async () => { throw new Error("offline"); } });
  assert.equal(r.ok, false);
});
