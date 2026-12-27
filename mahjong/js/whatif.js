// 「もし○○なら」の盤面を作って計算し直す。元の盤面は変えない。使うのは見えている情報と、質問で仮定した条件だけ
import { kindOf, isRed, parseCode, tileCode, kindCode, doraOf, HONORS } from "./tiles.js";
import { reactOptions, remaining, DEAD } from "./game.js";
import { viewOf, relName } from "./view.js";
import { analyze } from "./advisor.js";

const SEATS = ["あなた", "下家", "対面", "上家"];
const tiles = { type: "string", description: "牌の並び。例: [5m][0p][東] または 234m067p東東。0は赤5" };
const one = { type: "string", description: "牌1枚。例: 5m、0p(赤5)、東" };
const melds = "鳴き1つを「種類:牌」で書く。種類は chi・pon・minkan・ankan。例: [\"pon:白白白\", \"chi:234m\"]";
// 決まり: 入れ子は8段まで、項目名は英数字だけ、全体で4KBまで。外れると質問そのものが受け付けられない
export const TOOL = {
  name: "calculate_what_if",
  description: "今の盤面の条件を変えた「もしも」の盤面を作り、アプリの計算プログラムで、選択肢ごとのシャンテン数、手が進む牌、上がりの見込み、点数、待ち、危険度を計算して返す。生徒の質問に「もし」「○○だったら」「○○を引いたら」「○○を切ったら」「点差が違ったら」などの仮定が含まれる時は、必ずこれを使う。変える項目だけを渡せばよく、ほかは今の盤面のまま。2つの条件を比べる時は、1つずつ呼ぶ。",
  inputSchema: {
    type: "object", required: ["label"],
    properties: {
      label: { type: "string", description: "何を仮定したかの短い日本語。例: 下家がリーチしていたら" },
      hand: { ...tiles, description: "自分の手牌(鳴いた牌を除く)を丸ごと置き換える。" + tiles.description },
      swap: { type: "array", description: "手牌の一部を入れ替える。例: 9mの代わりに5mを持っていたら", items: { type: "object", required: ["from", "to"], properties: { from: one, to: one } } },
      discard: { ...one, description: "この牌を切った後を考える。draw や offered と組み合わせる。" + one.description },
      draw: { ...one, description: "この牌を次に引いたら。今が自分の番(牌を引いた後)なら discard も必要。" + one.description },
      offered: { type: "object", description: "この牌を相手が捨てたら、鳴くか・上がれるか。今が自分の番なら discard も必要", required: ["tile", "from"], properties: { tile: one, from: { type: "string", enum: SEATS.slice(1) } } },
      my_melds: { type: "array", items: { type: "string" }, description: melds + "。自分の鳴きを丸ごと置き換える(空の配列なら鳴いていない)。hand も合わせて渡し、手牌の枚数+鳴き1つにつき3枚が14枚(自分の番)か13枚になるようにする" },
      dora: { type: "array", items: { type: "string" }, description: "ドラそのもの(表示牌ではない)を置き換える。例: [\"5m\"]" },
      opponents: { type: "array", description: "相手の見えている様子を変える", items: { type: "object", required: ["seat"], properties: { seat: { type: "string", enum: SEATS.slice(1) }, riichi: { type: "boolean", description: "リーチしている・していない" }, add_discards: { ...tiles, description: "追加で捨てていたことにする牌。" + tiles.description }, add_melds: { type: "array", items: { type: "string" }, description: "追加の鳴き。" + melds } } } },
      scores: { type: "array", description: "点数を変える。変える人だけでよい", items: { type: "object", required: ["seat", "points"], properties: { seat: { type: "string", enum: SEATS }, points: { type: "number" } } } },
      remaining: { type: "number", description: "山の残り枚数" },
      round: { type: "string", description: "局。例: 東1局、南4局" },
      my_wind: { type: "string", enum: ["東", "南", "西", "北"], description: "自分の風。東なら親" },
    },
  },
};
class Bad extends Error {}
const bad = (m) => { throw new Bad(m); };
export function parseTiles(x) {
  const out = [], s = String(x ?? "").replace(/[\s,、]/g, "").replace(/赤5?([mps])/g, "0$1"); let nums = "";
  for (const ch of s) {
    if (/[0-9]/.test(ch)) nums += ch;
    else if ("mps".includes(ch) && nums) { for (const n of nums) out.push(parseCode(n + ch)); nums = ""; }
    else if (/[東南西北白發発中]/.test(ch) && !nums) out.push(parseCode(ch));
    else if (!"[]".includes(ch)) bad(`牌の書き方が読めません: ${x}`);
  }
  if (nums) bad(`牌の種類(m・p・s)がありません: ${x}`);
  return out;
}
const single = (x) => { const t = parseTiles(x); return t.length === 1 ? t[0] : bad(`牌は1枚だけ書いてください: ${x}`); };
const code = (p) => (p.red ? "[0" + "mps"[Math.floor(p.kind / 9)] + "]" : kindCode(p.kind));

