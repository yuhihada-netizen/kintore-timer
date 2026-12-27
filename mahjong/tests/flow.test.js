import test from "node:test";
import assert from "node:assert/strict";
import { newGame, replay, apply, nextHand } from "../js/game.js";
import { viewOf } from "../js/view.js";
import { decide } from "../js/bot.js";
import { tileCode, kindOf } from "../js/tiles.js";
import { flowText, pastText, pastTalks, talksText } from "../js/flow.js";
import { keepHand, dropHand, kept, isKept, KEEP_MAX } from "../js/keep.js";
import { steps, open, summary } from "../js/review.js";
import { makeCloud } from "../js/cloud.js";

const seeded = (n) => () => ((n = (n * 1103515245 + 12345) % 2147483648) / 2147483648);
function play(seed, hands = 3) {
  const rnd = seeded(seed), g = newGame({ rnd });
  for (let h = 0; h < hands; h++) {
    const s = replay(g.hands[h]);
    while (s.phase !== "end") for (const i of [0, 1, 2, 3]) { const v = viewOf(s, i, g); if (v.options.length) { const a = decide(v, "normal"); apply(s, a); g.hands[h].actions.push(a); break; } }
    g.closed = h + 1; if (!nextHand(g, s, rnd)) break;
  }
  return g;
}
const games = [1, 2, 3, 4, 5, 6].map((x) => play(x));

test("流れに、捨て牌がすべて順番どおり入る", () => {
  for (const g of games) for (let h = 0; h < g.closed; h++) {
    const acts = g.hands[h].actions, text = flowText(g, h, acts.length), body = text.slice(text.indexOf("\n", text.indexOf("配牌")));
    let at = 0;
    for (const a of acts) if (a.t === "discard") { const w = tileCode(a.tile) + (a.seat ? "" : "を切る"), i = body.indexOf(w, at); assert.ok(i >= 0, w); at = i + 1; }
    const s = replay(g.hands[h]), calls = s.players.flatMap((p) => p.melds).filter((m) => m.type !== "ankan").length;
    assert.equal((body.match(/の\[.{1,2}\]を(チー|ポン|カン)/g) || []).length, calls);
  }
});
test("流れに、見えていない情報が入らない", () => {
  let checked = 0;
  for (const g of games) for (let h = 0; h < g.closed; h++) for (const st of steps(g).filter((x) => x.h === h)) {
    const s = replay(g.hands[h], st.n), text = flowText(g, h, st.n), seen = new Set(), me = s.players[0];
    for (const t of me.hand) seen.add(tileCode(t));
    for (const p of s.players) { for (const r of p.river) seen.add(tileCode(r.tile)); for (const m of p.melds) for (const t of m.tiles) seen.add(tileCode(t)); }
    for (const c of text.replace(/新しいドラ表示牌\[.+?\]/g, "").replace(/暗カン\[.+?\]/g, "").match(/\[(.{1,2})\]/g) || []) assert.ok(seen.has(c), c);
    assert.ok(!/(下家|対面|上家)[^→]*見送り/.test(text)); checked++;
  }
  assert.ok(checked > 60);
});
test("前の局の結果と、前の質問が入る", () => {
  const g = games[0];
  assert.equal(pastText(g, 0), ""); assert.equal(pastText(g, 2).split("\n").length, 3);
  g.chats = { "0:5": [{ role: "user", show: "一つ目", at: 1 }, { role: "assistant", content: "答え一", at: 2 }], "0:9:R": [{ role: "user", show: "手牌を見た質問", at: 3 }, { role: "assistant", content: "秘密", at: 4 }],
    "1:3": [{ role: "user", show: "失敗", err: true }, { role: "assistant", content: "x", err: true }], summary: [{ role: "assistant", content: "講評" }] };
  assert.deepEqual(pastTalks(g, "0:5").map((x) => x.key), ["0:9:R"]);
  const t = talksText(g, "1:7", false);
  assert.match(t, /一つ目[\s\S]*答え一/); assert.ok(!/秘密|失敗|講評/.test(t)); assert.match(talksText(g, "1:7", true), /秘密/);
  assert.match(talksText(g, "0:2", false), /今の場面より後/); assert.equal(talksText(g, "0:5", false), "");
});
test("残した局は元の対局が消えても見返せ、数に上限がある", () => {
  const g = structuredClone(games[0]), db = { saved: [] }; g.notes = { "1:4": { level: "miss" } }; g.chats["1:4"] = [{ role: "user", show: "q" }, { role: "assistant", content: "a" }];
  const st = steps(g).find((x) => x.h === 1), want = JSON.stringify(open(g, st).v.hand), past = pastText(g, 1);
  assert.equal(keepHand(db, g, 1, st.n), "ok"); assert.equal(keepHand(db, g, 1), "had");
  g.hands.length = 0; const e = kept(db)[0], s0 = steps(e.g);
  assert.equal(JSON.stringify(open(e.g, s0[0]).v.hand), want); assert.equal(pastText(e.g, 0), past);
  assert.ok(e.g.notes["0:4"] && e.g.chats["0:4"] && !e.g.chats["0:5"]); assert.ok(summary(e.g, s0).total > 0);
  dropHand(db, e.id); assert.equal(kept(db).length, 0); assert.ok(!isKept(db, e.g, 1));
  const o = games[1]; for (let i = 0; i < KEEP_MAX; i++) assert.equal(keepHand(db, { ...o, id: "n" + i }, 0), "ok");
  assert.equal(keepHand(db, o, 0), "full");
});
test("残した局は別の端末にも届き、消した局は戻らない", async () => {
  const m = new Map(), snap = (id) => ({ id, exists: m.has(id), data: () => m.get(id), metadata: {} });
  const store = { doc: (id) => ({ get: async () => snap(id), set: async (b) => { m.set(id, structuredClone(b)); } }), where: (_, __, k) => ({ orderBy: () => ({ limit: () => ({ get: async () => ({ docs: [...m].filter(([, v]) => v.kind === k).map(([id]) => snap(id)), metadata: {} }) }) }) }) };
  const a = { settings: {}, current: null, games: [], saved: [] }, b = { settings: {}, current: null, games: [] }, A = makeCloud(a, store), B = makeCloud(b, store);
  await A.pull(); keepHand(a, games[2], 0); A.touch(); await A.flush();
  await B.pull(); assert.equal(kept(b).length, 1);
  await new Promise((r) => setTimeout(r, 5)); dropHand(b, kept(b)[0].id); B.touch(); await B.flush();
  await A.pull(); assert.equal(kept(a).length, 0);
});
