import test from "node:test";
import assert from "node:assert/strict";
import { newGame, newHand, replay, apply } from "../js/game.js";
import { viewOf } from "../js/view.js";
import { analyze } from "../js/advisor.js";
import { explain } from "../js/explain.js";
import { rivals } from "../js/rivals.js";
import { decide } from "../js/bot.js";
import { TOOL, build, whatIf, parseTiles } from "../js/whatif.js";
import { positionText, ask, askClaude, makeCalc } from "../js/ai.js";
import { note } from "../js/review.js";
import { kindOf, kindsToIds, parseKinds, kindName, tileCode, isRed } from "../js/tiles.js";
import { rng } from "./game.test.js";

const G = { length: "east", first: 0 };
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
const names = (r) => r.list.map((x) => kindName(kindOf(x.o.action.tile)));
const calc = (s, w) => whatIf(s, G, { label: "試し", ...w }, positionText);

test("同じ価値の字牌は、どちらも正解になる", () => {
  const v = viewOf(setup("234m56m3458p67s99s南西"), 0), an = analyze(v), r = rivals(v, an);
  assert.ok(r && r.kind === "same", JSON.stringify(r?.kind)); assert.ok(names(r).includes("西") && names(r).includes("南"), names(r).join());
  for (const o of r.list) { const x = explain(v, an, o.o.action); assert.ok(["both"].includes(x.grade.level)); assert.equal(x.mine.length, 0); assert.equal(note(v, an, o.o.action).level, "both"); }
  assert.match(positionText(v, an, r.list[1].o.action), /正解とみなせる選択肢[\s\S]*正解の1つ/);
});
test("はっきり差がある時は、正解は1つ", () => {
  for (const h of ["234m567m34p567s99s西", "234m567m345p567s99s"]) { const v = viewOf(setup(h), 0); assert.equal(rivals(v, analyze(v)), null, h); }
});
const some = [];
for (let seed = 1; seed <= 8; seed++) {
  const rnd = rng(seed), g = newGame({ rnd }), s = newHand(g.hands[0].init);
  while (s.phase !== "end") for (let i = 0; i < 4 && s.phase !== "end"; i++) { const v = viewOf(s, i, g); if (!v.options.length) continue; if (i === 0 && v.options.length > 1) some.push(structuredClone(s)); apply(s, decide(v, "normal", rnd)); }
}
test("どちらも正解は、多すぎず、理由が必ず付く", () => {
  let n = 0;
  for (const s of some) {
    const v = viewOf(s, 0, G), an = analyze(v), r = rivals(v, an); if (!r) continue; n++;
    assert.ok(r.list.length >= 2 && r.text); assert.ok(!/undefined|NaN/.test(JSON.stringify([r.text, r.list.map((x) => [x.label, x.text])])));
    if (r.kind === "style") for (const x of r.list) assert.ok(x.text);
    if (!an.best.folding && v.phase === "discard") for (const x of r.list) if (!x.o.folding) assert.equal(x.o.e.shanten, an.best.e.shanten);
  }
  assert.ok(n / some.length > 0.05 && n / some.length < 0.4, String(n / some.length));
});
test("牌の書き方を読める", () => {
  const c = (x) => parseTiles(x).map((p) => (p.red ? "赤" : "") + kindName(p.kind)).join();
  assert.equal(c("[5m][0p][東]"), "5萬,赤5筒,東"); assert.equal(c("234m067p東発"), "2萬,3萬,4萬,赤5筒,6筒,7筒,東,發"); assert.throws(() => parseTiles("23x"));
});
test("引いたら・切ったら・入れ替えたら", () => {
  const s = setup("234m567m34p567s99s西"), before = JSON.stringify(s);
  const a = build(s, G, { discard: "西", draw: "5p" }); assert.equal(a.an.best.action.t, "tsumo");
  const b = build(s, G, { swap: [{ from: "西", to: "0p" }] }); assert.ok(b.v.hand.some(isRed)); assert.equal(b.an.best.action.t, "tsumo");
  const c = calc(s, { discard: "9s" }); assert.ok(c.ok); assert.match(c.text, /質問の行動: \[9s\]/);
  assert.match(calc(s, {}).text, /待ち \[2p\]残り\d枚\(ロン\d+点/);
  assert.match(calc(s, { draw: "5p" }).text, /discard/); assert.match(calc(s, { discard: "東" }).text, /手牌にありません/);
  assert.equal(JSON.stringify(s), before, "元の盤面は変わらない");
});
test("リーチ・点数・ドラ・局・残り枚数を変えられる", () => {
  const s = setup("147m258p369s東南9p1s5m", { rivers: { 2: "9p1s北西" }, remaining: 28 });
  assert.notEqual(analyze(viewOf(s, 0)).mode, "defend");
  const a = build(s, G, { opponents: [{ seat: "対面", riichi: true, add_discards: "4m" }], scores: [{ seat: "あなた", points: 1000 }, { seat: "上家", points: 49000 }], dora: ["5m"], round: "東4局", my_wind: "東", remaining: 20 });
  assert.equal(a.an.mode, "defend"); assert.ok(a.v.players[2].river.some((r) => tileCode(r.tile) === "[4m]"));
  assert.equal(a.v.scores[0], 1000); assert.equal(a.v.remaining, 20); assert.ok(a.v.isLast); assert.equal(a.v.players[0].wind, 0); assert.match(positionText(a.v, a.an), /ドラ \[5m\]/);
  const r = setup("234m567m34p567s99s西", { rivers: { 2: "9p1s北西" }, riichi: [2] }); assert.ok(!build(r, G, { opponents: [{ seat: "対面", riichi: false }] }).an.ctx.strong.length);
});
test("相手が捨てたら鳴くか、鳴いた形、起こらない仮定", () => {
  const s = setup("23m567m34p567s白白西北");
  const a = build(s, G, { discard: "北", offered: { tile: "白", from: "対面" } }); assert.equal(a.v.phase, "react"); assert.ok(a.an.options.some((o) => o.action.a === "pon"));
  assert.match(calc(s, { discard: "北", offered: { tile: "1p", from: "対面" } }).text, /鳴くことも上がることもできません/);
  const m = build(s, G, { hand: "23m34p567s99s西北", my_melds: ["pon:白白白"] }); assert.equal(m.v.players[0].melds.length, 1);
  const o = build(s, G, { opponents: [{ seat: "下家", add_melds: ["pon:發發發"] }] }); assert.equal(o.v.players[1].melds[0].type, "pon");
  assert.match(calc(s, { hand: "11111m567m34p567s9s" }).text, /使い切って/); assert.match(calc(s, { hand: "123m" }).text, /枚分/);
  for (const junk of [null, "x", { hand: 5 }, { opponents: [{ seat: "誰か" }] }, { scores: [{ seat: "あなた", points: "多い" }] }, { scores: { あなた: 1 } }, { round: "西1局" }, { my_melds: [{ type: "pon" }] }, { dora: [] }]) assert.doesNotThrow(() => whatIf(s, G, junk, positionText));
});
test("相手の手牌や山を混ぜても、もしもの答えは変わらない", () => {
  let n = 0; const rnd = rng(5);
  for (const s of some.filter((_, i) => i % 5 === 0)) {
    const w = s.phase === "react" ? { draw: "5m" } : { opponents: [{ seat: "上家", scores: 1, add_discards: "3s" }], discard: tileCode(s.players[0].hand[0]), draw: "7p" };
    const one = calc(s, w).text, t = structuredClone(s), at = [];
    for (const i of [1, 2, 3]) t.players[i].hand.forEach((_, j) => at.push([t.players[i].hand, j]));
    for (let i = t.pos; i < 126; i++) at.push([t.wall, i]);
    const vals = at.map(([a, i]) => a[i]).sort(() => rnd() - 0.5); at.forEach(([a, i], j) => { a[i] = vals[j]; });
    assert.equal(calc(t, w).text, one); n++;
  }
  assert.ok(n > 10);
});
test("AIが道具を呼ぶと計算結果を返し、回数に上限がある", async () => {
  const s = setup("234m567m34p567s99s西"), did = [], sent = [];
  const input = { label: "5筒を引いたら", discard: "西", draw: "5p" };
  const fake = (rounds) => class { constructor() { this.beta = { messages: { stream: (q) => { sent.push(structuredClone(q)); const go = sent.length <= rounds && q.tool_choice.type === "auto"; return { on() {}, finalMessage: async () => (go ? { stop_reason: "tool_use", content: [{ type: "tool_use", id: "t" + sent.length, name: "calculate_what_if", input }] } : { stop_reason: "end_turn", content: [{ type: "text", text: "上がれます" }] }) }; } } }; } };
  const r = await ask({ key: "k", model: "m", messages: [{ role: "user", content: "q" }], calc: makeCalc(s, G, (l) => did.push(l)), load: async () => ({ default: fake(1) }) });
  assert.deepEqual([r.ok, r.text, did, sent.length], [true, "上がれます", ["5筒を引いたら"], 2]);
  assert.match(sent[1].messages.at(-1).content[0].content, /1\. ツモ/); assert.equal(sent[1].messages.at(-1).content[0].is_error, false);
  let out = []; const q = await askClaude(async (m, o) => { for (let i = 0; i < 10; i++) out.push(await o.tools[0].execute(input)); return { text: "答え" }; }, { messages: [], calc: makeCalc(s, G) });
  assert.ok(q.ok); assert.match(out[7], /ツモ/); assert.match(out[9], /上限/);
});
test("道具の説明は、AIの受け口の決まりを守っている", () => {
  (function walk(s) { for (const [k, x] of Object.entries(s.properties || {})) { assert.match(k, /^[a-zA-Z0-9_.-]{1,64}$/); walk(x); } if (s.items) walk(s.items); })(TOOL.inputSchema);
  const fits = (x, n) => typeof x !== "object" || !x || (n > 0 && Object.values(x).every((y) => fits(y, n - 1)));
  assert.ok(fits(TOOL.inputSchema, 8), "入れ子は8段まで");
  assert.match(TOOL.name, /^[a-zA-Z0-9_-]{1,128}$/);
  assert.ok(Buffer.byteLength(JSON.stringify(TOOL.inputSchema)) <= 4096); assert.ok(Buffer.byteLength(TOOL.description) <= 1024);
});
test("道具が断られたら、次の質問は道具なしで送り、失敗の種類も伝える", async () => {
  const calc = () => ({ ok: true, text: "" }), sent = [];
  const sample = async (m, o) => { sent.push([m, o]); if (o.tools) throw { code: "invalid_request" }; return { text: "答え" }; };
  const a = await askClaude(sample, { messages: [{ role: "user", content: "q" }], calc }); assert.ok(!a.ok); assert.match(a.text, /もう一度送る/); assert.match(a.text, /invalid_request/);
  const b = await askClaude(sample, { messages: [{ role: "user", content: "q" }], calc }); assert.ok(b.ok); assert.match(sent[1][0].map((x) => x.content).join(), /今は道具を使えない/);
  const old = Object.assign(async (m, o) => { assert.ok(!o.tools); return { text: "答え" }; }, { limits: async () => ({ maxPromptBytes: 1 }) });
  assert.ok((await askClaude(old, { messages: [{ role: "user", content: "q" }], calc })).ok);
  assert.match((await askClaude(async () => { throw { code: "upstream_error" }; }, { messages: [] })).text, /upstream_error/);
});
