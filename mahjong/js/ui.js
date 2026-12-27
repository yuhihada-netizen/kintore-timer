import { kindOf, isRed, kindName, tileName, sortTiles, doraOf, parseCode, HONORS } from "./tiles.js";
import { newGame, newHand, apply, nextHand, replay } from "./game.js";
import { viewOf, roundName, windName, relName } from "./view.js";
import { analyze, sameAction, actionName, dangerOf, findOption } from "./advisor.js";
import { explain } from "./explain.js";
import { decide } from "./bot.js";
import { positionText, revealText, ask, askClaude, makeCalc, MODELS } from "./ai.js";
import { sprite, art } from "./tileart.js";
import { db, save, cloud } from "./store.js";
import { steps, open, note, summary, CATS } from "./review.js";
import { flowText, pastText, pastTalks, talksText } from "./flow.js";
import { kept, isKept, keepHand, dropHand, KEEP_MAX } from "./keep.js";

const ART = document.documentElement.dataset.host === "artifact"; // Claudeの中で開く版
let sample = null, sampleOff = false;
const canAsk = () => (ART ? !sampleOff : !!set.key);
const $ = (id) => document.getElementById(id), app = $("app"), set = db.settings;
$("sprite").innerHTML = sprite();
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let toastT, warned = false;
const toast = (m) => { $("toast").textContent = m; $("toast").classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => $("toast").classList.remove("on"), 2600); };
const persist = () => { if (!save() && !warned) { warned = true; toast("この端末に保存できません。対局は続けられます。"); } };

/* ---------- 牌 ---------- */
const tk = (k, red = false, cls = "") => `<span class="t ${cls}">${art(k, red)}</span>`;
const ti = (id, cls = "") => tk(kindOf(id), isRed(id), cls);
const named = (kinds) => `<div class="tiles">${kinds.map((k) => `<span class="tn">${tk(k)}${set.names ? kindName(k) : ""}</span>`).join("")}</div>`;
// 文中の [5m] などを絵にする(先に HTML を無害化する)
const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, "$1").replace(/\[(0?[0-9][mps]|[東南西北白發発中])\]/g, (m, c) => { const p = parseCode(c); return p ? tk(p.kind, p.red) : m; });
const PEN = `<svg class="pen" viewBox="0 0 100 120" aria-hidden="true"><path d="M20 66C8 22 38 5 62 9C92 15 96 62 82 92C68 118 30 116 19 84C14 66 20 40 38 20"/></svg>`;

/* ---------- 状態 ---------- */
let U = { screen: "home" }; // screen: home | play | review | settings | rules
let run = 0; // 進行中の自動処理の番号(画面を離れたら止める)
const cur = () => db.current;
const isReview = () => U.screen === "review";
const pos = () => (isReview() ? { h: U.st[U.i].h, n: U.st[U.i].n } : { h: cur().hands.length - 1, n: cur().hands.at(-1).actions.length });

/* ---------- 画面の向き ---------- */
// land: 横長の並べ方 / rot: 端末が縦のままでも画面を回して横長にする
let upright = false; // 文字を打つ間だけ縦に戻す
function layout() {
  const w = innerWidth, h = innerHeight, c = document.documentElement.classList, was = c.contains("land"), wasRot = c.contains("rot");
  const game = U.screen === "play" || U.screen === "review";
  const rot = game && set.land && !upright && h > w && w < 700, side = !/^portrait/.test(screen.orientation?.type || ""), // 縦持ちでキーボードが出ただけの時は横とみなさない
    land = rot || (game && side && w > h && h <= 560);
  c.toggle("rot", rot); c.toggle("land", land); c.toggle("game", (U.screen === "play" && !U.done) || (U.screen === "review" && !U.home));
  const st = document.documentElement.style; st.setProperty("--W", (rot ? h : w) + "px"); st.setProperty("--H", (rot ? w : h) + "px");
  return was !== land || wasRot !== rot;
}
// 先生の紙だけが動く並べ方なら紙を、そうでなければ null(ページ全体が動く)
const box = () => { const p = document.querySelector(".paper"); return p && /auto|scroll/.test(getComputedStyle(p).overflowY) ? p : null; };
const toTop = () => { window.scrollTo(0, 0); app.scrollTop = 0; const p = box(); if (p) p.scrollTop = 0; };
// 盤面を動かさずに、e が見える所まで送る
function reveal(e) {
  if (!e) return;
  const p = box(), r = e.getBoundingClientRect();
  if (!p) return window.scrollTo(0, scrollY + r.top - 10);
  const q = p.getBoundingClientRect(); p.scrollTop += (document.documentElement.classList.contains("rot") ? q.right - r.right : r.top - q.top) - 10;
}
// 縦画面では、先生の紙を盤面に重ねて出す。盤面を確かめる時は紙を隠す
const foldBtn = () => `<button class="foldb" data-act="fold">${U.fold ? "答えを見る" : "盤面を見る"}</button>`;
const rotBtn = () => `<button class="rotb" data-act="rotate" aria-label="${set.land ? "縦画面にする" : "横画面にする"}">${set.land ? "縦" : "横"}</button>`;

