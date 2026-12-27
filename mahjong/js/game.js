// 対局の進行。盤面は {init, actions} だけから作り直せる(apply は state を書き換えて返す)
import { kindOf, isYaochu, countsOf, suitOf } from "./tiles.js";
import { shanten, waits } from "./shanten.js";
import { scoreWin } from "./score.js";

export const DEAD = 14;
export function shuffledWall(rnd = Math.random) {
  const w = Array.from({ length: 136 }, (_, i) => i);
  for (let i = 135; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [w[i], w[j]] = [w[j], w[i]]; }
  return w;
}
export function newGame({ length = "east", level = "normal", rnd } = {}) {
  const dealer0 = Math.floor((rnd || Math.random)() * 4); // 起家
  const g = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), date: Date.now(), length, level, first: dealer0, hands: [], final: null };
  g.hands.push({ init: { wind: 0, kyoku: 0, honba: 0, sticks: 0, dealer: dealer0, scores: [25000, 25000, 25000, 25000], wall: shuffledWall(rnd) }, actions: [] });
  return g;
}
export function newHand(init) {
  const s = {
    wind: init.wind, kyoku: init.kyoku, honba: init.honba, sticks: init.sticks, dealer: init.dealer, scores: [...init.scores], wall: init.wall,
    pos: 0, kans: 0, turn: init.dealer, drawn: null, rinshan: false, phase: "discard", pending: null, result: null, calls: 0, discards: 0, forbid: [],
    players: [0, 1, 2, 3].map(() => ({ hand: [], melds: [], river: [], riichi: false, double: false, ippatsu: false, temp: false, perm: false, kanKinds: 0 })),
  };
  for (let i = 0; i < 52; i++) s.players[(init.dealer + i) % 4].hand.push(init.wall[i]);
  s.pos = 52;
  draw(s);
  return s;
}
export const remaining = (s) => 136 - DEAD - s.kans - s.pos;
export const seatWind = (s, seat) => (seat - s.dealer + 4) % 4;
export const doraInds = (s) => Array.from({ length: s.kans + 1 }, (_, i) => kindOf(s.wall[126 + 2 * i]));
const uraInds = (s) => Array.from({ length: s.kans + 1 }, (_, i) => kindOf(s.wall[127 + 2 * i]));
export const isClosed = (p) => p.melds.every((m) => m.type === "ankan");

function draw(s, rinshan = false) {
  const p = s.players[s.turn];
  const t = rinshan ? s.wall[122 + s.kans - 1] : s.wall[s.pos++];
  p.hand.push(t); s.drawn = t; s.rinshan = rinshan; s.phase = "discard"; s.pending = null; s.forbid = [];
  p.temp = false;
}
function winOf(s, seat, tile, tsumo, chankan = false) {
  const p = s.players[seat];
  const concealed = tsumo ? p.hand : [...p.hand, tile];
  if (shanten(countsOf(concealed), p.melds.length) !== -1) return null;
  return scoreWin({
    concealed, melds: p.melds, winTile: tile, tsumo, seatWind: seatWind(s, seat), roundWind: s.wind,
    riichi: p.riichi, doubleRiichi: p.double, ippatsu: p.ippatsu, last: remaining(s) === 0, rinshan: tsumo && s.rinshan, chankan,
    first: tsumo && !s.calls && !p.river.length, doraInd: doraInds(s), uraInd: uraInds(s),
  });
}
export const waitsOf = (p) => waits(countsOf(p.hand), p.melds.length);
export function furiten(p, w = waitsOf(p)) {
  return p.temp || p.perm || p.river.some((r) => w.includes(kindOf(r.tile)));
}
const removeTile = (p, id) => { const i = p.hand.indexOf(id); if (i < 0) throw new Error("手牌にない牌 " + id); p.hand.splice(i, 1); };

