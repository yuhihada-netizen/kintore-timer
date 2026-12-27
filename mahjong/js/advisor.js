// 助言の計算。入力は viewOf の結果(見える情報)だけ
import { kindOf, isRed, isHonor, isYaochu, countsOf, doraOf, kindName, tileName, suitOf, numOf, HONORS, SUITS } from "./tiles.js";
import { shanten, ukeire, waits } from "./shanten.js";
import { scoreWin } from "./score.js";
import { relName, rankOf } from "./view.js";

const NEXT_U = [5.5, 14, 21, 28, 35, 42, 48]; // その段階での標準的な受け入れ枚数
const HAN_PT = [0, 1000, 2000, 3900, 7700, 8000, 12000, 12000, 16000, 16000, 16000, 24000, 24000, 32000];
const hanPoints = (h, dealer) => { const i = Math.min(13, Math.max(0, h)), f = Math.floor(i); return (HAN_PT[f] + (HAN_PT[Math.min(13, f + 1)] - HAN_PT[f]) * (i - f)) * (dealer ? 1.5 : 1); };

// 攻めと守りのつり合い(bot 同士の対局で調整した値)
export const P = { turnRisk: 0.055, stop: 0, foldKeep: 0.55, back: 0.18, riichi: 200 };

/* ---------- 相手の危険 ---------- */
export function threatsOf(v) {
  const doraK = v.doraInd.map(doraOf), out = [];
  for (const p of v.players) {
    if (p.seat === v.seat) continue;
    const open = p.melds.filter((m) => m.type !== "ankan");
    const mt = p.melds.flatMap((m) => m.tiles);
    const vd = mt.filter((t) => doraK.includes(kindOf(t))).length + mt.filter(isRed).length;
    const yakuhai = p.melds.filter((m) => { const k = kindOf(m.tiles[0]); return m.type !== "chi" && (k >= 31 || k === 27 + p.wind || k === 27 + v.wind); }).length;
    const turn = p.river.length;
    let level = 0, why = "";
    if (p.riichi || p.riichiPending) { level = 1; why = "リーチ"; }
    else if (open.length >= 3) { level = 0.65; why = "3つ以上鳴いている"; }
    else if (open.length === 2) { level = turn >= 9 ? 0.45 : 0.25; why = "2つ鳴いている"; }
    else if (open.length === 1) { level = turn >= 12 ? 0.25 : 0.1; why = "1つ鳴いている"; }
    else level = turn >= 12 ? 0.12 : turn >= 8 ? 0.05 : 0.01;
    if (open.length && vd >= 2) { level = Math.min(0.8, level + 0.15); why += "・ドラを" + vd + "枚見せている"; }
    const han = p.riichi || p.riichiPending ? 3.1 : open.length ? Math.max(1.5, 1 + vd + yakuhai * 0.7) : 2.5;
    out.push({ seat: p.seat, level, why, loss: hanPoints(han, p.wind === 0), riichi: p.riichi || p.riichiPending, open: open.length, dora: vd, strong: level >= 0.25 });
  }
  return out;
}
// seat に対する牌 k の放銃率のめやす(聴牌している時)と根拠
export function tileDanger(v, seat, k) {
  const p = v.players[seat];
  const own = new Set(p.river.map((r) => kindOf(r.tile)));
  if (own.has(k)) return { rate: 0, tag: "現物", note: `${relName(seat, v.seat)}が捨てた牌(現物)` };
  // リーチ後に他の人が捨てて通った牌
  if (passedAfterRiichi(v, seat).has(k)) return { rate: 0, tag: "現物", note: `${relName(seat, v.seat)}のリーチ後に通った牌` };
  const left = v.left[k], dora = v.doraInd.map(doraOf).includes(k) ? 1.5 : 1;
  if (isHonor(k)) {
    const val = k >= 31 || k === 27 + p.wind || k === 27 + v.wind;
    const seen = 4 - left; // 自分の分も含む
    const rate = left === 0 ? 0.001 : seen >= 3 ? 0.008 : seen === 2 ? 0.03 : val ? 0.075 : 0.05;
    return { rate: rate * dora, tag: seen >= 3 ? "ほぼ安全" : seen === 2 ? "2枚見えている字牌" : "あまり見えていない字牌", note: `すでに${seen}枚見えている牌` };
  }
  const n = numOf(k), base = k - n + 1;
  const has = (m) => m >= 1 && m <= 9 && own.has(base + m - 1);
  const wall = (m) => m >= 1 && m <= 9 && v.left[base + m - 1] === 0;
  // 両面で当たる形 (n+1,n+2)→相方 n+3, (n-1,n-2)→相方 n-3
  const lowOpen = n >= 4 && !has(n - 3) && !wall(n - 1) && !wall(n - 2);
  const highOpen = n <= 6 && !has(n + 3) && !wall(n + 1) && !wall(n + 2);
  const sides = (lowOpen ? 1 : 0) + (highOpen ? 1 : 0);
  const byWall = (n >= 4 && (wall(n - 1) || wall(n - 2))) || (n <= 6 && (wall(n + 1) || wall(n + 2)));
  let rate, tag;
  if (!sides) { rate = n === 1 || n === 9 ? 0.02 : n === 2 || n === 8 ? 0.035 : 0.045; tag = byWall ? "壁で両面なし" : "スジ"; }
  else if (sides === 2) { rate = 0.13; tag = "無スジ(真ん中)"; }
  else { rate = n === 1 || n === 9 ? 0.055 : n === 2 || n === 8 ? 0.07 : 0.09; tag = n >= 4 && n <= 6 ? "片スジ" : "無スジ"; }
  if (dora > 1) tag += "だがドラ";
  return { rate: rate * dora, tag, note: tag };
}
function passedAfterRiichi(v, seat) {
  const p = v.players[seat], out = new Set();
  const at = p.river.findIndex((r) => r.riichi);
  if (at < 0) return out;
  // 捨てた順番は記録にある通算番号で比べる
  const order = p.river[at].no;
  if (order === undefined) return out;
  for (const q of v.players) if (q.seat !== seat) for (const r of q.river) if (r.no > order) out.add(kindOf(r.tile));
  return out;
}
export function dangerOf(v, threats, k) {
  let cost = 0, worst = null;
  for (const t of threats) {
    const d = tileDanger(v, t.seat, k), c = t.level * d.rate * t.loss;
    cost += c;
    if (t.strong && (!worst || d.rate * t.level > worst.rate * worst.level)) worst = { ...d, seat: t.seat, level: t.level };
  }
  const label = !worst ? null : worst.rate <= 0.01 ? "安全" : worst.rate < 0.06 ? "注意" : "危険";
  return { cost, worst, label };
}