/* ---------- 盤面 ---------- */
function mat(v, hl = []) {
  const marks = {}; for (const h of hl) if (h) marks[h.seat] = new Set([...(marks[h.seat] || []), ...h.kinds]);
  const lastNo = Math.max(-1, ...v.players.flatMap((p) => p.river.map((r) => r.no)));
  let o = "";
  for (let i = 0; i < 4; i++) {
    const p = v.players[(v.seat + i) % 4], rows = [[], [], []];
    p.river.forEach((r, j) => rows[Math.min(2, Math.floor(j / 6))].push(ti(r.tile, [r.riichi && "side", r.called !== null && "called", r.tsumogiri && "giri", r.no === lastNo && r.called === null && "last", marks[p.seat]?.has(kindOf(r.tile)) && "hl"].filter(Boolean).join(" "))));
    const md = p.melds.map((m) => {
      if (m.type === "ankan") return `<span>${tk(0, false, "back").replace(/<svg.*svg>/, "")}${ti(m.tiles[1])}${ti(m.tiles[2])}${tk(0, false, "back").replace(/<svg.*svg>/, "")}</span>`;
      const rest = m.tiles.filter((t) => t !== m.called), at = [0, rest.length, 1, 0][(m.from - p.seat + 4) % 4];
      const arr = rest.map((t) => ti(t)); arr.splice(at, 0, ti(m.called, "from")); return `<span>${arr.join("")}</span>`;
    }).reverse().join("");
    o += `<div class="seat s${i}"><div class="river">${rows.map((r) => `<div class="row">${r.join("")}</div>`).join("")}</div><div class="melds ${p.melds.length > 2 ? "many" : ""}">${md}</div></div>`;
  }
  const pts = [0, 1, 2, 3].map((i) => { const p = v.players[(v.seat + i) % 4]; return `<div class="pt s${i} ${v.turn === p.seat ? "on" : ""}">${p.riichi || p.riichiPending ? '<div class="stick"></div>' : ""}<span><i>${windName(p.wind)}</i>${v.scores[p.seat]}</span></div>`; }).join("");
  return `<div class="mat">${o}<div class="mid"><div class="c"><div>残り</div><b>${v.remaining}</b>${v.sticks ? `<div>供託${v.sticks}本</div>` : ""}</div>${pts}</div>${[1, 2, 3].map((i) => `<span class="seatname n${i}">${relName(i)}</span>`).join("")}</div>`;
}
function top(v, btn) {
  return `<div class="top"><b>${roundName(v).replace(/ (.+)/, "<small>$1</small>")}</b><span class="dora ${v.doraInd.length > 1 ? "multi" : ""}"><i>ドラ</i>${v.doraInd.map((k) => tk(doraOf(k))).join("")}</span><span class="sp"></span>${btn}${rotBtn()}</div>`;
}
function handRow(v, { x, choice, canPlay, showDanger, an }) {
  const rest = sortTiles(v.hand.filter((t) => t !== v.drawn)), ids = v.drawn !== null ? [...rest, v.drawn] : rest;
  // 正解が2つ以上ある時は、どれにも丸を付ける
  const bks = !x ? [] : (x.rivals ? x.rivals.list.map((r) => r.o.action) : [x.best]).filter((a) => a.t === "discard").map((a) => a.tile);
  const mark = (id, a) => a !== null && a !== undefined && kindOf(id) === kindOf(a) && isRed(id) === isRed(a);
  const penned = new Set(); let chosen = false;
  const same = new Set(v.options.filter((o) => o.t === "discard" && (!U.riichi || o.riichi)).map((o) => o.tile));
  return `<div class="handbox"><div class="hand">${ids.map((id) => {
    const hit = bks.find((b) => !penned.has(b) && mark(id, b)), pen = hit !== undefined && !!penned.add(hit), mine = !chosen && choice?.t === "discard" && mark(id, choice.tile) && (chosen = true);
    let lab = set.names ? tileName(id) : "", lc = "";
    if (showDanger && an.ctx.strong.length) { const d = dangerOf(v, an.ctx.threats, kindOf(id)); if (d.label) { lab = d.label; lc = { 安全: "g", 注意: "w", 危険: "d" }[d.label]; } }
    const cls = [id === v.drawn && "drawn", U.sel === id && "sel", mine && !pen && "mychoice", canPlay && !same.has(id) && "off"].filter(Boolean).join(" ");
    if (canPlay && U.sel === id) { lab = "もう一度"; lc = "again"; }
    else if (id === v.drawn) lab = "引 " + (lab || tileName(id));
    return `<button type="button" class="${cls}" data-tile="${id}" ${canPlay && same.has(id) ? "" : "disabled"} aria-label="${tileName(id)}${pen ? " 正解" : ""}${mine ? " 選んだ牌" : ""}">${ti(id)}${pen ? PEN : ""}${lab ? `<small class="${lc}">${lab}</small>` : ""}</button>`;
  }).join("")}</div></div>`;
}

