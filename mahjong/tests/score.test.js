import test from "node:test";
import assert from "node:assert/strict";
import { parseKinds, kindsToIds, countsOf } from "../js/tiles.js";
import { shanten, waits, ukeire } from "../js/shanten.js";
import { scoreWin } from "../js/score.js";
const C = (s) => countsOf(kindsToIds(parseKinds(s)));
test("シャンテン数", () => {
  for (const [h, n] of [
    ["123m456m789m123p1p", 0], ["123m456m789m123p11p", -1], ["19m19p19s東南西北白發中", 0], ["1122m3344p5566s7s", 0],
    ["147m258p369s東南西北", 6], ["135m246p357s東東白中", 4], ["123m45m678p99s東南西", 2 ]
  ]) assert.equal(shanten(C(h)), n, h);
  assert.equal(shanten(C("123m1p"), 3), 0);
});
test("待ちと受け入れ", () => {
  assert.deepEqual(waits(C("23456m123p789s11s")), [0, 3, 6]);
  assert.deepEqual(waits(C("1112345678999m")), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(waits(C("1111m222333444p")), []); // 5枚目の1萬待ちは無効
  assert.equal(ukeire(C("23456m123p789s11s"), 0, null).total, 11 - 1 + 1);
});
const W = (hand, win, o = {}) => {
  const ids = kindsToIds(parseKinds(hand)), wk = parseKinds(win)[0];
  return scoreWin({ concealed: ids, winTile: ids.findLast((i) => i >> 2 === wk), melds: (o.m || []).map(([type, s]) => ({ type, tiles: kindsToIds(parseKinds(s)) })),
    tsumo: false, seatWind: 1, roundWind: 0, doraInd: [], uraInd: [], ...o });
};
const names = (r) => r.yaku.map((y) => y[0]).sort();
test("点数", () => {
  let r = W("234m456m678p234s55s", "2m", { riichi: true });
  assert.deepEqual(names(r), ["平和", "断幺九", "立直"].sort()); assert.equal(r.pay.ron, 3900);
  r = W("234m456m678p234s55s", "2m", { tsumo: true });
  assert.equal(r.fu, 20); assert.deepEqual([r.pay.ko, r.pay.oya], [700, 1300]);
  r = W("123m456p789s99p白白白", "3m"); // 辺張 2 + 么九暗刻 8 + 30 = 40
  assert.equal(r.fu, 40); assert.equal(r.han, 1); assert.equal(r.pay.ron, 1300);
  r = W("1122m3344p5566s77s", "7s", { riichi: true }); assert.equal(r.fu, 25); assert.equal(r.pay.ron, 3200);
  r = W("112233m445566p77s", "7s"); assert.ok(names(r).includes("二盃口")); assert.equal(r.fu, 40);
  r = W("234m55p", "5p", { m: [["pon", "白白白"], ["chi", "456s"], ["chi", "678p"]] });
  assert.equal(r.fu, 30); assert.equal(r.pay.ron, 1000);
  assert.equal(W("123m55p", "5p", { m: [["chi", "123s"], ["chi", "456s"], ["chi", "678p"]] }), null);
  r = W("222m444p666s888s33s", "3s"); assert.equal(r.yaku[0][0], "四暗刻"); assert.equal(r.pay.ron, 32000);
  r = W("222m444p666s888s33s", "8s", { riichi: true }); assert.ok(names(r).includes("三暗刻") && names(r).includes("対々和"));
  r = W("東東東南南南西西西北北12", "北"); assert.equal(r, null);
  r = W("東東東南南南西西西北北123m", "3m"); assert.equal(r.yaku[0][0], "小四喜");
  r = W("19m19p19s東南西北白發中中", "中", { seatWind: 0 }); assert.equal(r.pay.ron, 48000);
  r = W("123m789m123p789s99s", "3p"); assert.deepEqual(names(r), ["純全帯幺九"]); assert.equal(r.han, 3);
  r = W("123456789m東東東南南", "9m"); assert.ok(names(r).includes("一気通貫") && names(r).includes("混一色") && names(r).includes("場風牌"));
  r = W("234m234p234s678s88p", "4s", { riichi: true, doraInd: [15] }); // 8p ドラ2 … 表示 7p
  assert.ok(names(r).includes("三色同順")); assert.equal(r.han, 1 + 1 + 1 + 2 + 2); assert.equal(r.limit, "跳満");
  r = W("456m11p", "1p", { tsumo: true, m: [["ankan", "9999s"], ["pon", "發發發"], ["minkan", "2222p"]] });
  assert.equal(r.fu, 20 + 2 + 2 + 32 + 4 + 8 + 2); // 70
});
