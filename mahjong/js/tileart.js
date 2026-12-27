// 牌の絵。すべてこのアプリのために描いたもの
import { kindName, HONORS } from "./tiles.js";
const R = "#c8321f", G = "#1f7a4d", B = "#1d4f91", K = "#1b2530";
const kan = "一二三四五六七八九";
const dot = (x, y, r, c) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/><circle cx="${x}" cy="${y}" r="${r * 0.62}" fill="none" stroke="#fff" stroke-width="${r * 0.2}"/><circle cx="${x}" cy="${y}" r="${r * 0.2}" fill="#fff"/>`;
const PIN = {
  2: [[30, 22, B], [30, 58, G]], 3: [[16, 18, B], [30, 40, R], [44, 62, G]], 4: [[18, 22, B], [42, 22, G], [18, 58, G], [42, 58, B]],
  5: [[17, 19, B], [43, 19, G], [30, 40, R], [17, 61, G], [43, 61, B]], 6: [[19, 18, G], [41, 18, G], [19, 42, R], [41, 42, R], [19, 62, R], [41, 62, R]],
  7: [[14, 14, G], [30, 21, G], [46, 28, G], [19, 47, R], [41, 47, R], [19, 65, R], [41, 65, R]],
  8: [[19, 13, B], [41, 13, B], [19, 31, B], [41, 31, B], [19, 49, B], [41, 49, B], [19, 67, B], [41, 67, B]],
  9: [[13, 17, G], [30, 17, G], [47, 17, G], [13, 40, R], [30, 40, R], [47, 40, R], [13, 63, B], [30, 63, B], [47, 63, B]],
};
const PR = { 2: 13, 3: 10.5, 4: 11, 5: 10, 6: 9, 7: 7.6, 8: 7.8, 9: 7.6 };
const bam = (x, y, h, c, rot = 0) => `<g transform="translate(${x} ${y}) rotate(${rot})"><rect x="-3.4" y="${-h / 2}" width="6.8" height="${h}" rx="3" fill="${c}"/><rect x="-4.4" y="-1.4" width="8.8" height="2.8" rx="1.4" fill="${c}"/><path d="M-0.9 ${-h / 2 + 3}V-3M-0.9 3V${h / 2 - 3}" stroke="#fff" stroke-width="1.3" stroke-linecap="round" opacity=".75"/></g>`;
const SOU = {
  2: [[30, 22, G], [30, 58, G]], 3: [[30, 22, G], [17, 58, G], [43, 58, G]], 4: [[17, 22, G], [43, 22, B], [17, 58, B], [43, 58, G]],
  5: [[15, 22, G], [45, 22, B], [30, 40, R], [15, 58, B], [45, 58, G]], 6: [[14, 22, G], [30, 22, G], [46, 22, G], [14, 58, B], [30, 58, B], [46, 58, B]],
  7: [[30, 14, R], [14, 39, G], [30, 39, B], [46, 39, G], [14, 65, G], [30, 65, B], [46, 65, G]],
  9: [[14, 15, R], [30, 15, B], [46, 15, G], [14, 40, R], [30, 40, B], [46, 40, G], [14, 65, R], [30, 65, B], [46, 65, G]],
};
function face(k, red) {
  const c = (x) => (red ? R : x);
  if (k < 9) return `<text x="30" y="34" class="mj" font-size="31" fill="${c(K)}">${kan[k]}</text><text x="30" y="69" class="mj" font-size="31" fill="${R}">萬</text>`;
  if (k < 18) {
    const n = k - 8;
    if (n === 1) return `<circle cx="30" cy="40" r="22" fill="${G}"/><circle cx="30" cy="40" r="17.5" fill="#fff"/><g fill="${R}">${Array.from({ length: 8 }, (_, i) => `<ellipse cx="30" cy="29" rx="3.6" ry="6.4" transform="rotate(${i * 45} 30 40)"/>`).join("")}</g><circle cx="30" cy="40" r="5" fill="${B}"/>`;
    return PIN[n].map(([x, y, col]) => dot(x, y, PR[n], c(col))).join("");
  }
  if (k < 27) {
    const n = k - 17;
    // 1索: 竹にとまる小鳥
    if (n === 1) return `<path d="M44 72C40 56 40 44 45 30" stroke="${G}" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M38 61h11M37 46h10" stroke="${G}" stroke-width="2.4"/><path d="M12 62C16 50 20 46 24 42C18 34 22 20 34 20C42 20 44 28 40 34C38 46 28 52 20 54Z" fill="${B}"/><path d="M25 42C30 40 35 36 36 31C38 42 30 49 21 52Z" fill="${G}"/><path d="M12 62L20 54L24 57L17 66Z" fill="${R}"/><circle cx="34" cy="26" r="4" fill="#fff"/><circle cx="35" cy="26" r="1.9" fill="${K}"/><path d="M41 26L49 28L41 31Z" fill="${R}"/><path d="M28 20C26 14 30 11 33 10C32 14 33 17 35 20Z" fill="${R}"/>`;
    if (n === 8) return [[12, 22, 0], [24, 22, 32], [36, 22, -32], [48, 22, 0], [12, 58, 0], [24, 58, -32], [36, 58, 32], [48, 58, 0]].map(([x, y, r]) => bam(x, y, 27, c(y < 40 ? G : B), r)).join("");
    return SOU[n].map(([x, y, col]) => bam(x, y, n > 6 ? 21 : 28, c(col))).join("");
  }
  if (k === 31) return `<rect x="10" y="13" width="40" height="54" rx="4" fill="none" stroke="${B}" stroke-width="3"/><rect x="15" y="18" width="30" height="44" rx="2" fill="none" stroke="${B}" stroke-width="1.2"/>`;
  return `<text x="30" y="56" class="mj" font-size="46" fill="${k === 32 ? G : k === 33 ? R : K}">${HONORS[k - 27]}</text>`;
}
const id = (k, red) => "tl" + k + (red ? "r" : "");
export function sprite() {
  let s = "";
  for (let k = 0; k < 34; k++) { s += `<symbol id="${id(k)}" viewBox="0 0 60 80">${face(k)}</symbol>`; if ([4, 13, 22].includes(k)) s += `<symbol id="${id(k, 1)}" viewBox="0 0 60 80">${face(k, true)}<circle cx="52" cy="8" r="4" fill="${R}"/></symbol>`; }
  return `<svg width="0" height="0" style="position:absolute" aria-hidden="true">${s}</svg>`;
}
export const art = (k, red) => `<svg class="face" viewBox="0 0 60 80" role="img" aria-label="${(red ? "赤" : "") + kindName(k)}"><use href="#${id(k, red)}"/></svg>`;
