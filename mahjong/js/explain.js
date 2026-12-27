// 計算結果を、短い理由(牌つき)と大きな考え方の文章にする
import { kindOf, isHonor, isYaochu, kindName, tileName, isRed, numOf, doraOf, countsOf } from "./tiles.js";
import { MODE, findOption, grade, actionName, tileDanger, flex } from "./advisor.js";
import { relName } from "./view.js";
import { rivals } from "./rivals.js";

const pct = (x) => Math.round(x * 100);
const shName = (s) => (s === 0 ? "テンパイ(あと1枚で上がり)" : `あと${s + 1}枚で上がり(${s}シャンテン)`);
const names = (ks) => ks.map(kindName).join("・");
// 理由 = {text, tiles:[kind], hl:{seat, kinds}|null}
export function explain(v, an, action) {
  const best = an.best, mine = findOption(an, action) || best, rv = rivals(v, an), g = grade(an, action);
  const right = !!rv?.list.some((r) => r.o === mine); // 正解が2つ以上あり、そのどれかを選んだ
  const R = [], same = mine === best, ba = best.action, me = v.players[v.seat];
  const add = (text, tiles = [], hl = null) => R.push({ text, tiles, hl });

  if (ba.t === "tsumo" || ba.a === "ron") add("上がれる形です。確実な点数と、相手の上がりを止める効果の両方が手に入ります。");
  else if (ba.t === "kyuushu") add("么九牌(1・9・字牌)が9種類以上あり、上がりまで遠い手です。流してやり直すほうが得です。");
  else if (best.kan) add(best.kanOk ? "手の進み方を落とさずに、ドラが1枚増えます。今は強い攻めを見せている相手もいません。" : "待ちが変わらず、ドラが増えるカンです。", [ba.t === "ankan" ? ba.kind : kindOf(ba.tile)]);
  else if (v.phase === "discard") {
    const k = kindOf(ba.tile), e = best.e, d = { ...best.danger }, main = an.ctx.strong[0];
    // 誰にも当たりにくい牌なら、一番警戒する相手について説明する
    if (d.worst && main && d.worst.rate <= 0.01) d.worst = { ...tileDanger(v, main.seat, k), seat: main.seat };
    if (an.mode === "defend") {
      if (d.worst) add(d.worst.rate <= 0.01 ? `${kindName(k)}は${d.worst.note}なので、${relName(d.worst.seat, v.seat)}にはほぼ当たりません。` : `手の中では${kindName(k)}が一番当たりにくい牌です(${d.worst.tag})。`, [k], { seat: d.worst.seat, kinds: [k, ...sujiOf(k)] });
      add(`自分の手は${shName(e.shanten)}。上がれる見込みは約${pct(e.win)}%で、危険な牌を切ってまで進める価値が足りません。`);
    } else {
      if (e.shanten === 0 && e.info) {
        add(`${kindName(k)}を切ると${shName(0)}。待ちは${names(e.info.waits)}で、残りは最大${e.info.waitN}枚です。`, e.info.waits);
        if (e.info.furiten) add("ただし、待ちの牌を自分で捨てているため(フリテン)、ツモでしか上がれません。");
        if (ba.riichi) add(`リーチで点数が上がります。ドラ以外に役がなくても上がれるようになります。`);
        else if (e.closed && !me.riichi && v.options.some((o) => o.riichi)) add("ここはリーチをかけず、手を変えられる余地や守りの余地を残すほうが得です。");
      } else {
        add(`${kindName(k)}を切ると${shName(e.shanten)}で、手が進む牌は${e.ukeire.length}種類・最大${e.ukeN}枚です。`, e.ukeire.map((x) => x.kind));
        const c = countsOf(v.hand);
        const alone = c[k] === 1 && (isHonor(k) || ![-2, -1, 1, 2].some((x) => numOf(k) + x >= 1 && numOf(k) + x <= 9 && c[k + x]));
        if (alone) add(isHonor(k) ? `${kindName(k)}は1枚だけの字牌で、横につながりません。${v.left[k] <= 1 ? "場にも見えていて、重なる見込みも薄いです。" : "3枚そろえる以外に使い道がありません。"}` : `${kindName(k)}は周りに仲間がいない孤立した牌です。${isYaochu(k) ? "端の牌は、つながる相手も少なめです。" : ""}`, [k]);
        if (e.next && e.shanten === 1) add(`テンパイした時の待ちは、平均で約${e.next.toFixed(1)}枚になる見込みです。`);
      }
      if (e.est.yaku.length && e.shanten > 0) add(`見込める役と点数の種：${[...new Set(e.est.yaku)].slice(0, 4).join("、")}。`);
      if (d.worst && an.ctx.strong.length) add(`${kindName(k)}は${relName(d.worst.seat, v.seat)}に対して「${d.label}」(${d.worst.tag})です。`, [k], { seat: d.worst.seat, kinds: [k, ...sujiOf(k)] });
    }
  } else {
    const pass = an.options.find((o) => o.action.a === "pass"), call = same && ba.a !== "pass" ? best : an.options.find((o) => o.action.a !== "pass" && o.action.a !== "ron" && !o.kan);
    const pk = kindOf(v.pending.tile);
    if (ba.a !== "pass") {
      add(`${kindName(pk)}を鳴くと、${shName(pass.e.shanten)}から${shName(best.e.shanten)}へ進みます。`, [pk]);
      add(`上がれる見込みは約${pct(pass.e.win)}%から約${pct(best.e.win)}%へ。${best.e.est.yaku.length ? "役のあては" + [...new Set(best.e.est.yaku)].slice(0, 3).join("、") + "です。" : ""}`);
      if (best.then !== undefined) add(`鳴いた後は${tileName(best.then)}を切ります。`, [kindOf(best.then)]);
    } else {
      if (call?.noYaku) add("鳴くとリーチができなくなり、上がるための役のあてもありません。", [pk]);
      else if (call && call.e.shanten >= pass.e.shanten) add("鳴いても上がりまでの枚数が減りません。手の内を見せるだけになります。", [pk]);
      else if (call) add(`鳴くと点数が下がり(見込み約${Math.round(call.e.value / 100) * 100}点)、守りに使える牌も減ります。鳴かない場合の見込みは約${Math.round(pass.e.value / 100) * 100}点です。`, [pk]);
      else add("カンをすると手の内を見せ、相手のドラも増やします。ここでは得になりません。", [pk]);
      if (an.ctx.strong.length) add(`${relName(an.ctx.strong[0].seat, v.seat)}が攻めてきているので、守れる形を残します。`);
    }
  }
  const M = [];
  if (!same && !right) compare(v, an, mine, best, (text, tiles = [], hl = null) => M.push({ text, tiles, hl }));
  return { grade: right ? { ...g, level: "both" } : g, rivals: rv, best: ba, bestName: actionName(ba, v), reasons: R.slice(0, 4), mine: M.slice(0, 3), macro: macro(v, an), modeName: MODE[an.mode], mode: an.mode };
}
export const sujiOf = (k) => (isHonor(k) ? [] : [k - 3, k + 3].filter((x) => x >= 0 && x < 27 && Math.floor(x / 9) === Math.floor(k / 9)));