/* ---------- 手の価値と和了率 ---------- */
const memoW = new Map();
// s: シャンテン, u: 今の受け入れ, T: 残り巡目, un: 見えない牌の数, sp: 鳴きの速さ, ronX: ロンの倍率, live: 1巡ごとに局が続く率
function winRate(s, u, T, un, sp, ronX, live, nextU) {
  if (T <= 0 || u <= 0) return 0;
  const key = [s, u, T, un >> 2, sp, ronX, live, nextU ? Math.round(nextU) : 0].join();
  const hit = memoW.get(key);
  if (hit !== undefined) return hit;
  const us = Array.from({ length: s + 1 }, (_, i) => (i === s ? u : i === s - 1 && nextU ? nextU : NEXT_U[Math.min(i, 6)]));
  let st = new Array(s + 2).fill(0); st[s + 1] = 1; // st[i+1] = シャンテン i の確率, st[0] = 和了
  let alive = 1, win = 0;
  for (let t = 0; t < T; t++) {
    const ns = new Array(s + 2).fill(0);
    for (let i = 0; i <= s; i++) {
      const p = Math.min(0.9, (us[i] / Math.max(20, un)) * (i === 0 ? ronX : sp));
      ns[i + 1] += st[i + 1] * (1 - p);
      if (i === 0) win += alive * st[1] * p; else ns[i] += st[i + 1] * p;
    }
    st = ns; alive *= live;
  }
  if (memoW.size > 50000) memoW.clear();
  memoW.set(key, win);
  return win;
}
const DRG = [31, 32, 33];
// 手から見込める翻。戻り値 {han, yaku:[文], hasYaku}
function estimate(v, ids, melds, s) {
  const c = countsOf([...ids, ...melds.flatMap((m) => m.tiles)]), all = [...ids, ...melds.flatMap((m) => m.tiles)];
  const closed = melds.every((m) => m.type === "ankan");
  const me = v.players[v.seat];
  let han = 0, sure = 0; const yaku = [];
  if (closed) { han += 1; sure = 1; yaku.push("リーチ"); han += 0.45; } // 一発・裏・ツモの分
  const valued = [...DRG, 27 + me.wind, 27 + v.wind];
  valued.forEach((k, i) => {
    if (i === 4 && k === valued[3]) { if (c[k] >= 3) han += 1; return; }
    if (c[k] >= 3) { han += 1; sure = 1; yaku.push("役牌 " + HONORS[k - 27]); }
    else if (c[k] === 2 && v.left[k] > 0) { const q = v.left[k] === 2 ? 0.5 : 0.25; han += q; sure = Math.max(sure, q * 1.3); yaku.push(HONORS[k - 27] + "を3枚にする"); }
  });
  const yao = all.filter((t) => isYaochu(kindOf(t))).length;
  const meldYao = melds.some((m) => m.tiles.some((t) => isYaochu(kindOf(t))));
  if (!meldYao) {
    const q = yao === 0 ? 1 : yao <= 2 ? 0.6 : yao <= 4 ? 0.2 : 0;
    if (q) { han += q * (closed && yao ? 0.6 : 1); sure = Math.max(sure, yao === 0 ? 1 : yao <= Math.max(1, s) + 1 ? 0.85 : q); if (q >= 0.6) yaku.push("タンヤオ"); }
  }
  // 染め手
  const bySuit = [0, 0, 0, 0]; all.forEach((t) => bySuit[suitOf(kindOf(t))]++);
  const main = bySuit.indexOf(Math.max(...bySuit.slice(0, 3)));
  const off = bySuit[0] + bySuit[1] + bySuit[2] - bySuit[main];
  const meldOk = melds.every((m) => { const x = suitOf(kindOf(m.tiles[0])); return x === main || x === 3; });
  if (meldOk && off <= 2) { const q = off === 0 ? 1 : off === 1 ? 0.6 : 0.3; han += (closed ? 3 : 2) * q; sure = Math.max(sure, off === 0 ? 1 : off <= s ? 0.8 : q); yaku.push(`${SUITS[main]}の染め手`); }
  // 対々和
  const pairs = c.filter((n) => n >= 2).length, chi = melds.some((m) => m.type === "chi");
  if (!chi && !closed && pairs >= 5) { han += 1.4; sure = Math.max(sure, 0.7); yaku.push("対々和"); }
  const dk = v.doraInd.map(doraOf);
  const dora = dk.reduce((a, k) => a + c[k], 0) + all.filter(isRed).length;
  han += dora * 0.92;
  if (dora) yaku.push("ドラ" + dora);
  return { han, sure: closed ? 1 : sure, yaku, dora, closed };
}
const live = (threats) => 0.955 - 0.045 * threats.filter((t) => t.riichi).length - 0.02 * threats.filter((t) => !t.riichi && t.strong).length;

