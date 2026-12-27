import { tileCode, kindCode, sortTiles, kindOf, doraOf } from "./tiles.js";
import { actionName, MODE, grade } from "./advisor.js";
import { roundName, windName, relName, rankOf } from "./view.js";

export const MODELS = [["claude-opus-5-6", "Claude Opus 5.6(おすすめ)"], ["claude-sonnet-5-6", "Claude Sonnet 5.6(軽め)"]];
export const SYSTEM = `あなたは日本のリーチ麻雀の先生です。生徒は上達を目指しています。渡された盤面について、日本語でやさしく教えてください。

守ること:
- 牌の枚数、シャンテン数、点数、危険度は、渡された「プログラムの計算結果」の数字を使う。自分で数え直した数字を出さない。
- 渡されていない情報(相手の手牌、次に来る牌など)を知っているように書かない。相手の手は「読み」であり、断定しない。
- 計算結果のおすすめに賛成できない時は、理由を示してそう言ってよい。確かでないことは、確かでないと言う。
- まず結論、次に理由、最後に「ほかの場面でも使える大きな考え方」を伝える。
- 牌は必ず [5m] のような記号で書く。m=萬子、p=筒子、s=索子、赤5は [0m]、字牌は [東][南][西][北][白][發][中]。画面で絵に変わる。
- 「この局のここまでの流れ」がある時は、捨てた順番、鳴き、リーチの時期も読みの根拠に使う。生徒の前の質問と答えがある時は、つながりのある所だけ触れ、同じ説明をくり返さない。
- 専門用語は、初めて出る時に短い説明を添える。見出しや表は使わず、短い段落で書く。長くても400字ほど。詳しく聞かれた時は長くしてよい。`;

const T = (ids) => sortTiles(ids).map(tileCode).join("");
const toCode = (a, v) => actionName(a, v).replace(/(赤?)([1-9])(萬|筒|索)/g, (_, r, n, s) => `[${r ? 0 : n}${{ 萬: "m", 筒: "p", 索: "s" }[s]}]`);
export function positionText(v, an, chosen) {
  const L = [], me = v.players[v.seat];
  L.push(`# 盤面`, `${roundName(v)}、残り${v.remaining}枚、${v.length === "east" ? "東風戦" : "半荘戦"}${v.isLast ? "(最後の局)" : ""}、供託リーチ棒${v.sticks}本`);
  L.push(`ドラ表示牌 ${v.doraInd.map(kindCode).join("")} → ドラ ${v.doraInd.map((k) => kindCode(doraOf(k))).join("")}`);
  L.push(`自分は${windName(me.wind)}家${me.wind === 0 ? "(親)" : ""}、${v.scores[v.seat]}点、${rankOf(v)}位`);
  L.push(`自分の手牌 ${T(v.hand)}${v.drawn !== null ? `(このうち引いた牌は ${tileCode(v.drawn)})` : ""}`);
  for (let i = 0; i < 4; i++) {
    const p = v.players[(v.seat + i) % 4], nm = relName(p.seat, v.seat);
    const riv = p.river.map((r) => tileCode(r.tile) + (r.riichi ? "(リーチ宣言)" : "") + (r.called !== null ? "(鳴かれた)" : "") + (r.tsumogiri && i ? "'" : "")).join("");
    L.push(`${nm}(${windName(p.wind)}家 ${v.scores[p.seat]}点${p.riichi || p.riichiPending ? " リーチ中" : ""}) 捨て牌: ${riv || "なし"}${p.melds.length ? " 鳴き: " + p.melds.map((m) => ({ chi: "チー", pon: "ポン", minkan: "カン", kakan: "カン", ankan: "暗カン" })[m.type] + T(m.tiles)).join(" ") : ""}`);
  }
  L.push("(' は引いた牌をそのまま捨てた印)");
  if (v.pending) L.push(`${relName(v.pending.from, v.seat)}が今 ${tileCode(v.pending.tile)} を捨て、鳴くかどうかを選ぶ場面`);
  if (an) {
    L.push("", "# プログラムの計算結果", `場面の判断: ${MODE[an.mode]}${an.ctx.sit.note ? "。" + an.ctx.sit.note : ""}`);
    for (const t of an.ctx.strong) L.push(`警戒する相手: ${relName(t.seat, v.seat)}(${t.why})`);
    an.options.slice(0, 5).forEach((o, i) => {
      let s = `${i + 1}. ${toCode(o.action, v)}`;
      if (o.e) s += `: ${o.e.shanten === 0 ? "テンパイ" : o.e.shanten + "シャンテン"}、手が進む牌 ${o.e.ukeire.map((x) => kindCode(x.kind) + "×" + x.n).join(" ") || "なし"}(計${o.e.ukeN}枚)、上がりの見込み約${Math.round(o.e.win * 100)}%、見込み点数約${Math.round(o.e.value / 100) * 100}点`;
      if (o.danger?.worst) s += `、${relName(o.danger.worst.seat, v.seat)}への危険度「${o.danger.label}」(${o.danger.worst.tag})`;
      L.push(s);
    });
    L.push("(上がりの見込みと見込み点数は、簡単なモデルによるめやす)");
    if (chosen) L.push(`生徒が選んだ行動: ${toCode(chosen, v)}(${{ best: "おすすめと同じ", even: "どちらも有力", close: "少し損", miss: "差が大きい" }[grade(an, chosen).level]})`);
  }
  return L.join("\n");
}
export function revealText(s, seat) {
  return "\n\n# 答え合わせ(対局後に公開した全員の手牌。当時の生徒には見えていない)\n" + [1, 2, 3].map((i) => (seat + i) % 4).map((x) => `${relName(x, seat)}: ${T(s.players[x].hand)}`).join("\n");
}

