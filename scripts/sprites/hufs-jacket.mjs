// 주인공 상의를 한국외대 학잠 색으로 바꿉니다 (12/2, docs/GRAPHICS.md 11장).
// - 입력: scripts/sprites/player-base.png (PixelLab 원본 시트 — 11/30에 Aseprite로 묶고 west 얼굴색만 고친 그대로)
// - 출력: public/sprites/player/player.png (게임이 쓰는 시트. 프레임 자리 · 크기는 그대로라 player.json은 바꾸지 않습니다)
// - 규칙: 프레임마다 "상의 픽셀"(몸통의 파란색 · 소매의 크림색)만 찾아 색을 바꾸고 작은 무늬를 얹습니다.
//   얼굴 · 머리 · 바지 · 신발 · 가방 · 외곽선 · 투명 영역은 한 픽셀도 바꾸지 않습니다(tests/playerJacket.test.js가 확인).
//   가방(옆모습에서 등에 멘 파란 가방)은 원본 색 그대로 둡니다 — 보이는 소매보다 등 쪽에 있는 파란 픽셀을 가방으로 봅니다.
// - 학잠 사진(웹)은 보기만 했고, 글자 · 문양은 베끼지 않고 색 덩어리로만 넣었습니다. 새 패키지 없이 Node 기본 모듈만 씁니다.
// 실행: node scripts/sprites/hufs-jacket.mjs            → 시트를 다시 만듭니다
//       node scripts/sprites/hufs-jacket.mjs --compare <out.png>  → 전후 비교 그림(×8, 위 = 원본 · 아래 = 바꾼 뒤)
import { readFileSync, writeFileSync } from "node:fs";
import { deflateSync, inflateSync } from "node:zlib";
import { fileURLToPath } from "node:url";

export const BASE_PATH = fileURLToPath(new URL("./player-base.png", import.meta.url));
export const SHEET_PATH = fileURLToPath(new URL("../../public/sprites/player/player.png", import.meta.url));
export const FRAME = 32;
export const ROWS = ["down", "up", "left", "right"]; // 시트의 줄(위에서부터). 칸은 idle + walk-0~5

// ── 색 ─────────────────────────────────────────────
const hex = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
export const JACKET = {
  navy: ["#0c1126", "#131b3b", "#1a264d", "#25386b", "#394f87"].map(hex), // 몸통: 어두움 → 밝음(원본 명암 단계를 따라감)
  ivory: ["#d6d0c2", "#e9e5da", "#fbf9f3", "#ffffff"].map(hex), // 소매: 그늘 → 가장 밝음(원본 크림 f5ece0보다 밝게)
  trim: hex("#131b3b"), // 목깃 · 소매 끝 · 밑단의 남색
  line: hex("#fbf9f3"), // 그 위 흰 줄
  gold: hex("#e2b13c"),
  goldDark: hex("#a9792a"),
  cream: hex("#f7edcf"),
  patch: hex("#1a264d"),
  patchLight: hex("#394f87"),
};