/* ---------- 先生の紙 ---------- */
const VERDICT = { best: "おすすめと同じです", both: "正解です", even: "どちらも有力です", close: "少しだけ損な選び方です", miss: "もっと良い選び方があります" };
const SEAL = { attack: ["攻", "攻める"], watch: ["見", "様子を見る"], defend: ["守", "守る"] };
const li = (r) => `<li>${rich(r.text)}${r.tiles.length ? named(r.tiles) : ""}</li>`;
const actArt = (a) => (a.t === "discard" ? `${a.riichi ? "リーチして" : ""}${ti(a.tile)} <b>${tileName(a.tile)}</b>` : `<b>${esc(actionName(a))}</b>`);
function paper(v, an, x, choice) {
  const [c, cn] = SEAL[x.mode], mineDiff = choice && !sameAction(choice, x.best); let mineLine = mineDiff;
  const cs = an.options.filter((o) => o.ev < 1e6).slice(0, 4), hi = cs[0]?.ev ?? 0, lo = Math.min(...cs.map((o) => o.ev), hi - 600);
  const rv = x.rivals, many = rv && (rv.list.length > 2 ? "どれも" : "どちらも");
  if (rv) mineLine = mineDiff && x.grade.level !== "both";
  return `<h2>${rv && (!choice || x.grade.level === "both") ? many + "正解です" : choice ? VERDICT[x.grade.level] : "先生のおすすめ"}</h2>
  <div class="verdict"><div>${mineLine ? `<p>あなた：${actArt(choice)}</p>` : ""}${rv ? rv.list.map((r) => `<p>正解：${actArt(r.o.action)}${choice && sameAction(choice, r.o.action) ? "（あなたの選択）" : ""}</p>`).join("") : `<p>おすすめ：${actArt(x.best)}</p>`}</div><div class="seal">${c}<span>${cn}</span></div></div>
  ${rv ? `<div class="mine rival"><h3>${rv.kind === "same" ? "どちらでも同じ場面" : "考え方しだいの場面"}</h3><p>${esc(rv.text)}</p>${rv.kind === "style" ? `<ul class="why">${rv.list.map((r) => `<li>${actArt(r.o.action)}：${r.label ? `<b>${esc(r.label)}</b>を大事にするなら。` : ""}${esc(r.text)}</li>`).join("")}</ul>` : ""}</div>` : ""}
  ${mineDiff && x.mine.length ? `<div class="mine"><h3>あなたの選び方について</h3><ul class="why" style="margin-top:0">${x.mine.map(li).join("")}</ul></div>` : ""}
  <div class="mine"><h3>${rv ? `${actArt(x.best)} を選ぶ理由` : "おすすめの理由"}</h3><ul class="why" style="margin-top:0">${x.reasons.map(li).join("")}</ul></div>
  <div class="big"><h3>大きな考え方：${esc(x.macro.title)}</h3><p>${esc(x.macro.text)}</p></div>
  ${cs.length > 1 ? `<div class="cands"><h3>選択肢の比較</h3>${cs.map((o) => `<div class="cand"><span>${o.action.t === "discard" ? (o.action.riichi ? "リーチ " : "") + ti(o.action.tile) + " " + tileName(o.action.tile) : esc(actionName(o.action))}</span><span class="bar"><i style="width:${Math.max(3, Math.round(((o.ev - lo) / (hi - lo || 1)) * 100))}%"></i></span><span>${x.mode === "defend" && o.danger?.label ? o.danger.label : o.e ? (o.e.shanten ? `${o.e.ukeN}枚で前進` : `待ち${o.e.ukeN}枚`) : ""}</span></div>`).join("")}<p class="note">棒は、上がりの見込み・点数・危険を合わせた目安です。</p></div>` : ""}`;
}
const PRESET = ["なぜこの牌がおすすめ？", "もし誰かがリーチしていたら？", "攻める？守る？", "どの役を狙う？", "相手は何を待っていそう？", "大きな考え方を詳しく"];
const chatKey = () => { const p = pos(); return p.h + ":" + p.n + (isReview() && U.reveal ? ":R" : ""); };
const gameNow = () => (isReview() ? U.g : cur());
// 同じ対局の、別の盤面でした質問
function pastList(g, skip) {
  const t = pastTalks(g, skip);
  return t.length ? `<details class="past" ${U.past ? "open" : ""}><summary>前にした質問（${t.length}場面）</summary>${t.reverse().map((x) => `<div class="pastone"><p><b>${x.name}</b>${x.open ? "（相手の手牌を見た質問）" : ""}</p>${x.qa.map((m) => `<div class="q">${rich(m.q)}</div><div class="a">${rich(m.a)}</div>`).join("")}<button data-scene="${x.key}">この場面を開く</button></div>`).join("")}</details>` : "";
}
function openScene(key) {
  const [h, n, r] = key.split(":"), find = (st) => st.findIndex((s) => s.h === +h && s.n === +n);
  const i = find(isReview() ? U.st : steps(cur())); if (i < 0) return toast("この場面は、牌を選んだ後に開けます。");
  if (!isReview()) { keepDraft(); startReview(cur(), true, i); }
  else { U.reveal = !!r && !U.ongoing; go(i); }
  scrollChat();
}
/* 覚えておきたい局 */
const handDone = (g, h) => !!g.final || (g.closed || 0) > h;
const keepAt = () => (U.done ? [U.done.g, U.done.g.closed - 1, null] : isReview() ? [U.g, U.st[U.i].h, U.st[U.i].n] : [cur(), pos().h, pos().n]);
function keepBtn() {
  if (U.saved) return "";
  const [g, h] = keepAt();
  if (isKept(db, g, h)) return '<button disabled>この局は残してあります</button>';
  return `<button data-act="keep" aria-pressed="${g.keep?.h === h}">${g.keep?.h === h ? "残すのをやめる" : "この局を覚えておく"}</button>`;
}
const KEPT = { ok: "この局を残しました。最初の画面から見返せます。", had: "この局は、もう残してあります。", full: `残せるのは${KEEP_MAX}局までです。いらない局を消してから残してください。` };
function chat() {
  const list = gameNow().chats?.[chatKey()] || [];
  const msgs = list.map((m) => (m.role === "user" ? `<div class="q">${rich(m.show)}</div>` : `<div class="a ${m.err ? "err" : ""}">${rich(m.content)}</div>${m.calc ? `<p class="note calc">プログラムで計算した仮定：${m.calc.map(esc).join("、")}</p>` : ""}`)).join("");
  const sel = U.sel ?? U.alt?.tile, chips = [...(sel !== undefined && sel !== null ? [`[${kindOf(sel)}]`] : []), ...PRESET];
  return `<section class="chat" id="chat"><h3>この盤面について質問</h3>${isReview() && U.reveal ? '<p class="note">相手の手牌も見たうえで答えます。</p>' : ""}${pastList(gameNow(), chatKey())}<div id="msgs">${msgs}</div>${U.busy === chatKey() ? `<div class="a" id="live">${U.live ? rich(U.live) : "考えています…"}</div><button data-act="stop">質問を中止</button>` : `
  <div class="chips">${chips.map((c) => (c[0] === "[" ? `<button data-ask="${esc(tileName(sel))}を切るとどうなる？">${ti(sel)} を切るとどうなる？</button>` : `<button data-ask="${c}">${c}</button>`)).join("")}</div>
  <label class="f" for="qtext" style="margin-top:6px">自由に質問</label><textarea id="qtext" placeholder="例：もし次に赤5筒を引いたら、何を切りますか？">${esc(U.draft || "")}</textarea>
  <div class="btns" style="margin-top:8px"><button class="main" data-act="send">質問する</button><button data-act="copy">盤面をコピー</button></div>
  ${canAsk() ? "" : ART ? '<p class="note">ここではClaudeに質問できません。「盤面をコピー」してチャットに貼ると聞けます。</p>' : '<p class="note">AIに質問するには、設定でAPIキーを入れてください。「盤面をコピー」してClaudeアプリに貼って聞くこともできます。</p>'}`}</section>`;
}