// 13枚の形(打牌後)を評価する
export function evalHand(v, ids, melds, ctx, opt = {}) {
  const c = countsOf(ids), n = melds.length;
  let s = shanten(c, n);
  const un = v.left.reduce((a, b) => a + b, 0);
  const T = Math.max(0, Math.floor(v.remaining / 4));
  const closed = melds.every((m) => m.type === "ankan"), dealer = v.players[v.seat].wind === 0;
  const uk = ukeire(c, n, v.left, s), est = estimate(v, ids, melds, s);
  let value = hanPoints(est.han, dealer) * est.sure, win, next = 0, info = null;
  const lv = live(ctx.threats), sp = closed ? 1.05 : 1.7;
  if (s === 0) {
    const w = waits(c, n), river = v.players[v.seat].river.map((r) => kindOf(r.tile));
    const fur = w.some((k) => river.includes(k)) || (opt.discarded !== undefined && w.includes(opt.discarded));
    const riichi = closed && (opt.riichi ?? true);
    let tot = 0, sum = 0, ronOk = 0;
    for (const k of w) {
      const m = v.left[k]; if (!m) continue;
      const ctxS = { concealed: [...ids, k * 4 + 1], melds, winTile: k * 4 + 1, tsumo: false, seatWind: v.players[v.seat].wind, roundWind: v.wind, riichi, doraInd: v.doraInd, uraInd: [] };
      let r = scoreWin(ctxS), x = 0;
      if (r) { x = r.pay.total; ronOk += m; } else { r = scoreWin({ ...ctxS, tsumo: true }); x = r ? r.pay.total * 0.25 : 0; }
      tot += m; sum += m * x;
    }
    value = tot ? (sum / tot) * (riichi ? 1.3 : 1) : 0;
    const ronX = fur || !ronOk ? 1 : riichi ? 2.3 : closed ? 2.9 : 2.7;
    win = winRate(0, tot, T, un, sp, ronX, lv);
    info = { waits: w, waitN: tot, furiten: fur, riichi, noYaku: !ronOk && tot > 0 };
  } else {
    if (opt.deep && s === 1) next = lookahead(v, c, n, uk);
    win = winRate(s, uk.total, T, un, sp, closed ? 2.3 : 2.7, lv, next);
  }
  return { shanten: s, ukeire: uk.list, ukeN: uk.total, win, value, est, next, closed, info };
}
// テンパイの形で、待ちごとの点数。ids は打牌後の手牌
export function waitScores(v, ids, melds, riichi) {
  const base = (k, tsumo) => scoreWin({ concealed: [...ids, k * 4 + 1], melds, winTile: k * 4 + 1, tsumo, seatWind: v.players[v.seat].wind, roundWind: v.wind, riichi, doraInd: v.doraInd, uraInd: [] });
  return waits(countsOf(ids), melds.length).map((k) => ({ kind: k, left: v.left[k], ron: base(k, false), tsumo: base(k, true) }));
}
// 1枚で持っている時の伸びしろ(真ん中ほど横に伸びる。役牌は重なると役になる)
export function flex(v, k) {
  if (isHonor(k)) {
    const w = v.players[v.seat].wind, val = (k >= 31) + (k === 27 + w) + (k === 27 + v.wind);
    return v.left[k] >= 2 ? 0.4 + val * 1.2 : 0;
  }
  const n = numOf(k);
  return n === 1 || n === 9 ? 1.2 : n === 2 || n === 8 ? 2.2 : 3.4;
}
function lookahead(v, c, n, uk) { // 1シャンテン: 聴牌した時の待ちの枚数の平均
  let sum = 0;
  for (const { kind, n: m } of uk.list) {
    c[kind]++; let best = 0;
    for (let d = 0; d < 34; d++) if (c[d] && d !== kind) {
      c[d]--;
      if (shanten(c, n) === 0) { let w = 0; for (const k of waits(c, n)) w += v.left[k]; if (w > best) best = w; }
      c[d]++;
    }
    c[kind]--; sum += best * m;
  }
  return uk.total ? sum / uk.total : 0;
}

