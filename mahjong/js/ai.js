import { tileCode, kindCode, sortTiles, kindOf, doraOf } from "./tiles.js";
import { actionName, MODE, grade, findOption, waitScores } from "./advisor.js";
import { rivals } from "./rivals.js";
import { TOOL, whatIf } from "./whatif.js";
import { roundName, windName, relName, rankOf } from "./view.js";

export const MODELS = [["claude-opus-5-6", "Claude Opus 5.6(おすすめ)"], ["claude-sonnet-5-6", "Claude Sonnet 5.6(軽め)"]];
export const SYSTEM = `あなたは日本のリーチ麻雀の先生です。生徒は上達を目指しています。渡された盤面について、日本語でやさしく教えてください。

守ること:
- 牌の枚数、シャンテン数、点数、危険度は、渡された「プログラムの計算結果」の数字を使う。自分で数え直した数字を出さない。
- 渡されていない情報(相手の手牌、次に来る牌など)を知っているように書かない。相手の手は「読み」であり、断定しない。
- 「もし○○なら」「○○を引いたら」「○○を切っていたら」など仮定の質問には、道具 calculate_what_if で条件を変えた盤面を計算し、その数字で答える。「計算していないので答えられない」とは言わない。渡された計算結果にもう数字がある時は、それを使えばよい。道具で表せない仮定(相手の手の中身など)は、できない部分を短く断ったうえで、考え方と自分の見立てを答える。
- 「正解とみなせる選択肢」が2つ以上ある時は、1つに決めつけず、完全に同じなのか、何を大事にするかで分かれるのかを伝える。
- 計算結果のおすすめに賛成できない時は、理由を示してそう言ってよい。確かでないことは、確かでないと言う。
- まず結論、次に理由、最後に「ほかの場面でも使える大きな考え方」を伝える。
- 牌は必ず [5m] のような記号で書く。m=萬子、p=筒子、s=索子、赤5は [0m]、字牌は [東][南][西][北][白][發][中]。画面で絵に変わる。
- 「この局のここまでの流れ」がある時は、捨てた順番、鳴き、リーチの時期も読みの根拠に使う。生徒の前の質問と答えがある時は、つながりのある所だけ触れ、同じ説明をくり返さない。
- 専門用語は、初めて出る時に短い説明を添える。見出しや表は使わず、短い段落で書く。長くても400字ほど。詳しく聞かれた時は長くしてよい。`;