// ── PNG 읽기 · 쓰기(8비트 RGBA만) ───────────────────────
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function decodePng(buf) {
  let p = 8, w = 0, h = 0, type = 0, depth = 0, palette = null, trns = null;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), name = buf.toString("latin1", p + 4, p + 8), data = buf.subarray(p + 8, p + 8 + len);
    if (name === "IHDR") { w = data.readUInt32BE(0); h = data.readUInt32BE(4); depth = data[8]; type = data[9]; }
    else if (name === "PLTE") palette = data;
    else if (name === "tRNS") trns = data;
    else if (name === "IDAT") idat.push(data);
    p += 12 + len;
  }
  if (depth !== 8 || ![2, 3, 6].includes(type)) throw new Error(`지원하지 않는 PNG 형식(depth ${depth}, type ${type})`);
  const bpp = type === 6 ? 4 : type === 2 ? 3 : 1, stride = w * bpp, raw = inflateSync(Buffer.concat(idat)), out = new Uint8Array(w * h * bpp);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[y * stride + x - bpp] : 0, b = y ? out[(y - 1) * stride + x] : 0, c = x >= bpp && y ? out[(y - 1) * stride + x - bpp] : 0;
      const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
      out[y * stride + x] = (row[x] + (f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : f === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? b : c) : 0)) & 255;
    }
  }
  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    if (type === 6) rgba.set(out.subarray(i * 4, i * 4 + 4), i * 4);
    else if (type === 2) { rgba.set(out.subarray(i * 3, i * 3 + 3), i * 4); rgba[i * 4 + 3] = 255; }
    else { const k = out[i]; rgba.set(palette.subarray(k * 3, k * 3 + 3), i * 4); rgba[i * 4 + 3] = trns && k < trns.length ? trns[k] : 255; }
  }
  return { w, h, rgba };
}
export function encodePng(rgba, w, h) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  const chunk = (name, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(name, 4, "latin1"); data.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

// ── 한 프레임(32×32)에서 상의 찾기 ─────────────────────
const hsl = (r, g, b) => {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l * 100];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s * 100, l * 100];
};
const TORSO_TOP = 11; // 이 줄 위는 머리 · 얼굴(눈의 파란색 · 흰색을 건드리지 않게)
export const BODY_BOTTOM = 22; // 이 줄 아래는 바지 · 신발(신발의 파란색을 건드리지 않게). 걷기 프레임의 상의 밑단은 20~22줄
export const BODY_BOTTOM_IDLE = 24; // 서 있는 원본(시트 첫 칸)은 걷기 프레임보다 2px 큼
// 몸통의 파란색: 색상 200~245°, 채도 25% 이상, 너무 어둡지 않은(외곽선이 아닌) 픽셀
const isBlue = ([h, s, l]) => h >= 200 && h <= 245 && s >= 25 && l >= 12 && l <= 88;
// 소매의 크림 · 흰색: 밝기 84% 이상이고 분홍빛(피부 하이라이트)이 아닌 픽셀
const isCream = ([h, s, l]) => l >= 84 && (s < 25 || (h >= 20 && h <= 240));
// 소매 그늘의 옅은 갈색(원본이 크림 소매에 넣은 그늘): 소매에 붙어 있을 때만 소매로 봅니다
const isTan = ([h, s, l]) => h >= 20 && h <= 60 && s >= 15 && s <= 75 && l >= 40 && l < 84;

/**
 * 프레임의 상의 마스크: 0 = 그대로, 1 = 몸통(남색), 2 = 소매(아이보리), 3 = 소매 그늘. get(x, y) → [r, g, b, a]
 * dir이 "left" · "right"면 등에 멘 가방을 상의에서 빼고 bag(1 = 가방)에 따로 표시합니다.
 */
export function jacketMask(get, limit = BODY_BOTTOM, dir = null) {
  const N = FRAME, kind = new Uint8Array(N * N), col = new Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const [r, g, b, a] = get(x, y); col[y * N + x] = a < 128 ? null : hsl(r, g, b); }
  const comps = (ok, eight) => {
    const seen = new Uint8Array(N * N), out = [];
    for (let i = 0; i < N * N; i++) {
      if (seen[i] || !ok(i)) continue;
      const stack = [i], list = []; seen[i] = 1;
      while (stack.length) {
        const k = stack.pop(), x = k % N, y = (k / N) | 0; list.push(k);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if ((!dx && !dy) || (!eight && dx && dy)) continue;
          const xx = x + dx, yy = y + dy, j = yy * N + xx;
          if (xx < 0 || yy < 0 || xx >= N || yy >= N || seen[j] || !ok(j)) continue;
          seen[j] = 1; stack.push(j);
        }
      }
      out.push(list);
    }
    return out;
  };
  // 1) 몸통: 얼굴 아래의 파란 덩어리 가운데 윗몸에 걸친 것(신발의 파란색은 아래쪽에만 있어 빠짐)
  const blueOk = (i) => ((i / N) | 0) >= TORSO_TOP && ((i / N) | 0) <= limit && col[i] && isBlue(col[i]);
  const near = (i, want, r) => { const x = i % N, y = (i / N) | 0; for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < N && yy < N && kind[yy * N + xx] === want) return true; } return false; };
  const blueComps = comps(blueOk, true).map((list) => ({ list, top: Math.min(...list.map((k) => (k / N) | 0)) }));
  for (const c of blueComps) if (c.top <= 18 && c.list.length >= 3) for (const k of c.list) kind[k] = 1;
  //    외곽선에 끊겨 따로 떨어진 작은 파란 조각(밑단 · 앞섶의 1~2px)도 몸통에서 2px 안이면 몸통(limit 줄 아래는 처음부터 보지 않음)
  for (let pass = 0; pass < 3; pass++) for (const c of blueComps) if (c.list.some((k) => near(k, 1, 2))) for (const k of c.list) kind[k] = 1;
  let bottom = 0; for (let i = 0; i < N * N; i++) if (kind[i] === 1) bottom = Math.max(bottom, (i / N) | 0);
  if (!bottom) return { kind, bottom: 0, bag: new Uint8Array(N * N) };
  // 2) 소매: 몸통 높이 안의 크림 · 흰 덩어리 가운데 몸통에서 2px 안에 붙은 것(양말 · 신발의 흰색은 몸통 아래라 빠짐)
  const creamOk = (i) => { const y = (i / N) | 0; return y >= TORSO_TOP && y <= Math.min(bottom + 1, limit) && col[i] && isCream(col[i]); };
  for (const list of comps(creamOk, true)) if (list.some((k) => near(k, 1, 2))) for (const k of list) kind[k] = 2;
  // 3) 소매 그늘(옅은 갈색): 소매 픽셀에 바로 붙은 것만, 손 · 바지가 시작되기 전 줄까지
  const tan = [];
  for (let i = 0; i < N * N; i++) { const y = (i / N) | 0; if (!kind[i] && y >= TORSO_TOP + 1 && y <= bottom - 2 && col[i] && isTan(col[i]) && near(i, 2, 1) && near(i, 1, 2)) tan.push(i); }
  for (const i of tan) kind[i] = 3; // 3 = 소매 그늘
  // 4) 가방(옆모습): 보이는 소매보다 등 쪽(왼쪽을 볼 때는 오른쪽, 오른쪽을 볼 때는 왼쪽)에 있는 파란 픽셀은 상의가 아니라 가방
  //    — 원본에서 가방과 상의가 같은 파란색이라 색으로는 못 나누고 자리로 나눕니다. 앞 · 뒷모습에는 따로 보이는 가방이 없습니다.
  const bag = new Uint8Array(N * N);
  if (dir === "left" || dir === "right") {
    let lo = N, hi = -1;
    for (let i = 0; i < N * N; i++) if (kind[i] >= 2) { lo = Math.min(lo, i % N); hi = Math.max(hi, i % N); }
    if (hi >= 0) for (let i = 0; i < N * N; i++) if (kind[i] === 1 && (dir === "left" ? i % N > hi : i % N < lo)) { kind[i] = 0; bag[i] = 1; }
  }
  return { kind, bottom, col, bag };
}