/* ---------- 局面の読み ---------- */
function situation(v) {
  const rank = rankOf(v), my = v.scores[v.seat], sorted = [...v.scores].sort((a, b) => b - a);
  const late = v.isLast || (v.length === "south" && v.wind === 1 && v.kyoku >= 2) || (v.length === "east" && v.kyoku >= 2);
  let risk = 1, gain = 1, note = "";
  if (v.isLast) {
    if (rank === 1) { risk = my - sorted[1] > 8000 ? 1.2 : 1.4; gain = 0.9; note = "オーラスのトップ目。安くても上がれば勝ちで、振り込みは避けたい"; }
    else if (rank === 4) { risk = 0.65; gain = 1.15; note = "オーラスのラス目。失うものが少ないので、普段より攻めてよい"; }
    else note = `オーラス。上の順位まで${sorted[rank - 2] - my}点差`;
  } else if (late) {
    if (rank === 1 && my - sorted[1] >= 8000) { risk = 1.2; note = "終盤で大きくリード。無理をしない"; }
    else if (rank === 4) { risk = 0.85; note = "終盤で最下位。少し攻めを強める"; }
  }
  return { rank, risk, gain, note, up: rank > 1 ? sorted[rank - 2] - my : 0, lead: rank === 1 ? my - sorted[1] : 0 };
}
export function context(v) {
  const threats = threatsOf(v);
  return { threats, sit: situation(v), strong: threats.filter((t) => t.strong).sort((a, b) => b.level - a.level) };
}
function pushFold(v, ctx, e, k, restIds) {
  const { threats, sit } = ctx;
  const d = k === null ? { cost: 0, worst: null, label: null } : dangerOf(v, threats, k);
  const T = Math.floor(v.remaining / 4), turns = Math.min(T, e.shanten === 0 ? 5 : 4 + e.shanten);
  let perTurn = 0;
  for (const t of threats) perTurn += t.level * t.loss * P.turnRisk;
  // 自分が上がれば、相手の上がり(ツモの支払いなど)も防げる
  const stop = threats.reduce((a, t) => a + t.level * t.loss, 0) * P.stop + 500;
  const push = e.win * (e.value * sit.gain + stop) - (d.cost + perTurn * turns * (0.45 + 0.15 * Math.min(3, e.shanten))) * sit.risk;
  // 降りる場合: 残りの手の安全な牌の数で将来の危険が変わる
  const costs = restIds.map((t) => dangerOf(v, threats, kindOf(t)).cost).sort((a, b) => a - b);
  const need = Math.min(T, 5); let future = 0;
  for (let i = 0; i < need; i++) future += (costs[i] ?? 0) * P.foldKeep;
  const fold = -(d.cost + future) * sit.risk;
  return { push, fold, ev: Math.max(push, fold), folding: fold > push, danger: d };
}