/* ---------- 対局 ---------- */
const S = () => replay(cur().hands.at(-1));
function refresh() { U.s = S(); U.v = viewOf(U.s, 0, cur()); U.an = null; }
const analysis = () => (U.an ||= analyze(U.v));
function commit(a) {
  const g = cur(); apply(U.s, a); g.hands.at(-1).actions.push(a);
  U.v = viewOf(U.s, 0, g); U.an = null;
}
async function loop() {
  const my = ++run;
  U.choice = null; U.x = null; U.fold = false; U.hint = false; U.sel = null; U.riichi = false; U.asking = false; U.draft = "";
  while (my === run && U.screen === "play") {
    if (U.s.phase === "end") { finishHand(); return; }
    let moved = false;
    for (const i of [1, 2, 3]) {
      const v = viewOf(U.s, i, cur()); if (!v.options.length) continue;
      if (U.s.phase === "discard") { render(); await sleep(420); if (my !== run) return; }
      commit(decide(v, cur().level)); moved = true; break;
    }
    if (moved) continue;
    if (U.v.options.length === 1) { render(); await sleep(520); if (my !== run) return; commit(U.v.options[0]); continue; }
    persist(); render(); return; // 自分が選ぶ番
  }
}
function choose(a) {
  const an = analysis(), g = cur(), p = pos();
  U.choice = a; U.x = explain(U.v, an, a); U.sel = null; U.riichi = false;
  (g.notes ||= {})[p.h + ":" + p.n] = note(U.v, an, a);
  const lv = U.x.grade.level, quiet = set.stop === "diff" && ["best", "both", "even"].includes(lv);
  if (quiet) { toast(VERDICT[lv]); return next(); }
  render(); toTop();
  if (set.autoAI && canAsk()) question("この場面の考え方を、くわしく教えてください。");
}
function next() { const a = U.choice; if (!a) return; commit(a); persist(); toTop(); loop(); }
function finishHand() {
  const g = cur();
  if (!g.closed || g.closed !== g.hands.length) {
    g.closed = g.hands.length; g.scoresNow = [...U.s.scores];
    if (g.keep) { if (g.keep.h === g.closed - 1) toast(KEPT[keepHand(db, g, g.keep.h, g.keep.n)]); delete g.keep; }
    nextHand(g, U.s); // 次の局を足すか、対局終了にする
    g.showing = true;
    if (g.final) { db.games.unshift(g); db.current = null; }
  }
  U.done = { g, s: U.s, v: U.v }; persist(); render();
}
function resultScreen() {
  const { g, s, v } = U.done, r = s.result;
  let body;
  if (r.type === "win") body = r.wins.map((w) => {
    const p = s.players[w.seat], hand = sortTiles(p.hand.filter((t) => t !== w.tile));
    return `<h2>${w.seat === 0 ? "あなた" : relName(w.seat)}の${w.from === null ? "ツモ" : "ロン"}${w.from !== null ? `(${relName(w.from)}が振り込み)` : ""}</h2><div class="hd">${hand.map((t) => ti(t)).join("")}<span class="win">${ti(w.tile)}</span></div>${p.melds.length ? `<div class="hd">${p.melds.map((m) => m.tiles.map((t) => ti(t)).join("")).join("&nbsp;&nbsp;")}</div>` : ""}
    <table>${w.score.yaku.map(([n, h]) => `<tr><td>${n}</td><td class="n">${w.score.yakuman ? "役満" : h + "翻"}</td></tr>`).join("")}</table><p class="pts">${w.score.pay.total}点</p><p class="note">${w.score.limit || `${w.score.han}翻${w.score.fu}符`}</p>`;
  }).join("");
  else body = `<h2>${esc(r.reason)}</h2><p>${r.reason !== "流局" ? "最初からやり直します。" : r.tenpai.length ? "テンパイ：" + r.tenpai.map((x) => relName(x)).join("、") : "全員ノーテン(テンパイしていない)"}</p>`;
  return `<div class="page result"><h1>${roundName(v)}の結果</h1>${body}<h2>点数</h2><table>${[0, 1, 2, 3].map((i) => `<tr><td>${relName(i)}</td><td class="n">${r.before[i]}</td><td class="n">${r.delta[i] > 0 ? "+" : ""}${r.delta[i] || "±0"}</td><td class="n"><b>${s.scores[i]}</b></td></tr>`).join("")}</table>
  ${g.final ? `<h2>最終順位</h2><table>${g.final.rank.map((x, i) => `<tr><td>${i + 1}位</td><td>${relName(x)}</td><td class="n"><b>${g.final.scores[x]}</b></td></tr>`).join("")}</table>` : ""}
  <div class="btns">${g.final ? '<button class="main" data-act="toreview">感想戦をする</button><button data-act="home">最初の画面へ</button>' : '<button class="main" data-act="nexthand">次の局へ</button><button data-act="lookback">この局を見返す</button>'}${keepBtn()}</div></div>`;
}
function actions() {
  const o = U.v.options, b = [];
  if (U.choice) return `<div class="acts nx">${foldBtn()}<button class="main cut" data-act="next">次へ</button></div>`;
  if (!o.length || o.length === 1) return `<div class="acts wait"><p class="say">${o.length ? "リーチ中です" : relName(U.v.turn) + "の番です"}</p></div>`;
  let say = "";
  o.forEach((a, i) => {
    if (a.t === "discard" || a.a === "pass") return;
    const win = a.t === "tsumo" || a.a === "ron", nm = { tsumo: "ツモ", kyuushu: "流す", ankan: "カン", kakan: "カン" }[a.t] || { ron: "ロン", pon: "ポン", chi: "チー", kan: "カン" }[a.a];
    b.push(`<button class="${win ? "main" : ""}" data-opt="${i}">${nm}${a.use && a.a !== "kan" ? `<span class="use">${sortTiles(a.use).map((t) => ti(t)).join("")}</span>` : a.kind !== undefined ? tk(a.kind) : ""}</button>`);
  });
  if (U.v.phase === "react") { say = `${relName(U.v.pending.from)}が ${ti(U.v.pending.tile)} を${U.v.pending.kind === "kakan" ? "加えてカン" : "捨てました"}`; b.push(`<button data-opt="${o.findIndex((a) => a.a === "pass")}">スキップ</button>`); }
  if (o.some((a) => a.riichi)) b.push(`<button data-act="riichi" aria-pressed="${!!U.riichi}">${U.riichi ? "やめる" : "リーチ"}</button>`);
  if (U.v.phase === "discard") b.unshift(U.sel !== null && U.sel !== undefined ? `<button class="main cut" data-act="cut">${U.riichi ? "リーチして" : ""}${ti(U.sel)} を切る</button>` : `<button class="cut ${U.riichi ? "" : "idle"}" disabled>` + (U.riichi ? "リーチして切る牌を選ぶ" : "上の牌を押して選ぶ") + "</button>");
  // 切るボタンと、鳴き・リーチの選択だけを中央に置く
  const cut = U.v.phase === "discard" ? b.shift() : "";
  return `<div class="acts">${cut}${say ? `<p class="say">${say}</p>` : ""}${b.length ? `<div class="picks ${cut ? "side" : b.length > 3 ? "many" : ""}">${b.join("")}</div>` : ""}</div>`;
}
function playScreen() {
  if (U.done) return resultScreen();
  const v = U.v, mine = v.options.length > 1, x = U.choice ? U.x : U.hint ? explain(v, analysis(), analysis().best.action) : null;
  const hl = x ? [...x.reasons, ...(U.choice ? x.mine : [])].map((r) => r.hl) : [];
  return `<div class="play ${U.fold ? "fold" : ""}">${top(v, `<button data-act="hint" aria-pressed="${!!U.hint}" ${mine && !U.choice ? "" : "disabled"}>ヒント</button><button data-act="ask" aria-pressed="${!!U.asking}" ${mine ? "" : "disabled"}>質問</button><button data-act="home">中断</button>`)}${mat(v, hl)}${handRow(v, { x, choice: U.choice, canPlay: mine && !U.choice && v.phase === "discard", showDanger: !!x, an: x && analysis() })}${actions()}
  ${x || U.asking ? `<div class="paper">${x ? paper(v, analysis(), x, U.choice) : ""}${U.asking ? chat() + `<div class="btns">${steps(cur()).length ? '<button data-act="lookback">1手前を見る</button>' : ""}${keepBtn()}</div>` : `<div class="btns"><button data-act="more">もっと詳しく(AI)</button><button data-act="ask">この盤面に質問</button>${steps(cur()).length ? '<button data-act="lookback">1手前を見る</button>' : ""}${keepBtn()}</div>`}</div>` : `<div class="paper idle"><p class="note">${v.phase === "react" && mine ? "鳴くか、スキップするかを選ぶと、先生の答えが出ます。" : "捨てたい牌を押して選び、同じ牌をもう一度押すか「切る」ボタンを押すと捨てられます。捨てた後、ここに先生の答えと理由が出ます。迷ったら、上の「ヒント」で先に見られます。"}</p>${steps(cur()).length ? '<div class="btns"><button data-act="lookback">1手前を見る</button></div>' : ""}</div>`}</div>`;
}