// seat が今できること
export function legal(s, seat) {
  const out = [], p = s.players[seat];
  if (s.phase === "discard" && s.turn === seat) {
    const c = countsOf(p.hand), n = p.melds.length;
    if (s.drawn !== null && winOf(s, seat, s.drawn, true)) out.push({ t: "tsumo", seat });
    if (s.drawn !== null && !s.calls && !p.river.length && c.filter((x, k) => x && isYaochu(k)).length >= 9) out.push({ t: "kyuushu", seat });
    if (s.drawn !== null && s.kans < 4 && remaining(s) > 0) {
      for (let k = 0; k < 34; k++) if (c[k] === 4) {
        if (p.riichi) {
          if (kindOf(s.drawn) !== k) continue;
          const before = p.hand.filter((x) => x !== s.drawn), after = p.hand.filter((x) => kindOf(x) !== k);
          if (String(waits(countsOf(before), n)) !== String(waits(countsOf(after), n + 1))) continue;
        }
        out.push({ t: "ankan", seat, kind: k });
      }
      if (!p.riichi) for (const m of p.melds) if (m.type === "pon") {
        const t = p.hand.find((x) => kindOf(x) === kindOf(m.tiles[0]));
        if (t !== undefined) out.push({ t: "kakan", seat, tile: t });
      }
    }
    if (p.riichi) { out.push({ t: "discard", seat, tile: s.drawn }); return out; }
    const canR = isClosed(p) && s.scores[seat] >= 1000 && remaining(s) >= 4 && s.drawn !== null && shanten(c, n) <= 0;
    for (const id of p.hand) {
      if (s.forbid.includes(kindOf(id))) continue;
      out.push({ t: "discard", seat, tile: id });
      if (canR) { const c2 = [...c]; c2[kindOf(id)]--; if (waits(c2, n).length) out.push({ t: "discard", seat, tile: id, riichi: true }); }
    }
    return out;
  }
  if (s.phase === "react" && s.pending.need.includes(seat) && !(seat in s.pending.resp)) return s.pending.opts[seat];
  return out;
}
export function reactOptions(s, seat) {
  const { tile, from, kind } = s.pending, p = s.players[seat], k = kindOf(tile), out = [];
  const w = waitsOf(p);
  if (w.includes(k) && !furiten(p, w) && winOf(s, seat, tile, false, kind === "kakan")) out.push({ t: "react", seat, a: "ron" });
  if (kind === "discard" && !p.riichi && remaining(s) > 0) {
    const same = p.hand.filter((x) => kindOf(x) === k);
    const okAfter = (use, forb) => p.hand.some((x) => !use.includes(x) && !forb.includes(kindOf(x)));
    const variants = (lists) => { // 赤を使う・使わないの両方を出す
      const res = []; const seen = new Set();
      for (const a of lists[0]) for (const b of lists[1]) if (a !== b) {
        const key = [a, b].map((x) => kindOf(x) + ([16, 52, 88].includes(x) ? "r" : "")).sort().join();
        if (!seen.has(key)) { seen.add(key); res.push([a, b]); }
      }
      return res;
    };
    if (same.length >= 2) for (const use of variants([same, same])) if (okAfter(use, [k])) out.push({ t: "react", seat, a: "pon", use });
    if (same.length === 3 && s.kans < 4) out.push({ t: "react", seat, a: "kan", use: same });
    if ((from + 1) % 4 === seat && k < 27) {
      for (const [x, y] of [[-2, -1], [-1, 1], [1, 2]]) {
        const a = k + x, b = k + y;
        if (a < 0 || b > 26 || suitOf(a) !== suitOf(k) || suitOf(b) !== suitOf(k)) continue;
        const A = p.hand.filter((z) => kindOf(z) === a), B = p.hand.filter((z) => kindOf(z) === b);
        if (!A.length || !B.length) continue;
        const forb = kuikae(k, a, b);
        for (const use of variants([A, B])) if (okAfter(use, forb)) out.push({ t: "react", seat, a: "chi", use });
      }
    }
  }
  if (out.length) out.push({ t: "react", seat, a: "pass" });
  return out;
}
function kuikae(k, a, b) {
  const f = [k];
  if (a === k + 1 && b === k + 2 && k % 9 <= 5) f.push(k + 3);
  if (a === k - 2 && b === k - 1 && k % 9 >= 3) f.push(k - 3);
  return f;
}
function openReact(s, tile, from, kind) {
  s.phase = "react";
  s.pending = { tile, from, kind, resp: {}, opts: {}, need: [] };
  for (let i = 1; i < 4; i++) { const seat = (from + i) % 4, o = reactOptions(s, seat); if (o.length) { s.pending.opts[seat] = o; s.pending.need.push(seat); } }
  if (!s.pending.need.length) resolve(s);
}
function breakTurn(s) { s.calls++; for (const p of s.players) p.ippatsu = false; }