// 仮定した盤面を作る。戻り値 { v, an }
export function build(state, game, w) {
  const s = structuredClone(state), me = s.players[0];
  if (s.phase === "end") bad("局が終わった後の盤面では計算できません");
  const react = s.phase === "react" ? s.pending.tile : null;
  const left = remaining(s);
  if (react !== null && w.draw) s.pending = null;
  // 見えている牌(自分の手・捨て牌・鳴き・ドラ表示牌)と重ならない番号を選ぶ
  const inds = () => Array.from({ length: s.kans + 1 }, (_, i) => 126 + 2 * i);
  s.wall = [...s.wall];
  const seen = () => new Set([...me.hand, ...s.players.flatMap((p) => [...p.river.map((r) => r.tile), ...p.melds.flatMap((m) => m.tiles)]), ...inds().map((i) => s.wall[i])]);
  const take = (p, used = seen()) => {
    const id = [3, 2, 1, 0].map((i) => p.kind * 4 + i).find((i) => !used.has(i) && isRed(i) === p.red);
    return id ?? bad(`${code(p)}は、見えている分だけで使い切っています。この仮定は実際には起こりません`);
  };
  const takeAll = (list) => { const used = seen(); return list.map((p) => { const id = take(p, used); used.add(id); return id; }); };
  const lose = (p) => { const i = me.hand.findIndex((t) => kindOf(t) === p.kind && isRed(t) === p.red); return i < 0 ? bad(`${code(p)}は手牌にありません`) : me.hand.splice(i, 1)[0]; };
  const meld = (x, from) => { const q = /^\s*(chi|pon|minkan|ankan)\s*[:： ]\s*(.+)$/.exec(String(x)) || bad(`鳴きの書き方が読めません: ${x}`), m = { type: q[1], tiles: q[2] }; const ts = takeAll(parseTiles(m.tiles)); if (ts.length !== (/kan/.test(m.type) ? 4 : 3)) bad("鳴きの枚数が合いません"); return { type: m.type, tiles: ts, from, called: m.type === "ankan" ? null : ts[0] }; };

  if (w.dora) { const k = w.dora.map((x) => single(x).kind), at = inds(); at.forEach((i) => { s.wall[i] = -4; }); if (!k.length || k.length > at.length) { s.kans = Math.min(4, Math.max(1, k.length)) - 1; } inds().forEach((i, j) => { s.wall[i] = -4; const ind = Array.from({ length: 34 }, (_, q) => q).find((q) => doraOf(q) === (k[j] ?? k[0])); s.wall[i] = take({ kind: ind, red: false }); }); s.pos = 136 - DEAD - s.kans - left; }
  for (const o of w.opponents || []) {
    const i = SEATS.indexOf(o.seat); if (i < 1) bad("相手は 下家・対面・上家 で指定してください");
    const p = s.players[i];
    for (const t of takeAll(parseTiles(o.add_discards || ""))) p.river.push({ tile: t, tsumogiri: false, riichi: false, called: null, no: s.discards++ });
    for (const m of o.add_melds || []) p.melds.push(meld(m, (i + 3) % 4));
    if (o.riichi === true && !p.riichi) { if (p.melds.some((m) => m.type !== "ankan")) bad(`${o.seat}は鳴いているので、リーチはできません`); p.riichi = true; p.pendingRiichi = false; if (p.river.length) p.river.at(-1).riichi = true; }
    if (o.riichi === false) { p.riichi = p.pendingRiichi = false; p.river.forEach((r) => { r.riichi = false; }); }
  }
  const drawn = s.phase === "discard" && s.turn === 0 ? s.drawn : null;
  if (w.my_melds) { me.melds = []; if (w.hand) me.hand = []; me.melds = w.my_melds.map((m) => meld(m, 3)); }
  if (w.hand) { me.hand = []; me.hand = takeAll(parseTiles(w.hand)); }
  for (const x of w.swap || []) { lose(single(x.from)); me.hand.push(take(single(x.to))); }
  if (w.my_wind) s.dealer = (4 - HONORS.indexOf(w.my_wind)) % 4;
  if (w.round) { const m = /^([東南])([1-4一二三四])/.exec(w.round) || bad("局は「東1局」のように書いてください"); s.wind = m[1] === "南" ? 1 : 0; s.kyoku = "一二三四".includes(m[2]) ? "一二三四".indexOf(m[2]) : +m[2] - 1; }
  for (const { seat: n, points: x } of w.scores || []) { const i = SEATS.indexOf(n); if (i < 0 || !Number.isFinite(x)) bad("点数の書き方が読めません"); s.scores[i] = Math.round(x); }
  if (w.remaining !== undefined) { if (!(w.remaining >= 0 && w.remaining <= 70)) bad("山の残りは0〜70枚です"); s.pos = 136 - DEAD - s.kans - Math.round(w.remaining); }

  if (w.discard) {
    if (me.hand.length % 3 !== 2) bad("今は牌を切る番ではないので、discard は使えません");
    const t = lose(single(w.discard)); me.river.push({ tile: t, tsumogiri: false, riichi: false, called: null, no: s.discards++ });
    if (!w.draw && !w.offered) { // 切った後の形だけを見る時は、その牌を戻して選択肢の1つとして示す
      me.river.pop(); me.hand.push(t);
    } else if (w.remaining === undefined) s.pos = Math.min(s.pos + (w.draw ? 3 : 0), 136 - DEAD - s.kans);
  }
  if (w.draw) {
    if (me.hand.length % 3 !== 1) bad("すでに牌を引いた後です。先に何を切るか(discard)も指定してください");
    if (remaining(s) <= 0) bad("山が残っていません");
    const t = take(single(w.draw)); me.hand.push(t); s.drawn = t; if (w.remaining === undefined) s.pos++;
  }
  const total = me.hand.length + 3 * me.melds.length;
  if (w.offered) {
    if (total !== 13) bad(`相手の牌を鳴くかを考えるには、手牌が13枚分必要です(今は${total}枚分)。discard で何を切るかも指定してください`);
    const from = SEATS.indexOf(w.offered.from); if (from < 1) bad("from は 下家・対面・上家 です");
    if (react !== null) s.players[s.pending?.from ?? from].river.pop();
    const t = take(single(w.offered.tile)); s.players[from].river.push({ tile: t, tsumogiri: false, riichi: false, called: null, no: s.discards++ });
    s.phase = "react"; s.turn = from; s.drawn = null; s.pending = { tile: t, from, kind: "discard", resp: {}, opts: {}, need: [0] };
    s.pending.opts[0] = reactOptions(s, 0);
    if (!s.pending.opts[0].length) bad(`${relName(from)}の${tileCode(t)}は、鳴くことも上がることもできません`);
  } else if (total === 14) {
    const changed = w.draw || w.hand || w.swap || w.my_melds;
    if (!w.draw) s.drawn = me.hand.includes(drawn) ? drawn : changed ? me.hand.at(-1) : s.drawn;
    s.phase = "discard"; s.turn = 0; s.pending = null; if (changed) s.forbid = [];
  } else if (react !== null && s.pending && total === 13) {
    s.pending = { ...s.pending, resp: {}, opts: {}, need: [0] }; s.pending.opts[0] = reactOptions(s, 0);
    if (!s.pending.opts[0].length) bad("この条件では、捨てられた牌を鳴くことも上がることもできません");
  } else bad(`手牌が${total}枚分になっています。自分の番なら14枚分、相手の牌を鳴くかを考える時は13枚分にしてください`);
  const v = viewOf(s, 0, game); if (!v.options.length) bad("この条件では、選べる行動がありません");
  return { v, an: analyze(v) };
}
// 道具として呼ばれた時の返事。describe は盤面と計算結果を文にする関数
export function whatIf(state, game, input, describe) {
  try {
    const w = input && typeof input === "object" ? input : {}, { v, an } = build(state, game, w), f = w.discard && !w.draw && !w.offered ? single(w.discard) : null;
    const o = f && an.options.find((q) => q.action.t === "discard" && !q.action.riichi && kindOf(q.action.tile) === f.kind && isRed(q.action.tile) === f.red);
    return { ok: true, text: `仮定: ${w.label || "条件を変えた盤面"}\n` + describe(v, an, o?.action, "質問の行動") };
  } catch (e) {
    return { ok: false, text: "計算できませんでした: " + (e instanceof Bad ? e.message : "条件の組み合わせが正しくありません") + "。条件を直してもう一度呼ぶか、できない理由を生徒に伝えて、分かる範囲で答えてください。" };
  }
}
