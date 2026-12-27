import { isHonor, isTerminal, isYaochu, isRed, kindOf, doraOf, suitOf, countsOf } from "./tiles.js";
import { shantenChiitoi, shantenKokushi } from "./shanten.js";

// 面子分解。戻り値: [{pair, sets:[{t:'run'|'tri', k}]}]
function decompose(c) {
  const res = [];
  const rec = (i, sets) => {
    while (i < 34 && c[i] === 0) i++;
    if (i >= 34) { res.push([...sets]); return; }
    if (c[i] >= 3) { c[i] -= 3; sets.push({ t: "tri", k: i }); rec(i, sets); sets.pop(); c[i] += 3; }
    if (i < 27 && i % 9 < 7 && c[i + 1] && c[i + 2]) {
      c[i]--; c[i + 1]--; c[i + 2]--; sets.push({ t: "run", k: i }); rec(i, sets); sets.pop(); c[i]++; c[i + 1]++; c[i + 2]++;
    }
  };
  const out = [];
  for (let p = 0; p < 34; p++) if (c[p] >= 2) {
    c[p] -= 2; res.length = 0; rec(0, []);
    for (const s of res) out.push({ pair: p, sets: s });
    c[p] += 2;
  }
  return out;
}
const GREEN = new Set([19, 20, 21, 23, 25, 32]);

export function basePoints(han, fu) {
  if (han >= 13) return 8000;
  if (han >= 11) return 6000;
  if (han >= 8) return 4000;
  if (han >= 6) return 3000;
  if (han >= 5) return 2000;
  return Math.min(2000, fu * 2 ** (han + 2));
}
const up100 = (x) => Math.ceil(x / 100) * 100;
// 支払い。total は供託・本場を含まない点数
export function payments(base, dealer, tsumo) {
  if (!tsumo) { const r = up100(base * (dealer ? 6 : 4)); return { ron: r, total: r }; }
  if (dealer) { const a = up100(base * 2); return { all: a, total: a * 3 }; }
  const ko = up100(base), oya = up100(base * 2);
  return { ko, oya, total: ko * 2 + oya };
}
export const limitName = (han, fu, yakuman) =>
  yakuman ? (yakuman > 1 ? yakuman + "倍役満" : "役満") : han >= 13 ? "数え役満" : han >= 11 ? "三倍満" : han >= 8 ? "倍満" : han >= 6 ? "跳満" : basePoints(han, fu) >= 2000 ? "満貫" : "";

/* ctx: {concealed:[ids 和了牌を含む], melds:[{type,tiles}], winTile:id, tsumo, seatWind:0-3, roundWind:0-3,
   riichi, doubleRiichi, ippatsu, last(海底/河底), rinshan, chankan, first(天和/地和), doraInd:[kind], uraInd:[kind]} */