/** 프레임 하나를 학잠으로. dir = "down" | "up" | "left" | "right". get/set은 프레임 안 좌표 */
export function paintJacket(dir, get, set, limit = BODY_BOTTOM) {
  const N = FRAME, J = JACKET, { kind, col } = jacketMask(get, limit, dir);
  const at = (x, y) => (x < 0 || y < 0 || x >= N || y >= N ? 0 : kind[y * N + x]);
  const body = (x, y) => at(x, y) === 1, sleeve = (x, y) => at(x, y) >= 2;
  // 1) 바탕 색: 원본 밝기 단계를 따라 남색 · 아이보리 단계로
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = at(x, y); if (!k) continue;
    const l = col[y * N + x][2];
    if (k === 1) set(x, y, J.navy[l < 22 ? 0 : l < 34 ? 1 : l < 60 ? 2 : l < 74 ? 3 : 4]);
    else if (k === 3) set(x, y, J.ivory[l < 55 ? 0 : 1]);
    else set(x, y, J.ivory[l < 88 ? 1 : l < 96 ? 2 : 3]);
  }
  let x0 = N, x1 = 0, y0 = N, y1 = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (body(x, y)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 < x0) return;
  const cx = Math.round((x0 + x1) / 2);
  // 2) 앞모습: 가운데 흰 줄(안에 입은 옷)을 여민 남색 앞섶으로 — 소매가 아닌, 몸통 사이에 낀 밝은 픽셀
  if (dir === "down") {
    for (let y = y0; y <= y1; y++) for (let x = cx - 2; x <= cx + 2; x++) if (sleeve(x, y) && (body(x - 1, y) || body(x - 2, y)) && (body(x + 1, y) || body(x + 2, y))) { kind[y * N + x] = 1; set(x, y, J.navy[1]); }
  }
  // 3) 밑단: 칸마다 몸통 맨 아래 픽셀은 남색 시보리, 그 바로 위는 흰 줄 1px
  //    흰 줄은 밑단이 3칸 이상 나란히 이어진 곳에만(옆모습의 들쭉날쭉한 가장자리에 흰 점이 흩어지지 않게)
  const hemY = [];
  for (let x = x0; x <= x1; x++) {
    let y = y1; while (y >= y0 && !body(x, y)) y--;
    hemY[x] = y < y0 || y < y1 - 3 ? -1 : y; // 팔에 가려 몸통이 중간에서 끊긴 칸은 밑단이 아님
    if (hemY[x] >= 0) set(x, y, J.trim);
  }
  //    뒷모습의 걷기 프레임은 원본에 밑단 크림 줄(몸통 바로 아래 1px)이 이미 있어 그 줄만 흰 줄로 남기고,
  //    몸통 안쪽에는 흰 줄 대신 조금 밝은 남색을 둡니다(등 가운데에 흰 가로줄이 여러 개 생기지 않게, 12/2 종헌 검토)
  const ownHem = dir === "up" && hemY.some((y, x) => y >= 0 && sleeve(x, y + 1));
  for (let x = x0; x <= x1; x++) {
    const y = hemY[x]; if (y < 0 || !body(x, y - 1) || !body(x, y - 2)) continue;
    if (ownHem) { set(x, y - 1, J.navy[3]); continue; }
    const flat = (xx) => hemY[xx] >= 0 && Math.abs(hemY[xx] - y) <= 1;
    if ((flat(x - 1) && flat(x + 1)) || (flat(x - 1) && flat(x - 2)) || (flat(x + 1) && flat(x + 2))) set(x, y - 1, J.line);
  }
  // 4) 소매 끝: 칸마다 소매 맨 아래 픽셀을 남색으로(위의 아이보리가 흰 줄 구실). 3px 이상 이어진 소매 칸만
  //    소매 덩어리마다 그 덩어리의 맨 아래 두 줄 안에서 끝나는 칸만(소매 옆 가장자리에 남색 점이 흩어지지 않게)
  let sleeveBottom = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (sleeve(x, y)) sleeveBottom = y;
  for (let x = 0; x < N; x++) {
    let y = N - 1; while (y >= 0 && !sleeve(x, y)) y--;
    if (y < 0) continue;
    let run = 0; while (sleeve(x, y - run)) run++;
    const side = x < cx ? -1 : 1; let end = y; for (let xx = x; sleeve(xx, y) || sleeve(xx, y - 1) || sleeve(xx, y + 1); xx += side) { let yy = N - 1; while (yy >= 0 && !sleeve(xx, yy)) yy--; end = Math.max(end, yy); if (Math.abs(xx - x) > 6) break; }
    if (run >= 3 && y >= Math.min(end, sleeveBottom) - 1) set(x, y, J.trim);
  }
  // 5) 목깃: 가운데 쪽(목 둘레) 칸의 몸통 맨 위 픽셀은 남색, 그 아래 흰 줄 1px
  //    흰 줄은 뒷모습에만(앞은 얼굴 · 단추줄 · 가슴 무늬와 겹쳐 지저분해지고, 옆은 목깃이 2~3px뿐이라 넣지 않음)
  if (dir === "down" || dir === "up") for (let x = cx - 3; x <= cx + 3; x++) {
    let y = y0; while (y <= y1 && !body(x, y)) y++;
    if (y > y0 + 2 || !body(x, y + 1) || !body(x, y + 2)) continue;
    set(x, y, J.trim);
    if (dir === "up") set(x, y + 1, J.line);
  }
  const put = (x, y, c) => { if (body(x, y) || sleeve(x, y)) set(x, y, c); };
  if (dir === "down") {
    // 가운데 단추줄: 한 줄 건너 1px 점
    for (let y = y0 + 3; y <= y1 - 2; y += 2) if (body(cx, y)) set(cx, y, J.line);
    // 왼쪽 가슴(보는 사람 기준 오른쪽)의 "H" 자리: 크림 3×3에 금색으로 위 · 아래 가운데를 비움
    //   자리는 앞섶 오른쪽 몸통에서 3줄이 모두 몸통인 가장 안쪽 칸부터. 폭이 3칸이 안 되면 2칸(크림 + 금)으로 줄임
    const hy = y0 + 2, cols = [];
    for (let x = cx + 1; x <= x1 && cols.length < 3; x++) { if (body(x, hy) && body(x, hy + 1) && body(x, hy + 2)) cols.push(x); else if (cols.length) break; }
    cols.forEach((x, dx) => { for (let dy = 0; dy < 3; dy++) set(x, hy + dy, cols.length === 3 ? (dx === 1 && dy !== 1 ? J.gold : J.cream) : dx === 0 ? J.cream : dy === 1 ? J.cream : J.gold); });
  } else if (dir === "up") {
    // 등 위쪽 금색 가로 띠(자수 자리) + 그 아래 흰 · 금 둥근 무늬(엠블럼 자리)
    const by = y0 + 3;
    for (let dx = -2; dx <= 2; dx++) put(cx + dx, by, Math.abs(dx) === 2 ? J.goldDark : J.gold);
    //   무늬는 십자 5칸(가운데 금, 둘레 흰색)이 모두 몸통에 들어가는 가장 위 줄에. 들어갈 줄이 없으면(걷는 중 팔에 가림) 들어가는 칸만
    const plus = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]];
    let ey = by + 3; for (let y = by + 2; y <= y1 - 3; y++) if (plus.every(([dx, dy]) => body(cx + dx, y + dy))) { ey = y; break; }
    for (const [dx, dy] of plus) put(cx + dx, ey + dy, dx || dy ? J.line : J.gold);
  } else {
    // 옆모습: 보이는 소매의 위쪽. 오른쪽을 볼 때(입은 사람의 오른팔) = 남색 둥근 패치, 왼쪽을 볼 때(왼팔) = 학번 자리 금색 점 2개
    let sy = N; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (at(x, y) === 2) sy = Math.min(sy, y);
    if (sy < N) {
      const rowXs = (y) => { const xs = []; for (let x = 0; x < N; x++) if (at(x, y) === 2) xs.push(x); return xs; };
      const mid = (y) => { const xs = rowXs(y); return xs.length ? Math.round((xs[0] + xs[xs.length - 1]) / 2) : -1; };
      if (dir === "right") {
        const py = sy + 2, px = mid(py);
        if (px >= 0) for (let dy = 0; dy <= 1; dy++) for (let dx = -1; dx <= 0; dx++) if (at(px + dx, py + dy) === 2) set(px + dx, py + dy, dx || dy ? J.patch : J.patchLight); // 2×2(3×3은 소매 폭을 다 덮어 소매가 끊겨 보임)
      } else {
        const py = sy + 2, xs = rowXs(py);
        if (xs.length >= 3) { const m = mid(py); set(m - 1, py, J.gold); set(m + 1, py, J.gold); }
        else if (xs.length) for (const x of xs.slice(0, 2)) set(x, py, J.gold);
      }
    }
  }
}