function compare(v, an, mine, best, add) {
  const a = mine.action;
  if (best.ev >= 1e6) return add("選んだ行動だと、この上がりを逃します。");
  if (a.t !== "discard" || best.action.t !== "discard") {
    if (mine.kan) add("カンは手の内を見せ、相手のドラも増やすことがあります。今は得が小さい場面です。");
    return;
  }
  const k = kindOf(a.tile), x = mine.e, y = best.e, n = kindName(k), dora = v.doraInd.map(doraOf);
  const dm = mine.danger, db = best.danger;
  if (k === kindOf(best.action.tile) && !!a.riichi !== !!best.action.riichi) return add(a.riichi ? "リーチをすると手を変えられず、危険な牌も止められません。" : "リーチをしない分、点数が下がります。");
  if (an.ctx.strong.length && dm.cost > db.cost + 60 && dm.worst) add(`${n}は${relName(dm.worst.seat, v.seat)}に当たる危険が高めです(${dm.worst.tag})。`, [k], { seat: dm.worst.seat, kinds: sujiOf(k) });
  if (isRed(a.tile) || dora.includes(k)) add(`${tileName(a.tile)}はドラです。使えれば点数が上がるので、手放すのは損になりやすいです。`, [k]);
  if (an.mode !== "defend") {
    if (x.shanten > y.shanten) add(`${n}を切ると${shName(x.shanten)}になり、上がりが1段階遠のきます。`, [k]);
    else if (x.ukeN < y.ukeN) {
      const lost = y.ukeire.filter((u) => !x.ukeire.some((w) => w.kind === u.kind)).map((u) => u.kind);
      add(`${n}を切ると、手が進む牌が最大${x.ukeN}枚に減ります(おすすめは${y.ukeN}枚)。${lost.length ? "失うのはこの牌です。" : ""}`, lost.length ? lost : x.ukeire.map((u) => u.kind));
    } else if (x.shanten > 0 && x.value < y.value * 0.85) add(`${n}を切ると、見込める点数が下がります。`, [k]);
    else if (flex(v, k) > flex(v, kindOf(best.action.tile))) add(`${n}のほうが${isHonor(k) ? "重なった時に役になりやすく" : "横につながりやすく"}、残す価値があります。`, [k]);
  }
}

