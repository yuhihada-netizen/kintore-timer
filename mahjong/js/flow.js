// AIに渡す「ここまでの流れ」。その時に自分から見えていたことだけを書く(相手が鳴けたのに見送ったことなども書かない)
import { newHand, apply, replay, doraInds } from "./game.js";
import { tileCode, kindCode, sortTiles } from "./tiles.js";
import { relName } from "./view.js";

const T = (ids) => sortTiles(ids).map(tileCode).join("");
const CALL = { chi: "チー", pon: "ポン", minkan: "カン" };
const LOSS = { close: "(少し損な選択)", miss: "(おすすめとの差が大きい選択)" };
export const handName = (i) => `${i.wind ? "南" : "東"}${i.kyoku + 1}局${i.honba ? i.honba + "本場" : ""}`;
export const turnAt = (g, h, n) => g.hands[h].actions.slice(0, n).filter((a) => a.seat === 0 && a.t === "discard").length + 1;

export function flowText(g, h, n) {
  const s = newHand(g.hands[h].init), me = s.players[0], L = [`配牌: ${T(me.hand.filter((t) => t !== s.drawn))}`];
  let turn = 1, ev = [], drew = s.turn === 0 ? s.drawn : null;
  const flush = () => { if (ev.length) L.push(`${turn}巡目: ${ev.join(" → ")}`); ev = []; };
  g.hands[h].actions.slice(0, n).forEach((a, i) => {
    const melds = s.players.map((p) => p.melds.length), dora = doraInds(s).length, from = s.pending?.from, nm = relName(a.seat), tg = a.tile === s.drawn;
    const seen = a.seat === 0 && a.t === "react" && a.a === "pass" ? s.pending.tile : null;
    apply(s, a);
    const mark = a.seat === 0 ? LOSS[g.notes?.[h + ":" + i]?.level] || "" : "";
    if (a.t === "discard") {
      const what = (a.riichi ? "リーチ宣言 " : "") + tileCode(a.tile);
      ev.push(a.seat ? `${nm} ${what}${tg ? "(引いた牌をそのまま)" : ""}` : `あなた ${drew !== null ? `${tileCode(drew)}を引いて` : ""}${what}を切る${mark}`);
      if (a.seat === 0) { flush(); turn++; drew = null; }
    } else if (a.t === "ankan" || a.t === "kakan") ev.push(`${nm}が${a.t === "ankan" ? "暗カン" + kindCode(a.kind) : "加カン" + tileCode(a.tile)}`);
    else if (seen !== null) ev.push(`あなたは${tileCode(seen)}を鳴かずに見送り${mark}`);
    s.players.forEach((p, k) => {
      const m = p.melds.at(-1);
      if (p.melds.length > melds[k] && CALL[m.type]) ev.push(`${relName(k)}が${relName(from ?? m.from)}の${tileCode(m.called)}を${CALL[m.type]}${T(m.tiles)}${k ? "" : mark}`);
    });
    if (doraInds(s).length > dora) ev.push(`新しいドラ表示牌${kindCode(doraInds(s).at(-1))}`);
    if (s.phase === "discard" && s.turn === 0) drew = s.drawn;
  });
  flush();
  return `# この局のここまでの流れ(古い順。「巡目」はあなたの捨て牌で区切る)\n${L.join("\n")}`;
}
// 前の局までの結果
export function pastText(g, h) {
  if (g.past) return g.past;
  if (!h) return "";
  return "# 前の局までの結果\n" + g.hands.slice(0, h).map((x) => {
    const r = replay(x).result; if (!r) return "";
    const what = r.type === "win" ? r.wins.map((w) => `${relName(w.seat)}の${w.from === null ? "ツモ" : `ロン(${relName(w.from)}が振り込み)`} ${w.score.pay.total}点`).join("、") : r.reason;
    return `${handName(x.init)}: ${what}。点数の動き ${r.delta.map((d, i) => `${relName(i)}${d > 0 ? "+" : ""}${d}`).join(" ")}`;
  }).filter(Boolean).join("\n");
}
// この対局でした質問の一覧(古い順)。key は "局:何手目" で、":R" は相手の手牌を見たうえでの質問
export function pastTalks(g, skip) {
  const out = [];
  for (const [key, list] of Object.entries(g.chats || {})) {
    if (key === "summary" || key === skip) continue;
    const [h, n, r] = key.split(":"), qa = [];
    list.forEach((m, i) => { const a = list[i + 1]; if (m.role === "user" && !m.err && a?.role === "assistant" && !a.err) qa.push({ q: m.show, a: a.content }); });
    if (qa.length && g.hands[h]) out.push({ key, h: +h, n: +n, open: !!r, at: list.at(-1).at || 0, qa, name: `${handName(g.hands[h].init)} ${turnAt(g, +h, +n)}巡目` });
  }
  return out.sort((a, b) => a.at - b.at || a.h - b.h || a.n - b.n);
}
export function talksText(g, key, revealed) {
  const [h, n] = key.split(":").map(Number), cut = (s, k) => (s.length > k ? s.slice(0, k) + "…(略)" : s);
  const t = pastTalks(g, key).filter((x) => revealed || !x.open).slice(-8);
  if (!t.length) return "";
  return "# この対局で、生徒が前にした質問と答え(別の場面のもの。今の場面と混同しない)\n" + t.map((x) => `[${x.name}${x.h > h || (x.h === h && x.n > n) ? "・今の場面より後" : ""}]\n` + x.qa.slice(-3).map((m) => `質問: ${cut(m.q, 300)}\n答え: ${cut(m.a, 600)}`).join("\n")).join("\n");
}