export function apply(s, a) {
  const p = s.players[a.seat];
  if (s.phase === "end") throw new Error("局は終わっています");
  switch (a.t) {
    case "discard": {
      if (s.phase !== "discard" || s.turn !== a.seat) throw new Error("手番ではありません");
      const tsumogiri = a.tile === s.drawn;
      removeTile(p, a.tile);
      p.ippatsu = false; p.temp = false;
      p.river.push({ tile: a.tile, tsumogiri, riichi: !!a.riichi, called: null, no: s.discards++ });
      if (a.riichi) { p.pendingRiichi = true; p.double = !s.calls && p.river.length === 1; }
      s.drawn = null;
      openReact(s, a.tile, a.seat, "discard");
      break;
    }
    case "tsumo": {
      const r = winOf(s, a.seat, s.drawn, true);
      if (!r) throw new Error("和了できません");
      finishWin(s, [{ seat: a.seat, from: null, tile: s.drawn, score: r }]);
      break;
    }
    case "ankan": {
      const tiles = p.hand.filter((x) => kindOf(x) === a.kind);
      p.hand = p.hand.filter((x) => kindOf(x) !== a.kind);
      p.melds.push({ type: "ankan", tiles, from: a.seat, called: null });
      breakTurn(s); s.kans++; draw(s, true);
      break;
    }
    case "kakan": {
      removeTile(p, a.tile);
      const m = p.melds.find((x) => x.type === "pon" && kindOf(x.tiles[0]) === kindOf(a.tile));
      m.type = "kakan"; m.tiles = [...m.tiles, a.tile];
      openReact(s, a.tile, a.seat, "kakan");
      break;
    }
    case "kyuushu": finishDraw(s, "九種九牌", true); break;
    case "react":
      if (s.phase !== "react" || !s.pending.need.includes(a.seat)) throw new Error("今は選べません");
      s.pending.resp[a.seat] = a;
      if (s.pending.need.every((x) => x in s.pending.resp)) resolve(s);
      break;
    default: throw new Error("不明な行動");
  }
  return s;
}
function resolve(s) {
  const { tile, from, kind, resp, need } = s.pending, k = kindOf(tile);
  const order = [1, 2, 3].map((i) => (from + i) % 4);
  const rons = order.filter((x) => resp[x]?.a === "ron");
  if (rons.length) {
    s.players[from].pendingRiichi = false; // 宣言牌で放銃した時は供託しない
    const wins = rons.map((seat) => ({ seat, from, tile, score: winOf(s, seat, tile, false, kind === "kakan") }));
    return finishWin(s, wins);
  }
  for (const seat of order) { // 見逃しのフリテン
    const p = s.players[seat];
    if (waitsOf(p).includes(k)) { p.temp = true; if (p.riichi) p.perm = true; }
  }
  const dp = s.players[from];
  if (kind === "kakan") { breakTurn(s); s.kans++; s.turn = from; return draw(s, true); }
  if (dp.pendingRiichi) { dp.pendingRiichi = false; dp.riichi = true; dp.ippatsu = true; s.scores[from] -= 1000; s.sticks++; }
  const call = need.map((x) => resp[x]).find((r) => r.a === "pon" || r.a === "kan") || need.map((x) => resp[x]).find((r) => r.a === "chi");
  if (call) {
    const p = s.players[call.seat];
    call.use.forEach((id) => removeTile(p, id));
    const type = call.a === "kan" ? "minkan" : call.a;
    p.melds.push({ type, tiles: [...call.use, tile].sort((x, y) => x - y), from, called: tile });
    dp.river[dp.river.length - 1].called = call.seat;
    breakTurn(s);
    s.turn = call.seat; s.drawn = null; s.pending = null; s.phase = "discard"; s.forbid = [];
    if (call.a === "kan") { s.kans++; draw(s, true); }
    else s.forbid = call.a === "chi" ? kuikae(k, ...call.use.map(kindOf).sort((x, y) => x - y)) : [k];
    return;
  }
  if (remaining(s) <= 0) return finishDraw(s, "流局", false);
  s.turn = (from + 1) % 4;
  draw(s);
}
function finishWin(s, wins) {
  const delta = [0, 0, 0, 0];
  wins.forEach((w, i) => {
    const { pay } = w.score, honba = i === 0 ? s.honba : 0;
    if (w.from === null) {
      for (let x = 0; x < 4; x++) if (x !== w.seat) {
        const v = (pay.all ?? (x === s.dealer ? pay.oya : pay.ko)) + honba * 100;
        delta[x] -= v; delta[w.seat] += v;
      }
    } else { const v = pay.ron + honba * 300; delta[w.from] -= v; delta[w.seat] += v; }
    w.gain = delta[w.seat];
  });
  delta[wins[0].seat] += s.sticks * 1000;
  endHand(s, { type: "win", wins, delta, ura: wins.some((w) => s.players[w.seat].riichi) ? uraInds(s) : [], renchan: wins.some((w) => w.seat === s.dealer), sticks: 0 });
}
function finishDraw(s, reason, abort) {
  const delta = [0, 0, 0, 0];
  const tenpai = abort ? [] : [0, 1, 2, 3].filter((x) => waitsOf(s.players[x]).length);
  if (tenpai.length && tenpai.length < 4) for (let x = 0; x < 4; x++) delta[x] = tenpai.includes(x) ? 3000 / tenpai.length : -3000 / (4 - tenpai.length);
  endHand(s, { type: "draw", reason, tenpai, delta, renchan: abort || tenpai.includes(s.dealer), sticks: s.sticks });
}
function endHand(s, r) {
  s.phase = "end"; s.pending = null;
  r.before = [...s.scores];
  s.scores = s.scores.map((x, i) => x + r.delta[i]);
  s.result = r;
}
export const ranking = (g, scores) => [0, 1, 2, 3].sort((a, b) => scores[b] - scores[a] || ((a - g.first + 4) % 4) - ((b - g.first + 4) % 4));
// 次の局の init。対局終了なら null を返し g.final を入れる
export function nextHand(g, s, rnd) {
  const r = s.result, last = (g.length === "east" ? 0 : 1) === s.wind && s.kyoku === 3;
  const top = ranking(g, s.scores)[0];
  const over = s.scores.some((x) => x < 0) || (last && (!r.renchan || (r.type === "win" ? r.wins.some((w) => w.seat === s.dealer) && top === s.dealer : r.reason === "流局" && top === s.dealer)));
  if (over) {
    const sc = [...s.scores]; sc[top] += r.sticks * 1000;
    g.final = { scores: sc, rank: ranking(g, sc) };
    return null;
  }
  const init = { scores: [...s.scores], sticks: r.sticks, honba: r.renchan || r.type === "draw" ? s.honba + 1 : 0, wall: shuffledWall(rnd) };
  if (r.renchan) Object.assign(init, { wind: s.wind, kyoku: s.kyoku, dealer: s.dealer });
  else Object.assign(init, { wind: s.wind + (s.kyoku === 3 ? 1 : 0), kyoku: (s.kyoku + 1) % 4, dealer: (s.dealer + 1) % 4 });
  g.hands.push({ init, actions: [] });
  return init;
}
export function replay(hand, n = hand.actions.length) {
  const s = newHand(hand.init);
  for (let i = 0; i < n; i++) apply(s, hand.actions[i]);
  return s;
}
export const isLastHand = (g, s) => s.wind === (g.length === "east" ? 0 : 1) && s.kyoku === 3;