/* ---------- 感想戦・見返し ---------- */
function startReview(g, live = false, at) {
  run++;
  const st = steps(g); if (!st.length) { toast("まだ見返せる場面がありません。"); return; }
  const i = at === undefined ? (live ? st.length - 1 : -1) : at;
  U = { screen: "review", g, st, ongoing: live, i: Math.max(0, i), home: i < 0, sum: summary(g, st), reveal: false, back: live ? U : null };
  if (!U.home) go(U.i); else { render(); toTop(); }
}
function go(i) {
  U.i = Math.min(U.st.length - 1, Math.max(0, i)); U.home = false; U.alt = null; U.draft = "";
  Object.assign(U, open(U.g, U.st[U.i])); render(); toTop();
}
const stepName = (st) => { const h = U.g.hands[st.h].init; return `${h.wind ? "南" : "東"}${h.kyoku + 1}局${h.honba ? h.honba + "本場" : ""}`; };
function reviewHome() {
  const m = U.sum, max = Math.max(1200, ...m.notes.map((n) => Math.min(n.loss || 0, 4000)));
  const w = m.worst && CATS[m.worst], g = U.g;
  const list = g.chats?.summary || [];
  const sv = U.saved, at = sv && sv.n !== null ? U.st.findIndex((s) => s.n >= sv.n) : -1;
  return `<div class="page"><h1>${sv ? "覚えておきたい局" : "感想戦"}</h1>${sv ? `<p>${day(sv.date)}に残した${sv.name}</p><label class="f" for="memo">メモ<input id="memo" value="${esc(sv.memo)}" maxlength="60" placeholder="例：リーチを受けて降りた局"></label>${at >= 0 ? `<div class="btns"><button class="main" data-go="${at}">残した場面を開く</button></div>` : ""}` : ""}<p>${m.total}回の選択のうち、${m.good}回がおすすめと同じか、同じくらい有力でした。${g.final ? `結果は${g.final.rank.indexOf(0) + 1}位(${g.final.scores[0]}点)です。` : ""}</p>
  <h2>${w ? "次の課題：" + w[0] : "大きなくせは見つかりませんでした"}</h2><p>${w ? w[1] : "この調子で、押し引き(攻めるか守るか)の理由を言葉にしながら打ってみましょう。"}</p>
  ${Object.keys(m.cats).length ? `<table>${Object.entries(m.cats).sort((a, b) => b[1].loss - a[1].loss).map(([k, c]) => `<tr><td>${CATS[k][0]}</td><td class="n">${c.count}回</td></tr>`).join("")}</table>` : ""}
  <h2>大事な場面</h2><div class="stack">${m.key.map((k) => `<button data-go="${U.st.findIndex((s) => s.h === k.h && s.n === k.n)}">${stepName(k)} ${k.cat ? CATS[k.cat][0] : "攻めと守りが切り替わった場面"}</button>`).join("") || "<p>差が大きい場面はありませんでした。1手ずつ見返せます。</p>"}</div>
  <h2>対局の流れ</h2><p class="note">棒が高いほど、おすすめとの差が大きかった場面です。押すとその場面が開きます。</p>
  <div class="graph">${m.notes.map((n, i) => `<button class="${n.level === "miss" ? "m" : n.level === "close" ? "c" : ""}" data-go="${i}" aria-label="${i + 1}手目"><i style="height:${Math.max(4, (Math.min(n.loss || 0, 4000) / max) * 100)}%"></i></button>`).join("")}</div>
  <div class="btns"><button class="main" data-go="0">最初から1手ずつ見る</button><button data-act="sumai">AIに全体の講評を聞く</button><button data-act="home">最初の画面へ</button></div>${sv ? `<div class="btns">${U.drop ? '<span>この局とメモを消しますか？</span><button data-act="dropyes">消す</button><button data-act="dropno">やめる</button>' : '<button data-act="drop">この局を消す</button>'}</div>` : ""}<div class="chat pastbox">${pastList(g)}</div>
  <div class="chat" ${list.length || U.busy === "summary" ? "" : "hidden"}>${list.map((x) => (x.role === "assistant" ? `<div class="a ${x.err ? "err" : ""}">${rich(x.content)}</div>` : "")).join("")}${U.busy === "summary" ? `<div class="a" id="live">${U.live ? rich(U.live) : "対局全体を見ています…"}</div>` : ""}</div></div>`;
}
function reviewScreen() {
  if (U.home) return reviewHome();
  const { v, an, s } = U, st = U.st[U.i], ch = U.alt || st.action, x = explain(v, an, ch), hl = [...x.reasons, ...x.mine].map((r) => r.hl);
  const canAlt = v.phase === "discard";
  const alts = v.options.map((a, i) => [a, i]).filter(([a]) => a.t !== "discard");
  return `<div class="play rev ${U.fold ? "fold" : ""}">${top(v, `<button data-act="${U.ongoing ? "resume" : "revhome"}">${U.ongoing ? "対局に戻る" : "まとめへ"}</button>`)}${mat(v, hl)}
  ${U.reveal ? `<div class="reveal">${[1, 2, 3].map((i) => `<div><b>${relName(i)}</b>${sortTiles(s.players[i].hand).map((t) => ti(t)).join("")}</div>`).join("")}</div>` : ""}
  ${handRow(v, { x, choice: ch, canPlay: canAlt, showDanger: true, an })}
  <div class="acts"><div class="stepper"><button data-go="${U.i - 1}" ${U.i ? "" : "disabled"}>1手戻る</button><select id="jump" aria-label="局を選ぶ">${U.g.hands.map((h, i) => { const f = U.st.findIndex((q) => q.h === i); return f < 0 ? "" : `<option value="${f}" ${st.h === i ? "selected" : ""}>${stepName(U.st[f])}${st.h === i ? ` ${v.turnNo || 1}巡目` : ""}</option>`; }).join("")}</select><button data-go="${U.i + 1}" ${U.i < U.st.length - 1 ? "" : "disabled"}>1手進む</button></div>${foldBtn()}</div>
  <div class="paper">${U.alt ? '<p class="note">別の選び方を試しています。<button class="plain" data-act="unalt">実際の選択に戻す</button></p>' : ""}${paper(v, an, x, ch)}
  <p class="note">${canAlt ? "手牌を押すと、別の牌を切っていた場合と比べられます。" : ""}</p>
  <div class="btns">${alts.map(([a, i]) => `<button data-alt="${i}">${esc(actionName(a))}の場合</button>`).join("")}${U.ongoing ? "" : `<button data-act="reveal">${U.reveal ? "相手の手牌を隠す" : "相手の手牌も見る"}</button>`}${keepBtn()}</div>${chat()}</div></div>`;
}

