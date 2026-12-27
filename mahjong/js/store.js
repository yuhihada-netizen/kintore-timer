import { makeCloud } from "./cloud.js";
const KEY = "mahjong-coach-v1";
const DEF = { settings: { key: "", model: "claude-opus-5-6", length: "east", level: "normal", stop: "always", autoAI: false, land: false, names: true }, current: null, games: [], saved: [] };
export const db = load();
export const cloud = makeCloud(db); // アーティファクト版だけがつなぐ
function load() {
  try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && d.settings) return { ...DEF, ...d, settings: { ...DEF.settings, ...d.settings } }; } catch { /* 壊れた保存は使わない */ }
  return structuredClone(DEF);
}
// 保存できない時は古い対局から減らす。戻り値: 保存できたか
export function save() {
  cloud.touch(); cloud.flush();
  while (db.games.length > 30) db.games.pop();
  for (let i = 0; i < 31; i++) {
    try { localStorage.setItem(KEY, JSON.stringify(db)); return true; }
    catch { if (db.games.length > 1) db.games.pop(); else return false; }
  }
  return false;
}