/* ---------- 全部の選択肢を評価する ---------- */
export function analyze(v, { deep = true } = {}) {
  const ctx = context(v), me = v.players[v.seat], opts = [];
  if (!v.options.length) return null;
  if (v.phase === "discard") {
    const seen = new Set();
    for (const a of v.options) {
      if (a.t === "tsumo") { opts.push({ action: a, ev: 1e6 }); continue; }
      if (a.t !== "discard") continue;
      const key = kindOf(a.tile) + (isRed(a.tile) ? "r" : "") + (a.riichi ? "R" : "");
      if (seen.has(key)) continue; seen.add(key);
      const rest = v.hand.filter((x) => x !== a.tile);
      const e = evalHand(v, rest, me.melds, ctx, { deep, riichi: me.riichi || !!a.riichi, discarded: kindOf(a.tile) });
      const pf = pushFold(v, ctx, e, kindOf(a.tile), rest);
      if (a.riichi) { pf.push -= P.riichi + ctx.strong.length * 350; pf.ev = pf.push; pf.folding = false; }
      opts.push({ action: a, e, ...pf });
    }
    // 手を遅らせる打牌の損、孤立した牌の伸びしろ
    const minS = Math.min(...opts.filter((o) => o.e).map((o) => o.e.shanten)), early = Math.min(1, v.remaining / 60);
    for (const o of opts) if (o.e) {
      o.back = o.e.shanten - minS;
      if (o.back > 0) o.push -= o.e.win * o.e.value * P.back * o.back;
      if (o.e.shanten > 0) o.push -= flex(v, kindOf(o.action.tile)) * 14 * early;
      o.ev = o.folding || o.fold > o.push ? Math.max(o.fold, o.push) : o.push;
      o.folding = !o.action.riichi && o.fold > o.push;
    }
    const base = Math.max(...opts.filter((o) => o.e).map((o) => o.ev), -1e9);
    for (const a of v.options) if (a.t === "ankan" || a.t === "kakan") {
      const k = a.t === "ankan" ? a.kind : kindOf(a.tile);
      const rest = v.hand.filter((x) => kindOf(x) !== k);
      const melds = a.t === "ankan" ? [...me.melds, { type: "ankan", tiles: [0, 1, 2, 3].map((i) => k * 4 + i) }] : me.melds;
      const s0 = shanten(countsOf(v.hand), me.melds.length), s1 = shanten(countsOf(rest), melds.length);
      const ok = s1 <= Math.max(0, s0) && !ctx.strong.length && s1 <= 2;
      opts.push({ action: a, ev: base + (me.riichi ? 150 : ok ? 200 : -900), kan: true, kanOk: ok, danger: { cost: 0 } });
    }
    if (v.options.some((a) => a.t === "kyuushu")) {
      const s = shanten(countsOf(v.hand), 0);
      opts.push({ action: v.options.find((a) => a.t === "kyuushu"), ev: s >= 4 ? base + 400 : base - 400 });
    }
  } else {
    const now = evalHand(v, v.hand, me.melds, ctx, { deep });
    const pf0 = pushFold(v, ctx, now, null, v.hand);
    for (const a of v.options) {
      if (a.a === "ron") { opts.push({ action: a, ev: 1e6 }); continue; }
      if (a.a === "pass") { opts.push({ action: a, e: now, ...pf0 }); continue; }
      const melds = [...me.melds, { type: a.a === "kan" ? "minkan" : a.a, tiles: [...a.use, v.pending.tile] }];
      const rest = v.hand.filter((x) => !a.use.includes(x));
      if (a.a === "kan") { opts.push({ action: a, e: now, ...pf0, ev: pf0.ev - 700, kan: true }); continue; }
      let best = null;
      const seen = new Set();
      for (const t of rest) {
        const k = kindOf(t); if (seen.has(k)) continue; seen.add(k);
        if (a.a === "pon" && k === kindOf(v.pending.tile)) continue;
        const r2 = rest.filter((x) => x !== t);
        const e = evalHand(v, r2, melds, ctx, { discarded: k });
        const pf = pushFold(v, ctx, e, k, r2);
        if (!best || pf.ev > best.ev) best = { e, ...pf, then: t };
      }
      if (best) {
        const loose = best.e.est.sure < 0.5 && best.e.shanten > 0 ? 600 : 0; // 役が見えない鳴き
        opts.push({ action: a, ...best, ev: best.ev - 120 - loose, noYaku: loose > 0 });
      }
    }
  }
  opts.sort((x, y) => y.ev - x.ev);
  const best = opts[0];
  const T = Math.floor(v.remaining / 4);
  let mode = "attack";
  if (best.ev < 1e6 && best.e) {
    if (best.folding && ctx.strong.length) mode = "defend";
    else if (ctx.strong.length && best.push - best.fold < 900) mode = "watch";
    else if (!ctx.strong.length && best.e.shanten >= 3 && T <= 9) mode = "watch";
  }
  return { options: opts, best, mode, ctx, phase: v.phase };
}
export const MODE = { attack: "攻める場面", watch: "様子を見る場面", defend: "守る場面" };
export const sameAction = (a, b) => a.t === b.t && a.a === b.a && !!a.riichi === !!b.riichi && a.kind === b.kind &&
  (a.tile === undefined || (kindOf(a.tile) === kindOf(b.tile) && isRed(a.tile) === isRed(b.tile))) && (!a.use || a.use.map((x) => kindOf(x) + (isRed(x) ? "r" : "")).sort().join() === b.use.map((x) => kindOf(x) + (isRed(x) ? "r" : "")).sort().join());