/* ---------- AI ---------- */
let abort = null;
function currentText() {
  const chosen = isReview() ? U.alt || U.st[U.i].action : U.choice;
  const an = isReview() ? U.an : analysis();
  const g = gameNow(), p = pos(), open = isReview() && !!U.reveal;
  return [positionText(U.v, an, chosen) + (open ? revealText(U.s, 0) : ""), flowText(g, p.h, p.n), pastText(g, p.h), talksText(g, chatKey(), open)].filter(Boolean).join("\n\n");
}
async function question(q) {
  q = q.trim(); if (!q) return toast("質問を入力してください。");
  if (U.busy) return toast("前の質問に答えています。");
  U.asking = true;
  if (!canAsk()) { U.draft = q; render(); toast(ART ? "ここではClaudeに質問できません。" : "設定でAPIキーを入れると質問できます。"); return scrollChat(); }
  const g = gameNow(), key = chatKey(), list = ((g.chats ||= {})[key] ||= []);
  const chosen = isReview() ? U.alt || U.st[U.i].action : U.choice;
  // 会話は盤面ごと。盤面と流れと前の質問は、送る時に作り直して最初の質問に付ける(記録には残さない)
  await talk(g, key, list, { role: "user", content: (chosen ? `(生徒が選んだ行動: ${actionName(chosen, U.v)})\n` : "") + q, show: q }, currentText() + "\n\n# 質問\n", { s: structuredClone(U.s), g: { length: g.length, first: g.first } });
}
async function talk(g, key, list, msg, ctx = "", at = null) {
  const owner = U; msg.at = Date.now(); list.push(msg); owner.busy = key; owner.live = ""; owner.draft = ""; render(); scrollChat();
  abort = new AbortController();
  const hist = []; for (const m of list) if (!m.err && !m.failed) hist.push({ role: m.role, content: m.role === "user" && ctx ? m.show : m.content });
  hist[hist.length - 1].content = msg.content; hist[0].content = ctx + hist[0].content;
  const signal = abort.signal;
  if (ART && !sample) { sample = (await window.claude?.use("sample")) || null; sampleOff = !sample; }
  const send = ART ? (o) => (sample ? askClaude(sample, o) : { ok: false, text: "ここではClaudeに質問できません。「盤面をコピー」してチャットで聞けます。" }) : (o) => ask({ key: set.key, model: set.model, ...o });
  const did = [], calc = at ? makeCalc(at.s, at.g, (label) => { did.push(label); owner.live = `「${label}」を計算しています…`; const e = $("live"); if (e && U === owner && owner.busy === key) e.textContent = owner.live; }) : undefined;
  const r = await send({ messages: hist, signal, calc, onText: (t) => { if (!t) return; owner.live = t; const e = $("live"); if (e && U === owner && owner.busy === key) e.innerHTML = rich(t); } });
  owner.busy = null; owner.live = "";
  if (r.ok) list.push({ role: "assistant", content: r.text, at: Date.now(), ...(did.length ? { calc: [...new Set(did)] } : {}) }); else { msg.failed = true; list.push({ role: "assistant", content: r.text, err: true }); }
  // 失敗した質問が最初の1件なら、盤面の文は次の質問で付け直す
  if (msg.failed) msg.err = true;
  persist(); if (U === owner) { keepDraft(); render(); }
}
const keepDraft = () => { const e = $("qtext"); if (e) U.draft = e.value; };
const scrollChat = () => reveal([...document.querySelectorAll("#msgs .q")].pop() || $("chat"));
async function summaryAI() {
  if (!canAsk()) return toast(ART ? "ここではClaudeに質問できません。" : "設定でAPIキーを入れると使えます。");
  if (U.busy) return;
  const m = U.sum, g = U.g, list = ((g.chats ||= {}).summary = []);
  const scenes = m.key.map((k, i) => { const p = open(g, k); return `## 場面${i + 1}\n` + positionText(p.v, p.an, k.action); }).join("\n\n");
  const content = `${U.saved ? "1局だけ" : "1回の対局"}を振り返ります。結果: ${g.final ? g.final.rank.indexOf(0) + 1 + "位、" + g.final.scores[0] + "点" : "途中"}。${m.total}回の選択のうち${m.good}回がおすすめと同じか同程度。差があった選択の内訳: ${Object.entries(m.cats).map(([k, c]) => CATS[k][0] + c.count + "回").join("、") || "なし"}。\n\n${scenes}\n\n# お願い\n対局全体の講評をしてください。良かった点、くせ、次の対局で意識することを1つだけ、の順に、700字以内で。判断の良し悪しは、その時に見えていた情報で評価し、結果の運とは分けてください。`;
  await talk(g, "summary", list, { role: "user", content, show: "" });
}

