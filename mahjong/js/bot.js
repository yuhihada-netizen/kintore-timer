import { analyze, evalHand, context } from "./advisor.js";
import { kindOf, isYaochu } from "./tiles.js";
// bot も見える情報(view)だけで打つ
export function decide(v, level = "normal", rnd = Math.random) {
  const o = v.options;
  if (o.length === 1) return o[0];
  const win = o.find((a) => a.t === "tsumo" || a.a === "ron");
  if (win) return win;
  if (level === "weak") {
    if (v.phase === "react") {
      const call = o.find((a) => a.a === "pon" && kindOf(a.use[0]) >= 31);
      return call && rnd() < 0.7 ? call : o.find((a) => a.a === "pass");
    }
    const me = v.players[v.seat], ctx = context(v);
    let best = null;
    for (const a of o) if (a.t === "discard") {
      const e = evalHand(v, v.hand.filter((x) => x !== a.tile), me.melds, ctx, { riichi: !!a.riichi });
      const x = -e.shanten * 100 + e.ukeN + (isYaochu(kindOf(a.tile)) ? 4 : 0) + (a.riichi ? 5 : 0) + rnd() * 22;
      if (!best || x > best.x) best = { x, a };
    }
    return best.a;
  }
  const an = analyze(v, { deep: false });
  const top = an.options.filter((x) => x.ev > an.best.ev - 60);
  return top[Math.floor(rnd() * top.length)].action;
}