export function scoreWin(ctx) {
  const c = countsOf(ctx.concealed), wk = kindOf(ctx.winTile);
  const melds = ctx.melds.map((m) => ({ type: m.type, k: Math.min(...m.tiles.map(kindOf)) }));
  const closed = melds.every((m) => m.type === "ankan");
  const seatK = 27 + ctx.seatWind, roundK = 27 + ctx.roundWind;
  const dealer = ctx.seatWind === 0;
  const allIds = [...ctx.concealed, ...ctx.melds.flatMap((m) => m.tiles)];
  const kinds = [...new Set(allIds.map(kindOf))];
  const suits = new Set(kinds.filter((k) => k < 27).map(suitOf));
  const honors = kinds.some(isHonor);
  let best = null;

  const consider = (yaku, fu, yakuman) => {
    let r;
    if (yakuman.length) {
      r = { yaku: yakuman.map((n) => [n, 13]), han: 13 * yakuman.length, fu: 0, yakuman: yakuman.length, base: 8000 * yakuman.length };
    } else {
      if (!yaku.length) return;
      const y = [...yaku];
      const count = (inds) => inds.reduce((s, i) => s + allIds.filter((t) => kindOf(t) === doraOf(i)).length, 0);
      const d = count(ctx.doraInd || []), red = allIds.filter(isRed).length;
      const u = ctx.riichi || ctx.doubleRiichi ? count(ctx.uraInd || []) : 0;
      if (d) y.push(["ドラ", d]);
      if (red) y.push(["赤ドラ", red]);
      if (u) y.push(["裏ドラ", u]);
      const han = y.reduce((s, x) => s + x[1], 0);
      r = { yaku: y, han, fu, yakuman: 0, base: basePoints(han, fu) };
    }
    r.limit = limitName(r.han, r.fu, r.yakuman);
    r.pay = payments(r.base, dealer, ctx.tsumo);
    if (!best || r.base > best.base || (r.base === best.base && (r.han > best.han || (r.han === best.han && r.fu > best.fu)))) best = r;
  };

  const common = [];
  if (ctx.doubleRiichi) common.push(["ダブル立直", 2]); else if (ctx.riichi) common.push(["立直", 1]);
  if (ctx.ippatsu) common.push(["一発", 1]);
  if (ctx.tsumo && closed) common.push(["門前清自摸和", 1]);
  if (ctx.last && !ctx.rinshan) common.push([ctx.tsumo ? "海底摸月" : "河底撈魚", 1]);
  if (ctx.rinshan) common.push(["嶺上開花", 1]);
  if (ctx.chankan) common.push(["槍槓", 1]);
  if (kinds.every((k) => !isYaochu(k))) common.push(["断幺九", 1]);
  if (suits.size === 1) common.push(honors ? ["混一色", closed ? 3 : 2] : ["清一色", closed ? 6 : 5]);
  const ym0 = [];
  if (ctx.first) ym0.push(dealer ? "天和" : "地和");
  if (!suits.size) ym0.push("字一色");
  if (kinds.every(isTerminal)) ym0.push("清老頭");
  if (kinds.every((k) => GREEN.has(k))) ym0.push("緑一色");
  const allYao = kinds.every(isYaochu);

  if (!melds.length) {
    if (shantenKokushi(c) === -1) { consider([], 0, [...ym0, "国士無双"]); return best; }
    if (shantenChiitoi(c) === -1) consider([...common, ["七対子", 2], ...(allYao ? [["混老頭", 2]] : [])], 25, ym0);
  }
  for (const d of decompose(c)) {
    if (d.sets.length + melds.length !== 4) continue;
    // 和了牌がどの部分に入ったか
    const places = [];
    if (d.pair === wk) places.push(-1);
    d.sets.forEach((s, i) => { if (s.t === "tri" ? s.k === wk : wk >= s.k && wk <= s.k + 2 && wk < 27 && suitOf(wk) === suitOf(s.k)) places.push(i); });
    for (const pl of new Set(places)) {
      const sets = [
        ...d.sets.map((s, i) => ({ ...s, open: s.t === "tri" && i === pl && !ctx.tsumo, meld: false, kan: false })),
        ...melds.map((m) => ({ t: m.type === "chi" ? "run" : "tri", k: m.k, open: m.type !== "ankan", meld: m.type !== "ankan", kan: /kan/.test(m.type) })),
      ];
      const runs = sets.filter((s) => s.t === "run"), tris = sets.filter((s) => s.t === "tri");
      const y = [...common], ym = [...ym0];
      // 符
      let wait = 0;
      if (pl === -1) wait = 2;
      else if (d.sets[pl].t === "run") {
        const s = d.sets[pl];
        if (wk === s.k + 1 || (wk === s.k + 2 && s.k % 9 === 0) || (wk === s.k && s.k % 9 === 6)) wait = 2;
      }
      let pairFu = 0;
      if (d.pair >= 31) pairFu = 2;
      if (d.pair === seatK) pairFu += 2;
      if (d.pair === roundK) pairFu += 2;
      const pinfu = closed && runs.length === 4 && !pairFu && !wait;
      let fu;
      if (pinfu) { y.push(["平和", 1]); fu = ctx.tsumo ? 20 : 30; }
      else {
        fu = 20 + wait + pairFu + (closed && !ctx.tsumo ? 10 : 0) + (ctx.tsumo ? 2 : 0);
        for (const s of tris) fu += 2 * (s.open ? 1 : 2) * (isYaochu(s.k) ? 2 : 1) * (s.kan ? 4 : 1);
        fu = Math.ceil(fu / 10) * 10;
        if (fu === 20) fu = 30; // 喰い平和形
      }
      // 役
      if (closed) {
        const rc = {}; runs.forEach((r) => (rc[r.k] = (rc[r.k] || 0) + 1));
        const pairs = Object.values(rc).reduce((s, n) => s + Math.floor(n / 2), 0);
        if (pairs === 2) y.push(["二盃口", 3]); else if (pairs === 1) y.push(["一盃口", 1]);
      }
      const hasTri = (k) => tris.some((s) => s.k === k), hasRun = (k) => runs.some((s) => s.k === k);
      ["白", "發", "中"].forEach((n, i) => { if (hasTri(31 + i)) y.push(["役牌 " + n, 1]); });
      if (hasTri(seatK)) y.push(["自風牌", 1]);
      if (hasTri(roundK)) y.push(["場風牌", 1]);
      for (let i = 0; i < 9; i++) {
        if (i < 7 && hasRun(i) && hasRun(i + 9) && hasRun(i + 18)) y.push(["三色同順", closed ? 2 : 1]);
        if (hasTri(i) && hasTri(i + 9) && hasTri(i + 18)) y.push(["三色同刻", 2]);
      }
      for (const o of [0, 9, 18]) if (hasRun(o) && hasRun(o + 3) && hasRun(o + 6)) y.push(["一気通貫", closed ? 2 : 1]);
      const outside = isYaochu(d.pair) && sets.every((s) => (s.t === "tri" ? isYaochu(s.k) : s.k % 9 === 0 || s.k % 9 === 6));
      if (allYao) y.push(["混老頭", 2]);
      else if (outside && runs.length) y.push(honors ? ["混全帯幺九", closed ? 2 : 1] : ["純全帯幺九", closed ? 3 : 2]);
      if (tris.length === 4) y.push(["対々和", 2]);
      const ankou = tris.filter((s) => !s.open).length;
      if (ankou === 4) ym.push("四暗刻"); else if (ankou === 3) y.push(["三暗刻", 2]);
      const kans = sets.filter((s) => s.kan).length;
      if (kans === 4) ym.push("四槓子"); else if (kans === 3) y.push(["三槓子", 2]);
      const drg = tris.filter((s) => s.k >= 31).length, wnd = tris.filter((s) => s.k >= 27 && s.k < 31).length;
      if (drg === 3) ym.push("大三元"); else if (drg === 2 && d.pair >= 31) y.push(["小三元", 2]);
      if (wnd === 4) ym.push("大四喜"); else if (wnd === 3 && d.pair >= 27 && d.pair < 31) ym.push("小四喜");
      if (!melds.length && suits.size === 1 && !honors) {
        const o = suitOf(wk) * 9;
        if ([3, 1, 1, 1, 1, 1, 1, 1, 3].every((n, i) => c[o + i] >= n)) ym.push("九蓮宝燈");
      }
      consider(y, fu, ym);
    }
  }
  return best;
}
