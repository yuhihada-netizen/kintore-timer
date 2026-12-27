// 自分が選んだ場面の一覧と、対局全体の傾向
import { newHand, apply, replay } from "./game.js";
import { viewOf } from "./view.js";
import { analyze, grade, findOption } from "./advisor.js";
import { rivals } from "./rivals.js";

export function steps(g) {
  const out = [];
  g.hands.forEach((h, hi) => {
    const s = newHand(h.init);
    h.actions.forEach((a, n) => {
      if (a.seat === 0 && viewOf(s, 0, g).options.length > 1) out.push({ h: hi, n, action: a });
      apply(s, a);
    });
  });
  return out;
}
export function open(g, st) {
  const s = replay(g.hands[st.h], st.n), v = viewOf(s, 0, g);
  return { s, v, an: analyze(v) };
}
export const CATS = {
  push: ["守る場面で攻めすぎ", "相手が攻めてきたら一度手を止め、「自分の手は近いか・高いか」を確かめてから切る。"],
  fold: ["攻められる場面で引きすぎ", "テンパイに近く点数もある時は、危険な牌1枚の損と上がりの得を比べてみる。"],
  speed: ["手が進む牌を減らす打牌", "切る前に「これを切ると、来てうれしい牌は何種類になるか」を数える。"],
  callToo: ["鳴きすぎ", "鳴く前に「上がるための役は何か」を口に出して言えるか確かめる。"],
  callNot: ["鳴くと早くなる場面を見送り", "役牌やタンヤオが見えている時は、鳴いて進む牌を先に決めておく。"],
  riichi: ["リーチの判断", "テンパイしたら、まずリーチを考え、かけない理由がある時だけ見送る。"],
  other: ["その他の判断", "迷った時は「上がりの近さ・点数・危険」の3つを順に見る。"],
};
export function category(an, action) {
  const b = an.best.action;
  if (an.phase === "react") return action.a === "pass" ? "callNot" : "callToo";
  if (!!b.riichi !== !!action.riichi) return "riichi";
  if (an.mode === "defend") return "push";
  const o = findOption(an, action);
  if (o?.e && an.best.e && (o.e.shanten > an.best.e.shanten || o.e.ukeN < an.best.e.ukeN)) return an.ctx.strong.length && o.danger.cost < an.best.danger.cost ? "fold" : "speed";
  return an.ctx.strong.length && o?.danger?.cost > an.best.danger?.cost ? "push" : "other";
}
export function note(v, an, action) {
  const right = rivals(v, an)?.list.some((r) => r.o === findOption(an, action)), g = right ? { level: "both", loss: 0 } : grade(an, action);
  return { level: g.level, loss: g.loss, mode: an.mode, cat: g.level === "close" || g.level === "miss" ? category(an, action) : null };
}
export function summary(g, st) {
  const notes = st.map((x) => ({ ...x, ...(g.notes?.[x.h + ":" + x.n] || {}) }));
  const good = notes.filter((n) => ["best", "both", "even"].includes(n.level)).length;
  const cats = {};
  for (const n of notes) if (n.cat) { cats[n.cat] ??= { count: 0, loss: 0 }; cats[n.cat].count++; cats[n.cat].loss += Math.min(n.loss, 3000); }
  const worst = Object.entries(cats).sort((a, b) => b[1].loss - a[1].loss)[0]?.[0] || null;
  const key = notes.filter((n) => n.loss > 0 && n.cat).sort((a, b) => b.loss - a.loss).slice(0, 5);
  // 間違いが少ない時は、攻守が切り替わった場面で補う
  if (key.length < 3) for (let i = 1; i < notes.length && key.length < 3; i++) if (notes[i].h === notes[i - 1].h && notes[i].mode !== notes[i - 1].mode && !key.includes(notes[i])) key.push(notes[i]);
  return { notes, total: notes.length, good, cats, worst, key: key.sort((a, b) => a.h - b.h || a.n - b.n) };
}