let SDK;
export function errorText(e, Anthropic) {
  const st = e?.status;
  if (Anthropic && e instanceof Anthropic.APIUserAbortError) return "質問を中止しました。";
  if (st === 401) return "APIキーが正しくないようです。設定で入れ直してください。";
  if (st === 402) return "APIの残高が足りないようです。Console(キーの管理画面)で確認してください。";
  if (st === 403) return "このAPIキーでは使えません。Consoleで権限を確認してください。";
  if (st === 404) return "選んだAIモデルが使えません。設定で別のモデルを選んでください。";
  if (st === 429) return "利用の上限に達しています。少し待ってからもう一度試してください。";
  if (st >= 500) return "AI側が混み合っています。少し待ってからもう一度試してください。";
  if (st === 400) return "AIが質問を受け付けませんでした：" + (e.message || "").slice(0, 160);
  return "AIにつながりませんでした。通信を確認してください。対局はこのまま続けられます。";
}
// アーティファクト版：見ている人自身の Claude に聞く(APIキーは使わない)
const SAMPLE_ERR = {
  cancelled: "質問を中止しました。",
  not_granted: "Claudeの利用が許可されていません。ページを開き直すと、もう一度許可を選べます。",
  sampling_disabled: "このアカウントでは、ここからClaudeに質問できません。「盤面をコピー」してチャットで聞けます。",
  rate_limited: "Claudeの利用の上限に達しています。少し待ってからもう一度試してください。",
  session_expired: "Claudeにもう一度ログインしてください。",
  refused: "この質問には答えられませんでした。聞き方を変えて試してください。",
  prompt_too_large: "会話が長くなりすぎました。別の盤面で質問し直してください。",
};
export async function askClaude(sample, { messages, onText, signal }) {
  try {
    const r = await sample([{ role: "user", content: SYSTEM }, ...messages], { modelTier: "complex", cache: false, signal, onText: ({ text }) => onText?.(text) });
    return { ok: true, text: r.text + (r.truncated ? "\n(長くなったため、途中で終わっています)" : "") };
  } catch (e) { return { ok: false, text: SAMPLE_ERR[e?.code] || "Claudeから答えが返りませんでした。もう一度試してください。" }; }
}
// messages: [{role, content}]。onText には、それまでの全文を渡す
export async function ask({ key, model, messages, onText, signal, load = () => import("../vendor/anthropic.js") }) {
  let A;
  try {
    A = SDK || (SDK = (await load()).default);
    const client = new A({ apiKey: key, dangerouslyAllowBrowser: true });
    let text = "";
    const stream = client.beta.messages.stream({
      model, max_tokens: 16000, system: SYSTEM, messages, cache_control: { type: "ephemeral" },
      output_config: { effort: "medium" }, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
    }, { signal });
    stream.on("text", (t) => { text += t; onText?.(text); });
    const m = await stream.finalMessage();
    if (m.stop_reason === "refusal") return { ok: false, text: "AIがこの質問には答えられませんでした。聞き方を変えて試してください。" };
    text = m.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    if (!text) return { ok: false, text: "AIから答えが返りませんでした。もう一度試してください。" };
    return { ok: true, text: text + (m.stop_reason === "max_tokens" ? "\n(長くなったため、途中で終わっています)" : "") };
  } catch (e) { return { ok: false, text: errorText(e, A) }; }
}