function macro(v, an) {
  const { ctx, best, mode } = an, sit = ctx.sit, t = ctx.strong[0], e = best.e, T = Math.floor(v.remaining / 4);
  const who = t ? relName(t.seat, v.seat) : "", tail = sit.note ? ` 点数の状況も大事です：${sit.note}。` : "";
  if (best.ev >= 1e6) return { title: "上がれる時は上がる", text: "1回の上がりは、自分の得点だけでなく、相手3人のチャンスも同時に消します。もっと高い手を待つのは、点差の都合でどうしても必要な時だけです。" + tail };
  if (!e) return { title: "ドラを増やす行動は、自分が有利な時に", text: "カンで増えるドラは全員のものです。自分の手が早く、相手が攻めていない時ほど得になります。" + tail };
  if (mode === "defend") return { title: "先に攻められ、自分が遠いなら守る", text: `${who}が${t.why}で先に攻めています。自分の手は${e.shanten === 0 ? "形になっていても安いか、待ちが苦しい" : "まだ上がりまで遠い"}状態です。麻雀は4人で打つので、上がれない局のほうが多くなります。失点を小さくして次の局に点棒を残すのも、勝つための一手です。` + tail };
  if (t && mode === "attack") return { title: "見返りが危険を上回るなら押し返す", text: `${who}は攻めていますが(${t.why})、自分も${e.shanten === 0 ? "テンパイ" : "上がりに近い形"}です。「上がりの近さ」「点数」「危険の大きさ」の3つを比べ、得が大きいので前に出ます。次に危険な牌を引いたら、もう一度比べ直します。` + tail };
  if (t) return { title: "攻めと守りの両方を残す", text: `${who}が攻めています(${t.why})。押しても引いても差が小さい場面です。安全な牌を切りながら手を進められるうちは進め、危険な牌しか残らなくなったら降ります。` + tail };
  if (v.phase === "react") return { title: "鳴きは「速さ」を「点数と守り」で買うこと", text: "鳴くと早くなりますが、リーチができず、点数が下がり、手牌が減って守りにくくなります。「上がるための役があるか」「早くなる価値があるか」の2つがそろった時に鳴きます。" + tail };
  if (e.shanten === 0) return best.action.riichi ? { title: "先にテンパイしたらリーチが基本", text: "リーチは点数を上げるだけでなく、相手に守りを考えさせ、手を遅らせます。先にかけるほど、この効果は大きくなります。" + tail } : { title: "リーチしない理由があるかを考える", text: "基本は先制リーチです。かけないのは、待ちが少ない、手が良くなる見込みが大きい、点差から失点を避けたい、といった理由がはっきりある時です。" + tail };
  if (mode === "watch") return { title: "遠い手では、安全な牌も持っておく", text: `残りは約${T}巡で、手はまだ${e.shanten}シャンテンです。無理に真っすぐ進めず、後で誰かがリーチした時に切れる牌を残しながら進めます。` + tail };
  if (T >= 13) return { title: "序盤は、いらない牌を順に整理する", text: "上がりには「3枚組が4つと、2枚組が1つ」が必要です。序盤は、つながりにくい字牌や端の牌から切り、真ん中の牌を残して、どんな牌が来ても形になりやすくします。役牌とドラは価値が高いので例外です。" + tail };
  return { title: "手が進む牌の種類と枚数を広く保つ", text: "相手が攻めてくる前に、自分が先にテンパイすることを目指します。同じ進み具合なら、来てうれしい牌が多い形を残すほど早くなります。最後の待ちが良くなるかも合わせて見ます。" + tail };
}

// 相手ごとの危険な牌の一覧(質問や危険度の表示用)
export function safeTable(v, seat) {
  const rows = [...new Set(v.hand.map(kindOf))].map((k) => ({ kind: k, ...tileDanger(v, seat, k) }));
  return rows.sort((a, b) => a.rate - b.rate);
}
