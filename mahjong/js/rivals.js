// 「どちらも正解」と言える選択肢を見つけ、完全に同じなのか、考え方で分かれるのかを説明する
import { kindOf, isRed, kindName } from "./tiles.js";
import { flex } from "./advisor.js";
import { relName } from "./view.js";

const about = (x) => Math.round(x / 100) * 100, pct = (x) => Math.round(x * 100);
const more = (a, b) => (a - b) / Math.max(1e-9, Math.abs(a), Math.abs(b));
// o が p より勝る所。[{key, label, text}]
export function edges(v, o, p) {
  const a = o.action, b = p.action, x = o.e, y = p.e, out = [];
  const add = (key, label, text) => out.push({ key, label, text });
  if (a.t === "discard" && kindOf(a.tile) === kindOf(b.tile) && isRed(a.tile) === isRed(b.tile) && !!a.riichi !== !!b.riichi) {
    if (a.riichi) add("riichi", "点数と先手", "リーチで点数が上がり、相手に守りを考えさせられます。");
    else add("dama", "守りと手の変化", "危険な牌を引いた時に止まれ、より良い形への変化も待てます。");
    return out;
  }
  if (a.t === "discard" && b.t === "discard" && !!o.folding !== !!p.folding) {
    if (o.folding) add("fold", "守り", "当たりにくい牌を切り、振り込みを避けて次の局に点数を残します。");
    else add("push", "攻め", `上がれる見込み約${pct(x.win)}%・約${about(x.value)}点を残して、前に出ます。`);
    return out;
  }
  if (x.shanten < y.shanten) add("speed", "速さ", `上がりに${y.shanten - x.shanten}段階近くなります。`);
  else if (x.shanten === y.shanten && more(x.win, y.win) >= 0.08) add("speed", "速さ", x.ukeN > y.ukeN && x.shanten ? `手が進む牌が最大${x.ukeN}枚で、もう一方(${y.ukeN}枚)より多くなります。` : `上がれる見込みが約${pct(x.win)}%で、もう一方(約${pct(y.win)}%)より高めです。`);
  if (more(x.value, y.value) >= 0.15 && about(x.value) > about(y.value)) add("value", "点数", `上がった時の見込みが約${about(x.value)}点で、もう一方(約${about(y.value)}点)より高めです。`);
  if (p.danger.cost - o.danger.cost >= 50 && p.danger.worst) add("safe", "安全", a.t === "discard" ? `今切る牌が、${relName(p.danger.worst.seat, v.seat)}に当たりにくい牌です。` : "危険な牌を切らずに済みます。");
  if (x.shanten === 1 && y.shanten === 1 && x.next && y.next && x.next - y.next >= 0.8) add("shape", "最後の待ちの良さ", `テンパイした時の待ちが平均で約${x.next.toFixed(1)}枚と、もう一方(約${y.next.toFixed(1)}枚)より多くなりやすいです。`);
  if (a.t === "react" && a.a === "pass" && x.closed && !y.closed) add("closed", "守りとリーチ", "手牌を減らさずに守りやすさを残し、リーチもできます。");
  if (a.t === "discard" && b.t === "discard" && x.shanten > 0 && flex(v, kindOf(b.tile)) - flex(v, kindOf(a.tile)) >= 0.8) add("flex", "手の伸び", `${kindName(kindOf(b.tile))}を残せるので、後で手が伸びやすくなります。`);
  return out;
}
const nearTol = (an) => Math.max(60, 0.04 * Math.min(5000, Math.abs(an.best.ev)));
const styleTol = (an) => Math.max(80, 0.08 * Math.min(4000, Math.abs(an.best.ev)));
const ok = (o) => o.e && o.danger && !o.kan && o.ev < 1e6;
const cut = (o) => (o.action.t === "discard" ? kindOf(o.action.tile) : null);
// 上がりやすさ・点数・安全さが、実際にほぼ同じか
function alike(v, an, o, p) {
  const x = o.e, y = p.e, [i, j] = [cut(o), cut(p)];
  if (o.action.t !== p.action.t || !!o.action.riichi !== !!p.action.riichi || (o.action.t === "react" && o.action.a !== p.action.a)) return false;
  if (Math.abs(o.danger.cost - p.danger.cost) > 25 || !!o.folding !== !!p.folding) return false;
  if (o.folding && an.ctx.strong.length) return o.danger.label === "安全" && p.danger.label === "安全"; // 降りる時は、同じくらい安全なら同じ
  return x.shanten === y.shanten && Math.abs(x.ukeN - y.ukeN) <= Math.max(1, 0.04 * y.ukeN) && Math.abs(more(x.win, y.win)) < 0.05 && Math.abs(more(x.value, y.value)) < 0.06
    && Math.abs((x.next || 0) - (y.next || 0)) < 0.6 && (i === null || Math.abs(flex(v, i) - flex(v, j)) < 0.5);
}
// 両方に、はっきりした長所があるか
function split(an, o, p, up, down) {
  const core = (l) => l.some((e) => e.key !== "flex"), pf = up.some((e) => e.key === "fold" || e.key === "push");
  if (!core(up) || !core(down)) return false;
  if (pf) return an.ctx.strong.length > 0 && [o, p].every((q) => !q.folding || q.danger.label === "安全") && [o, p].every((q) => q.folding || q.e.shanten <= 1);
  if (o.folding || p.folding) return false;
  return o.action.t === "react" || o.e.shanten === p.e.shanten;
}
// 戻り値: null(正解が1つ) か { kind: "same" | "style", list: [{ o, label, text }], text }。list の先頭はおすすめ
export function rivals(v, an) {
  if (an.rivals !== undefined) return an.rivals;
  an.rivals = null;
  const best = an.best; if (!ok(best)) return null;
  const list = [];
  for (const o of an.options) {
    if (o === best || !ok(o) || list.length >= 3) continue;
    const loss = best.ev - o.ev; if (loss > Math.max(styleTol(an), nearTol(an))) break;
    const up = edges(v, o, best), down = edges(v, best, o);
    if (loss <= nearTol(an) && alike(v, an, o, best)) list.push({ o, kind: "same", up: [], down: [] });
    else if (loss <= styleTol(an) && split(an, o, best, up, down) && !list.some((x) => x.kind === "style" && x.up[0].key === up[0].key)) list.push({ o, kind: "style", up, down });
  }
  if (!list.length) return null;
  const st = list.find((x) => x.kind === "style"), pick = (l) => ({ label: l.slice(0, 2).map((e) => e.label).join("・"), text: l.slice(0, 2).map((e) => e.text).join("") });
  const items = list.map((x) => ({ o: x.o, kind: x.kind, ...(x.kind === "style" ? pick(x.up) : { label: "", text: "おすすめと、上がりやすさも点数も安全さもほぼ同じです。" }) }));
  const e = best.e, n = list.length + 1, both = n > 2 ? "どれ" : "どちら";
  const text = st ? "何を大事にするかで、選ぶ手が変わる場面です。計算した得の差は小さいので、自分の考えに合うほうを選んで大丈夫です。"
    : best.folding && an.ctx.strong.length ? `${both}も同じくらい安全な牌です。守る場面なので、${both}から切ってもかまいません。`
      : `${both}を選んでも、${best.action.t === "discard" && e.shanten ? `手が進む牌の枚数(最大${e.ukeN}枚くらい)` : "上がりやすさ"}も、見込める点数もほとんど変わりません。${list.every((x) => best.ev - x.o.ev <= 12) ? "完全に" : ""}${both}でもかまいません。`;
  return (an.rivals = { kind: st ? "style" : "same", list: [{ o: best, kind: st ? "style" : "same", ...(st ? pick(st.down) : { label: "", text: "" }) }, ...items], text });
}
