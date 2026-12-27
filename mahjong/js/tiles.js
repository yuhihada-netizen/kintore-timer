// 牌の番号: id 0-135。kind = id>>2 (萬 0-8 / 筒 9-17 / 索 18-26 / 東南西北白發中 27-33)
export const RED = new Set([16, 52, 88]);
export const kindOf = (id) => id >> 2;
export const isRed = (id) => RED.has(id);
export const HONORS = ["東", "南", "西", "北", "白", "發", "中"];
export const SUITS = ["萬", "筒", "索"];
export const suitOf = (k) => (k < 27 ? Math.floor(k / 9) : 3);
export const numOf = (k) => (k < 27 ? (k % 9) + 1 : 0);
export const isHonor = (k) => k >= 27;
export const isTerminal = (k) => k < 27 && (k % 9 === 0 || k % 9 === 8);
export const isYaochu = (k) => isHonor(k) || isTerminal(k);
export const kindName = (k) => (k < 27 ? numOf(k) + SUITS[suitOf(k)] : HONORS[k - 27]);
export const tileName = (id) => (isRed(id) ? "赤" : "") + kindName(kindOf(id));
// AI とのやり取り用の書き方: [5m] [0m](赤) [東]
export const kindCode = (k) => (k < 27 ? "[" + numOf(k) + "mps"[suitOf(k)] + "]" : "[" + HONORS[k - 27] + "]");
export const tileCode = (id) => (isRed(id) ? "[0" + "mps"[suitOf(kindOf(id))] + "]" : kindCode(kindOf(id)));
export function parseCode(s) {
  let m = /^\[?([0-9])([mps])\]?$/.exec(s);
  if (m) {
    const su = "mps".indexOf(m[2]) * 9, n = +m[1];
    return n === 0 ? { kind: su + 4, red: true } : { kind: su + n - 1, red: false };
  }
  m = /^\[?([東南西北白發発中])\]?$/.exec(s);
  return m ? { kind: 27 + HONORS.indexOf(m[1] === "発" ? "發" : m[1]), red: false } : null;
}
export function doraOf(ind) {
  if (ind < 27) return ind % 9 === 8 ? ind - 8 : ind + 1;
  if (ind < 31) return ind === 30 ? 27 : ind + 1;
  return ind === 33 ? 31 : ind + 1;
}
export function countsOf(ids) {
  const c = new Array(34).fill(0);
  for (const i of ids) c[i >> 2]++;
  return c;
}
export const sortTiles = (ids) => [...ids].sort((a, b) => (a >> 2) - (b >> 2) || a - b);
// 試験用: "123m45p東東" → kind の配列
export function parseKinds(str) {
  const out = []; let nums = [];
  for (const ch of str) {
    if (/[0-9]/.test(ch)) nums.push(ch === "0" ? 5 : +ch);
    else if ("mps".includes(ch)) { for (const n of nums) out.push("mps".indexOf(ch) * 9 + n - 1); nums = []; }
    else if (HONORS.includes(ch)) out.push(27 + HONORS.indexOf(ch));
  }
  return out;
}
export function kindsToIds(kinds) {
  const used = new Array(34).fill(0);
  return kinds.map((k) => k * 4 + 3 - used[k]++); // 赤(0番)は最後に使う
}