const T = (ids) => sortTiles(ids).map(tileCode).join("");
const toCode = (a, v) => actionName(a, v).replace(/(赤?)([1-9])(萬|筒|索)/g, (_, r, n, s) => `[${r ? 0 : n}${{ 萬: "m", 筒: "p", 索: "s" }[s]}]`);
export function positionText(v, an, chosen, who = "生徒が選んだ行動") {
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
    an.options.forEach((o, i) => {
      let s = `${i + 1}. ${toCode(o.action, v)}`;
      if (o.e) s += `: ${o.e.shanten === 0 ? "テンパイ" : o.e.shanten + "シャンテン"}、手が進む牌 ${o.e.ukeire.map((x) => kindCode(x.kind) + "×" + x.n).join(" ") || "なし"}(計${o.e.ukeN}枚)、上がりの見込み約${Math.round(o.e.win * 100)}%、見込み点数約${Math.round(o.e.value / 100) * 100}点`;
      if (o.danger?.worst) s += `、${relName(o.danger.worst.seat, v.seat)}への危険度「${o.danger.label}」(${o.danger.worst.tag})`;
      if (o.e?.shanten === 0 && o.action.t === "discard") {
        const ws = waitScores(v, v.hand.filter((t) => t !== o.action.tile), me.melds, !!(me.riichi || o.action.riichi));
        s += `。待ち ${ws.map((w) => `${kindCode(w.kind)}残り${w.left}枚(ロン${w.ron ? w.ron.pay.total + "点" : "は役なし"}・ツモ${w.tsumo ? w.tsumo.pay.total + "点" : "は役なし"})`).join(" ")}${o.e.info?.furiten ? "、フリテン" : ""}`;
      }
      L.push(s);
    });
    const rv = rivals(v, an);
    if (rv) L.push(`正解とみなせる選択肢: ${rv.list.map((r) => toCode(r.o.action, v) + (r.label ? `(${r.label}を重く見るなら)` : "")).join(" / ")}。${rv.text}`);
    L.push("(上がりの見込みと見込み点数は、簡単なモデルによるめやす)");
    const right = chosen && rv?.list.some((r) => r.o === findOption(an, chosen));
    if (chosen) L.push(`${who}: ${toCode(chosen, v)}(${right ? "正解の1つ" : { best: "おすすめと同じ", even: "どちらも有力", close: "少し損", miss: "差が大きい" }[grade(an, chosen).level]})`);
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
// calc: (条件) => {ok, text}。仮定の質問の時に AI が呼ぶ。回数に上限を付ける
const MAX_CALC = 8;
function counted(calc) {
  let n = 0;
  return (input) => (++n > MAX_CALC ? { ok: false, text: "計算の回数の上限です。ここまでの結果で答えてください。" } : calc(input));
}
export const makeCalc = (state, game, onCalc) => (input) => {
  const r = whatIf(state, game, input, positionText);
  if (r.ok) onCalc?.(String(input.label || "条件を変えた盤面").slice(0, 60));
  return r;
};
const why = (e) => [e?.code || "不明", String(e?.message || "").slice(0, 200)].filter(Boolean).join(": "); // 写真1枚で原因が分かるように、失敗の中身も見せる
const refusedTools = new WeakSet(); // 道具付きの質問が受け付けられなかった相手。次からは道具なしで聞く
const NO_TOOL = "(今は道具を使えない。仮定の質問には、計算ではなく自分の見立てだと断ったうえで答える)";
export async function askClaude(sample, { messages, onText, signal, calc }) {
  const lim = calc && sample.limits ? await sample.limits().catch(() => null) : null;
  const run = calc && !refusedTools.has(sample) && !(lim && !lim.tools) ? counted(calc) : null;
  try {
    const r = await sample([{ role: "user", content: SYSTEM + (calc && !run ? "\n" + NO_TOOL : "") }, ...messages], { modelTier: "complex", cache: false, signal, ...(run ? { tools: [{ ...TOOL, execute: async (input) => run(input).text }] } : {}), onText: ({ text }) => onText?.(text) });
    return { ok: true, text: r.text + (r.truncated ? "\n(長くなったため、途中で終わっています)" : "") };
  } catch (e) {
    if (run && ["invalid_request", "tools_unavailable"].includes(e?.code)) { refusedTools.add(sample); return { ok: false, text: `「もしも」の計算を付けた質問が受け付けられませんでした。もう一度送ると、計算なしで質問します。(${why(e)})` }; }
    return { ok: false, text: SAMPLE_ERR[e?.code] || `Claudeから答えが返りませんでした。もう一度試してください。(${why(e)})` };
  }
}
// messages: [{role, content}]。onText には、それまでの全文を渡す
export async function ask({ key, model, messages, onText, signal, calc, load = () => import("../vendor/anthropic.js") }) {
  let A;
  try {
    A = SDK || (SDK = (await load()).default);
    const client = new A({ apiKey: key, dangerouslyAllowBrowser: true });
    const run = calc && counted(calc), hist = [...messages], tools = run ? [{ name: TOOL.name, description: TOOL.description, input_schema: TOOL.inputSchema }] : undefined;
    let text = "", m;
    for (let i = 0; ; i++) {
      text = "";
      const stream = client.beta.messages.stream({
        model, max_tokens: 16000, system: SYSTEM, messages: hist, cache_control: { type: "ephemeral" }, ...(tools ? { tools, tool_choice: { type: i > MAX_CALC ? "none" : "auto" } } : {}),
        output_config: { effort: "medium" }, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
      }, { signal });
      stream.on("text", (t) => { text += t; onText?.(text); });
      m = await stream.finalMessage();
      const uses = m.content.filter((b) => b.type === "tool_use");
      if (m.stop_reason !== "tool_use" || !uses.length || !run) break;
      hist.push({ role: "assistant", content: m.content }, { role: "user", content: uses.map((b) => { const r = run(b.input); return { type: "tool_result", tool_use_id: b.id, content: r.text, is_error: !r.ok }; }) });
      onText?.("");
    }
    if (m.stop_reason === "refusal") return { ok: false, text: "AIがこの質問には答えられませんでした。聞き方を変えて試してください。" };
    text = m.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    if (!text) return { ok: false, text: "AIから答えが返りませんでした。もう一度試してください。" };
    return { ok: true, text: text + (m.stop_reason === "max_tokens" ? "\n(長くなったため、途中で終わっています)" : "") };
  } catch (e) { return { ok: false, text: errorText(e, A) }; }
}