/* ---------- そのほかの画面 ---------- */
const day = (d) => new Date(d).toLocaleDateString("ja-JP", { month: "long", day: "numeric" });
function home() {
  const demo = [4, 5, 6, 12, 13, 27], g = db.current;
  return `<div class="page"><div class="hero"><h1>麻雀コーチ</h1><div class="demo">${demo.map((k, i) => `<span>${tk(k)}${i === 5 ? PEN : ""}</span>`).join("")}</div><p>1打ごとに、切る牌とその理由、大きな考え方を先生が教えます。</p></div>
  <div class="stack">${U.confirm ? '<p>途中の対局を終わりにして、新しく始めますか？ 途中の対局は残りません。</p><button class="main" data-act="newyes">新しく始める</button><button data-act="home">やめる</button>' : g ? '<button class="main" data-act="resume">対局を続ける</button><button data-act="new">新しく対局を始める</button>' : '<button class="main" data-act="new">対局を始める</button>'}<button data-act="settings">設定</button><button data-act="rules">遊び方・ルール・言葉</button></div>
  <h2>覚えておきたい局</h2><div class="games">${kept(db).map((x) => `<button data-saved="${x.id}"><span>${day(x.date)} ${x.name}</span><b>${esc(x.memo) || "メモなし"}</b></button>`).join("") || "<p>先生の答えや結果の画面で「この局を覚えておく」を押すと、ここに残ります。</p>"}</div>
  <h2>感想戦</h2><div class="games">${db.games.length ? db.games.map((x, i) => `<button data-game="${i}"><span>${day(x.date)} ${x.length === "east" ? "東風戦" : "半荘戦"}</span><b>${x.final.rank.indexOf(0) + 1}位 ${x.final.scores[0]}点</b></button>`).join("") : "<p>対局が終わると、ここから1手ずつ見返せます。</p>"}</div>${ART ? `<p class="note">${cloud.status === "on" ? "対局の記録は、あなた専用の場所に保存しています。別の端末でも続きから打てます。" : "今は、対局の記録をこの端末にだけ保存しています。"}</p><claude-share></claude-share>` : ""}</div>`;
}
const sel = (id, name, opts) => `<label class="f" for="${id}">${name}<select id="${id}" data-set="${id}">${opts.map(([v, n]) => `<option value="${v}" ${set[id] === v ? "selected" : ""}>${n}</option>`).join("")}</select></label>`;
const ck = (id, name) => `<label class="ck" for="${id}"><input type="checkbox" id="${id}" data-set="${id}" ${set[id] ? "checked" : ""}>${name}</label>`;
function settings() {
  return `<div class="page"><h1>設定</h1>${sel("length", "対局の長さ", [["east", "東風戦(短め)"], ["south", "半荘戦(長め)"]])}${sel("level", "相手の強さ", [["weak", "弱い"], ["normal", "普通"]])}<p class="note">長さと強さは、次の対局から変わります。</p>
  ${sel("stop", "先生の答えを見せる時", [["always", "毎回"], ["diff", "おすすめと差がある時だけ"]])}${ck("names", "牌の名前を文字でも表示する")}${ck("land", "スマホでは横画面で打つ")}<p class="note">スマホの向きを変えても画面が回らない時は、これを入れてスマホを横に持ってください。対局中の「横」ボタンでも切り替えられます。</p>
  ${ART ? `<h2>Claudeへの質問</h2>${ck("autoAI", "毎回、Claudeの詳しい説明も自動で出す")}<p class="note">質問は、あなたのClaudeの利用枠を使います。最初の質問の時に、許可を求める画面が出ます。</p>` : `<h2>AIへの質問</h2><label class="f" for="key">APIキー<input id="key" type="password" autocomplete="off" spellcheck="false" placeholder="sk-ant-" value="${esc(set.key)}"></label>
  <div class="btns"><button class="main" data-act="savekey">キーを保存する</button><button data-act="delkey">キーを消す</button></div>
  <p class="note">キーはこの端末のブラウザの中だけに保存し、質問する時にAnthropicへ直接送ります。同じ場所(github.io)で公開しているあなたの他のページからも読めるため、Console(キーの管理画面)で使用額の上限を付けておくと安心です。</p>
  ${sel("model", "AIモデル", MODELS)}${ck("autoAI", "毎回、AIの詳しい説明も自動で出す")}<p class="note">質問すると、盤面と質問の内容がAnthropicに送られます。</p>`}
  <div class="btns"><button data-act="home">最初の画面へ</button></div></div>`;
}
const rules = () => `<div class="page"><h1>遊び方と言葉</h1><h2>牌の捨て方</h2><ol><li>捨てたい牌を押します。牌が少し浮き上がります。</li><li>同じ牌をもう一度押すか、下の赤い「切る」ボタンを押すと捨てられます。</li><li>選び直す時は、別の牌を押します。</li></ol><p>先生の答えを読んだら、「次へ」で進みます。</p><h2>ルール</h2><p>4人麻雀、25,000点持ち。赤ドラは各種1枚、喰いタンと後付けはあり、一発と裏ドラもあります。</p><ul><li>2人以上が同時にロンした時は、全員が上がりになります。</li><li>誰かの点数が0点を下回ると、対局が終わります。</li><li>最後の局で親が上がるかテンパイで1位なら終わり、1位でなければ続きます。延長戦はありません。</li><li>カンのドラは、どのカンでもすぐに増えます。</li><li>途中で流れるのは九種九牌だけです。流し満貫はありません。</li><li>鳴いてすぐ同じ牌や、同じ並びの反対側の牌は切れません(喰い替え禁止)。</li></ul>
<h2>よく出る言葉</h2><table>${[["テンパイ", "あと1枚で上がれる形"], ["シャンテン", "テンパイまでに必要な枚数。1シャンテンなら、あと1枚でテンパイ"], ["現物", "その相手が捨てた牌。その相手にはロンされない"], ["スジ", "相手が捨てた牌から3つ離れた牌。両側で待つ形には当たらないので、比較的安全"], ["役牌", "3枚そろえるだけで役になる字牌(白・發・中、場の風、自分の風)"], ["フリテン", "自分の待ち牌を自分で捨てている状態。ロンできず、ツモでしか上がれない"], ["オーラス", "最後の局"]].map(([a, b]) => `<tr><th>${a}</th><td>${b}</td></tr>`).join("")}</table>
<h2>先生の助言について</h2><p>助言は、上がりの見込み・点数・危険度を簡単なモデルで計算した目安です。いつも最善とは限りません。AIの説明も間違うことがあるので、数字は画面の計算結果を優先してください。</p><div class="btns"><button data-act="home">最初の画面へ</button></div></div>`;

let lastKey = "";
function render() {
  const p = box(), at = p ? p.scrollTop : scrollY, turned = layout();
  const key = U.screen + (U.done || U.home || !U.v ? "" : chatKey() + !!U.choice), same = key === lastKey;
  lastKey = key; app.innerHTML = ({ home, settings, rules, play: playScreen, review: reviewScreen })[U.screen]();
  if (!same) return;
  const q = box(); // 同じ場面の描き直しなら、読んでいた位置に戻す
  if (turned || !!q !== !!p) { if (document.querySelector("#msgs > *")) scrollChat(); } else if (q) q.scrollTop = at; else window.scrollTo(0, at);
}
addEventListener("resize", () => { if (document.activeElement?.id !== "qtext" && layout()) { keepDraft(); render(); } });
// 横に回している時は、文字を打つ間だけ縦に戻す
app.addEventListener("focusin", (e) => { if (e.target.id === "qtext" && document.documentElement.classList.contains("rot")) { upright = true; layout(); }
  if (e.target.id === "qtext") reveal(e.target); });
