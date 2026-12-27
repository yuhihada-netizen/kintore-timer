import test from "node:test";
import assert from "node:assert/strict";
import { makeCloud } from "../js/cloud.js";
const fake = () => {
  const m = new Map(), snap = (id) => ({ id, exists: m.has(id), data: () => m.get(id), metadata: { fromCache: false } });
  return { m, fail: false, doc(id) { return { get: async () => snap(id), set: async (b) => { if (this.fail) throw { code: "unavailable" }; m.set(id, structuredClone(b)); } }; },
    where: (_, __, kind) => ({ orderBy: () => ({ limit: () => ({ get: async () => ({ docs: [...m.keys()].filter((k) => m.get(k).kind === kind).map(snap), metadata: { fromCache: false } }) }) }) }) };
};
const fresh = () => ({ settings: { key: "sk-secret", level: "normal" }, current: null, games: [] });
const wait = () => new Promise((r) => setTimeout(r, 5));

test("別の端末で続きと記録が開け、キーは送られない", async () => {
  const s = fake(), a = fresh(), A = makeCloud(a, s);
  await A.pull(); assert.equal(s.m.size, 0, "開いただけでは何も書かない");
  a.current = { id: "x", hands: [1] }; a.settings.level = "weak"; A.touch(); await A.flush();
  const b = fresh(), B = makeCloud(b, s);
  assert.equal(await B.pull(), true);
  assert.deepEqual(b.current, a.current); assert.equal(b.settings.level, "weak"); assert.equal(b.settings.key, "sk-secret");
  assert.ok(!JSON.stringify([...s.m]).includes("sk-secret"));
  await wait(); b.games.unshift({ id: "x", date: 1 }); b.current = null; B.touch(); await B.flush();
  await A.pull(); assert.equal(a.current, null); assert.equal(a.games.length, 1);
});
test("対局中は入れ替えず、通信の失敗後は次の保存で送り直す", async () => {
  const s = fake(), a = fresh(), A = makeCloud(a, s);
  s.m.set("current", { kind: "current", json: '{"id":"other"}', at: Date.now() + 1e6 });
  await A.pull(() => true); assert.equal(a.current, null);
  a.games.push({ id: "y", date: 2 }); s.fail = true; A.touch(); await A.flush();
  assert.equal(A.status, "off"); s.fail = false; await A.flush();
  assert.equal(A.status, "on"); assert.ok(s.m.has("g-y"));
});
