// アーティファクト版の保存。1件ずつ {json, at} で本人専用の場所に置き、新しいほうを採用する
// store: db.collection(...) と同じ形の置き場所
export function makeCloud(db, store = null) {
  const known = {}, dirty = new Set();
  let ready = false, running = null;
  db.at ||= {};
  const items = () => {
    const { key, ...settings } = db.settings; // APIキーは送らない
    const o = { settings: JSON.stringify(settings), current: JSON.stringify(db.current) };
    for (const g of db.games) o["g-" + g.id] = JSON.stringify(g);
    return o;
  };
  Object.assign(known, items());
  const c = {
    status: "wait", // wait | on | off
    connect(s) { store = s; },
    // 変わったものに時刻を付ける(保存の直前に呼ぶ)
    touch() {
      for (const [id, j] of Object.entries(items())) if (known[id] !== j) { known[id] = j; db.at[id] = Math.max(Date.now(), (db.at[id] || 0) + 1); dirty.add(id); }
    },
    // playing の間は、打っている対局を入れ替えない。戻り値: 何か取り込んだか
    async pull(playing = () => false) {
      const [set, cur, list] = await Promise.all([store.doc("settings").get(), store.doc("current").get(), store.where("kind", "==", "game").orderBy("at", "desc").limit(30).get()]);
      if ([set, cur, list].some((x) => x.metadata?.fromCache)) throw { code: "unavailable" };
      c.touch();
      let got = false; const have = items(), seen = {};
      for (const s of [set, cur, ...list.docs]) {
        if (!s.exists) continue;
        const { json, at } = s.data(), id = s.id; seen[id] = at;
        const missing = id.startsWith("g-") && !(id in have);
        if (!missing && !(at > (db.at[id] || 0))) continue;
        if (id === "current" && playing()) continue;
        let v; try { v = JSON.parse(json); } catch { continue; }
        if (id === "settings") Object.assign(db.settings, v);
        else if (id === "current") db.current = v;
        else db.games = [...db.games.filter((g) => "g-" + g.id !== id), v];
        known[id] = json; db.at[id] = at; dirty.delete(id); got = true;
      }
      db.games.sort((a, b) => b.date - a.date);
      for (const id of Object.keys(items())) if ((db.at[id] || 0) > (seen[id] || 0)) dirty.add(id);
      ready = true; c.status = "on"; c.flush();
      return got;
    },
    flush() { return (running ||= send().finally(() => { running = null; })); },
  };
  async function send() {
    if (!ready) return;
    for (let id; (id = dirty.values().next().value); ) {
      dirty.delete(id);
      const body = { kind: id.startsWith("g-") ? "game" : id, json: known[id], at: db.at[id] };
      try { await store.doc(id).set(body); c.status = "on"; }
      catch { dirty.add(id); c.status = "off"; return; } // 次の保存の時にもう一度送る
    }
  }
  return c;
}