/** 시트 전체(가로 7칸 × 세로 4줄)를 바꾼 새 RGBA를 돌려줍니다 */
export function paintSheet(rgba, w, h) {
  const out = new Uint8Array(rgba);
  for (let fy = 0; fy < h / FRAME; fy++) for (let fx = 0; fx < w / FRAME; fx++) {
    const idx = (x, y) => ((fy * FRAME + y) * w + fx * FRAME + x) * 4;
    paintJacket(ROWS[fy], (x, y) => { const i = idx(x, y); return [rgba[i], rgba[i + 1], rgba[i + 2], rgba[i + 3]]; }, (x, y, c) => { const i = idx(x, y); out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2]; }, fx === 0 ? BODY_BOTTOM_IDLE : BODY_BOTTOM);
  }
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { w, h, rgba } = decodePng(readFileSync(BASE_PATH));
  const out = paintSheet(rgba, w, h);
  const cmp = process.argv.indexOf("--compare");
  if (cmp > 0) {
    // 전후 비교: 위 = 원본, 아래 = 바꾼 뒤. ×8, 회색 바둑판 바탕
    const Z = 8, W = w * Z, H = h * 2 * Z, big = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const sx = (x / Z) | 0, sy = (y / Z) | 0, src = sy < h ? rgba : out, i = ((sy % h) * w + sx) * 4, a = src[i + 3] / 255, bg = ((sx >> 2) + (sy >> 2)) & 1 ? 150 : 176, o = (y * W + x) * 4;
      for (let k = 0; k < 3; k++) big[o + k] = Math.round(src[i + k] * a + bg * (1 - a));
      big[o + 3] = 255;
    }
    writeFileSync(process.argv[cmp + 1], encodePng(big, W, H));
    console.log(`비교 그림 → ${process.argv[cmp + 1]} (${W}×${H})`);
  } else {
    writeFileSync(SHEET_PATH, encodePng(out, w, h));
    let n = 0; for (let i = 0; i < rgba.length; i += 4) if (rgba[i] !== out[i] || rgba[i + 1] !== out[i + 1] || rgba[i + 2] !== out[i + 2]) n++;
    console.log(`학잠 시트 → ${SHEET_PATH} (${w}×${h}, 바뀐 픽셀 ${n}개)`);
  }
}
