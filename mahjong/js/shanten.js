// シャンテン数と受け入れ。色ごとの結果を覚えておき、組み合わせて求める
const memo = [new Map(), new Map()];
const NG = -9;
// f[p*5+m] = 面子m個・雀頭p個を取った時の搭子の最大数
function suit(c, off, len, honor) {
  let key = 0;
  for (let i = 0; i < len; i++) key = key * 5 + c[off + i];
  const M = memo[honor ? 1 : 0];
  const hit = M.get(key);
  if (hit) return hit;
  const f = new Int8Array(10).fill(NG), a = [];
  for (let i = 0; i < len; i++) a.push(c[off + i]);
  const rec = (i, m, t, p) => {
    while (i < len && a[i] === 0) i++;
    if (i >= len) { if (m < 5 && f[p * 5 + m] < t) f[p * 5 + m] = t; return; }
    if (a[i] >= 3) { a[i] -= 3; rec(i, m + 1, t, p); a[i] += 3; }
    if (!honor && i + 2 < len && a[i + 1] && a[i + 2]) {
      a[i]--; a[i + 1]--; a[i + 2]--; rec(i, m + 1, t, p); a[i]++; a[i + 1]++; a[i + 2]++;
    }
    if (a[i] >= 2) {
      a[i] -= 2;
      if (!p) rec(i, m, t, 1);
      rec(i, m, t + 1, p);
      a[i] += 2;
    }
    if (!honor) {
      if (i + 1 < len && a[i + 1]) { a[i]--; a[i + 1]--; rec(i, m, t + 1, p); a[i]++; a[i + 1]++; }
      if (i + 2 < len && a[i + 2]) { a[i]--; a[i + 2]--; rec(i, m, t + 1, p); a[i]++; a[i + 2]++; }
    }
    a[i]--; rec(i, m, t, p); a[i]++;
  };
  rec(0, 0, 0, 0);
  M.set(key, f);
  return f;
}
function merge(x, y) {
  const r = new Int8Array(10).fill(NG);
  for (let i = 0; i < 10; i++) if (x[i] >= 0) for (let j = 0; j < 10; j++) if (y[j] >= 0) {
    const p = (i >= 5) + (j >= 5), m = (i % 5) + (j % 5);
    if (p > 1 || m > 4) continue;
    const t = x[i] + y[j];
    if (r[p * 5 + m] < t) r[p * 5 + m] = t;
  }
  return r;
}
export function shantenStd(c, melds = 0) {
  const f = merge(merge(suit(c, 0, 9), suit(c, 9, 9)), merge(suit(c, 18, 9), suit(c, 27, 7, true)));
  let best = 8;
  for (let i = 0; i < 10; i++) if (f[i] >= 0) {
    const p = i >= 5 ? 1 : 0, m = Math.min(4, (i % 5) + melds);
    best = Math.min(best, 8 - 2 * m - Math.min(f[i], 4 - m) - p);
  }
  return best;
}
export function shantenChiitoi(c) {
  let pairs = 0, kinds = 0;
  for (const n of c) { if (n) kinds++; if (n >= 2) pairs++; }
  return 6 - pairs + Math.max(0, 7 - kinds);
}
const YAO = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
export function shantenKokushi(c) {
  let kinds = 0, pair = 0;
  for (const k of YAO) { if (c[k]) kinds++; if (c[k] >= 2) pair = 1; }
  return 13 - kinds - pair;
}
export function shanten(c, melds = 0) {
  const s = shantenStd(c, melds);
  return melds ? s : Math.min(s, shantenChiitoi(c), shantenKokushi(c));
}
// 13枚(副露を除く)の手で、来るとシャンテン数が下がる牌。left[k] = 見えていない枚数
export function ukeire(c, melds, left, base = shanten(c, melds)) {
  const out = [];
  let total = 0;
  for (let k = 0; k < 34; k++) {
    if (c[k] >= 4) continue;
    // 手牌と無関係な牌は進まない(国士・七対子を除く)
    if (left && left[k] <= 0) continue;
    c[k]++;
    const s = shanten(c, melds);
    c[k]--;
    if (s < base) { const n = left ? left[k] : 4 - c[k]; out.push({ kind: k, n }); total += n; }
  }
  return { list: out, total };
}
// 聴牌の待ち(自分で4枚使っている牌は待ちにならない)
export function waits(c, melds = 0) {
  if (shanten(c, melds) !== 0) return [];
  const w = [];
  for (let k = 0; k < 34; k++) {
    if (c[k] >= 4) continue;
    c[k]++;
    if (shanten(c, melds) === -1) w.push(k);
    c[k]--;
  }
  return w;
}