export const findOption = (an, a) => an.options.find((o) => sameAction(o.action, a));
// 評価: 差が小さければ「どちらも有力」
export function grade(an, action) {
  const o = findOption(an, action);
  if (!o || o === an.best) return { level: "best", loss: 0 };
  const loss = Math.min(20000, an.best.ev - o.ev);
  const tol = Math.max(90, 0.05 * Math.min(5000, Math.abs(an.best.ev)));
  return { level: loss <= tol ? "even" : loss <= Math.max(200, Math.min(450, 0.3 * Math.abs(an.best.ev))) ? "close" : "miss", loss: Math.round(loss) };
}
export function actionName(a, v) {
  if (a.t === "discard") return (a.riichi ? "リーチして " : "") + tileName(a.tile) + (a.riichi ? " を切る" : "");
  if (a.t === "tsumo") return "ツモ(上がる)";
  if (a.t === "kyuushu") return "九種九牌で流す";
  if (a.t === "ankan") return kindName(a.kind) + "をカン";
  if (a.t === "kakan") return kindName(kindOf(a.tile)) + "を加えてカン";
  return { ron: "ロン(上がる)", pass: "鳴かない", pon: "ポン", chi: "チー", kan: "カン" }[a.a] + (a.use && a.a === "chi" ? `(${a.use.map(tileName).join("・")}で)` : "");
}