function show(screen) { run++; U = { screen }; render(); toTop(); }
function resume() {
  if (!cur()) return show("home");
  U = { screen: "play" }; refresh(); render(); toTop(); loop();
}
const ACT = {
  home: () => show("home"), settings: () => show("settings"), rules: () => show("rules"), resume: () => (U.back ? ((U = U.back), render()) : resume()),
  new: () => { if (!cur()) return ACT.newyes(); U.confirm = true; render(); },
  newyes: () => { db.current = newGame({ length: set.length, level: set.level }); persist(); resume(); },
  riichi: () => { U.riichi = !U.riichi; U.sel = null; render(); },
  cut: () => { const a = U.v.options.find((o) => o.t === "discard" && o.tile === U.sel && !!o.riichi === !!U.riichi); if (a) choose(a); },
  rotate: () => { set.land = !set.land; persist(); keepDraft(); render(); toTop(); },
  hint: () => { U.hint = !U.hint; U.asking = false; keepDraft(); render(); },
  // 自分の番の時は、もう一度押すと質問の欄を閉じて盤面に戻る
  ask: () => { const close = U.asking && !U.choice && !U.fold; keepDraft(); U.fold = false; U.asking = !close; render(); if (!close) scrollChat(); },
  fold: () => { U.fold = !U.fold; document.querySelector(".play").classList.toggle("fold", U.fold); document.querySelector(".foldb").textContent = U.fold ? "答えを見る" : "盤面を見る"; },
  more: () => question("この場面の考え方を、くわしく教えてください。"),
  // 打っている途中の局は印だけ付け、局が終わった時に写しを残す
  keep: () => {
    const [g, h, n] = keepAt();
    if (handDone(g, h)) toast(KEPT[keepHand(db, g, h, n)]);
    else if (g.keep?.h === h) { delete g.keep; toast("残すのをやめました。"); }
    else if (kept(db).length >= KEEP_MAX) toast(KEPT.full);
    else { g.keep = { h, n }; toast("この局が終わったら残します。"); }
    persist(); keepDraft(); render();
  },
  drop: () => { U.drop = true; render(); }, dropno: () => { U.drop = false; render(); },
  dropyes: () => { dropHand(db, U.saved.id); persist(); show("home"); toast("局を消しました。"); },
  next, nexthand: resume, send: () => question($("qtext").value), stop: () => abort?.abort(),
  copy: async () => { const t = currentText() + "\n\n# 質問\n" + ($("qtext")?.value || ""); try { await navigator.clipboard.writeText(t); toast("盤面をコピーしました。"); } catch { toast("コピーできませんでした。"); } },
  lookback: () => startReview(U.done?.g || cur(), true), toreview: () => startReview(U.done.g), revhome: () => { U.home = true; render(); toTop(); },
  reveal: () => { if (U.ongoing) return; keepDraft(); U.reveal = !U.reveal; render(); }, unalt: () => { U.alt = null; render(); }, sumai: summaryAI,
  savekey: () => { set.key = $("key").value.trim(); persist(); toast(set.key ? "キーを保存しました。" : "キーが空です。"); }, delkey: () => { set.key = ""; persist(); render(); toast("キーを消しました。"); },
};
app.addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b || b.disabled) return;
  const d = b.dataset;
  if (upright && d.act !== "copy") upright = false;
  if (d.act) return ACT[d.act]();
  if (d.tile !== undefined) {
    const id = +d.tile;
    if (isReview()) { const a = U.v.options.find((o) => o.t === "discard" && o.tile === id && !o.riichi); if (a) { keepDraft(); U.alt = a; render(); } return; }
    if (U.sel === id) return ACT.cut();
    keepDraft(); U.sel = id; return render();
  }
  if (d.opt !== undefined) return choose(U.v.options[+d.opt]);
  if (d.alt !== undefined) { U.alt = U.v.options[+d.alt]; return render(); }
  if (d.go !== undefined) return go(+d.go);
  if (d.ask) return question(d.ask);
  if (d.scene) return openScene(d.scene);
  if (d.saved) { const x = kept(db).find((y) => y.id === d.saved); if (x) { startReview(x.g); U.saved = x; render(); } return; }
  if (d.game !== undefined) return startReview(db.games[+d.game]);
});
app.addEventListener("change", (e) => {
  const t = e.target;
  if (t.id === "jump") return go(+t.value);
  if (t.id === "memo") { U.saved.memo = t.value.trim(); persist(); return toast("メモを保存しました。"); }
  if (t.dataset.set) { set[t.dataset.set] = t.type === "checkbox" ? t.checked : t.value; persist(); toast("設定を変えました。"); }
});
app.addEventListener("toggle", (e) => { if (e.target.matches?.(".past")) U.past = e.target.open; }, true);
document.addEventListener("keydown", (e) => { if (isReview() && !U.home && !/TEXTAREA|SELECT|INPUT/.test(e.target.tagName)) { if (e.key === "ArrowLeft") go(U.i - 1); if (e.key === "ArrowRight") go(U.i + 1); } });
if (!ART) { render(); navigator.serviceWorker?.register("sw.js").catch(() => {}); }
else {
  const hot = window.claude?.hot; let started = false, last = 0;
  const start = () => { if (started) return; started = true; const d = hot?.data; if (d?.play && cur()) { resume(); U.draft = d.draft || ""; } else render(); };
  hot?.snapshot(() => ({ play: U.screen === "play", draft: $("qtext")?.value || "" }));
  const pull = async () => {
    last = Date.now();
    try { if (await cloud.pull(() => started && U.screen !== "home")) save(); } catch { cloud.status = "off"; }
    if (started && U.screen === "home" && !U.confirm) render();
  };
  setTimeout(start, 8000); // 保存場所の返事が遅い時は、この端末の記録で始める
  (async () => {
    try {
      const [d, u] = await Promise.all([window.claude?.use("db"), window.claude?.use("user")]), id = await u?.id();
      if (d && id) { cloud.connect(d.collection("data/users/" + id)); await pull(); document.addEventListener("visibilitychange", () => { if (!document.hidden && U.screen === "home" && Date.now() - last > 20000) pull(); }); }
      else cloud.status = "off";
    } catch { cloud.status = "off"; }
    start();
  })();
}
