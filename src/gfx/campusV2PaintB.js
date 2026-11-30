import { BUILDINGS, BUILDING_BASE, MAT, PX_PER_M, cleanedTrees, doorArtOffsets, doorOf, fillPolygon, pointInPolygon, rasterize, toWorld } from "../data/campusV2.js";
import { AREAS, ELEVATION_LINE_M, MAP_B_SAMPLE_M, STAIR_ZONES_M } from "../data/campusV2Data.js";
import { PALETTE, paintRegion } from "./campusV2Paint.js";

/*
 * 캠퍼스 맵 새 그림체(B방식 · RPG 3/4 시점)의 색칠. 기준: docs/GRAPHICS.md 14장.
 * - 주소에 ?mapStyle=b 가 있을 때만 씁니다(pickPaintRegion). 없으면 기존 campusV2Paint.js paintRegion 그대로입니다.
 * - 12/1 첫 단계: 표본 구역(campusV2Data.js MAP_B_SAMPLE_M, 잔디광장 + 도서관)만 새로 칠합니다.
 *   기존 그림을 먼저 칠한 뒤, 표본 구역 사각형 안의 바닥 · 도서관 픽셀만 덮어씁니다. 사각형 밖 · 다른 건물은 기존 그림과 같습니다.
 * - 그림만 바꿉니다. 재질 격자(rasterize) · 판정 격자(walkGrid) · 문 자리는 읽기만 하고 고치지 않습니다.
 * - 참고 사진은 보기만 하고 새로 그렸습니다(따라 그리기 · 이미지 변환 · 잘라 붙이기 없음). 브라우저 API를 쓰지 않습니다.
 */
export const B_PALETTE = {
  // 보행로(회색 블록 포장 — 기존 베이지 길과 만나도 튀지 않게 따뜻한 회색) · 진회색 띠 · 차도
  pave: "#cdc8b9", paveAlt: "#c5c0b1", paveLight: "#d6d1c3", paveJoint: "#b9b4a5",
  band: "#9c9d98", bandJoint: "#8e8f8a",
  road: "#bcb7a9", roadAlt: "#b4afa1", roadJoint: "#a8a395",
  // 경사로(계단 아님): 높은 쪽이 밝고 낮은 쪽이 어두운 5단계
  ramp0: "#dedacf", ramp1: "#d5d0c3", ramp2: "#ccc7b8", ramp3: "#c2bdae", ramp4: "#b8b3a4", rampJoint: "#aaa596",
  // 화강석: 경계석 · 계단 · 스탠드 · 턱
  curb: "#e6e3da", curbFace: "#aeaba0",
  granite: "#d7d4ca", graniteLight: "#ebe8df", graniteMid: "#b9b6ab", graniteDark: "#8f8d85",
  // 잔디(초록) · 잔디 경사면
  lawn: "#7ab356", lawnDark: "#6ca64c", lawnLight: "#8bc263", lawnPatch: "#80b95a", tuft: "#57913f", shade: "#72aa50",
  slope: "#62994a", slopeDark: "#53893f", slopeLight: "#97cc6e",
  // 판석 징검다리 · 흙길
  stone: "#8b9094", stoneDark: "#7b8186", stoneLight: "#9da3a5",
  sand: "#d2c5a3", sandDark: "#c5b792",
  // 나무
  forest: "#28583a", canopy: "#3f8346", canopyMid: "#5a9e4e", canopyLight: "#7dbb5e", canopyDark: "#2f6a3a",
  // 도서관: 전면 유리 · 흰 벽 · 지붕
  glass: "#4f9aa6", glassLight: "#86c6cc", glassDark: "#35707e", glassBand: "#dbe6e3",
  wallWhite: "#ebe8df", wallShade: "#cfcbc0", plinth: "#56656c",
  roofBase: "#cfd6d2", roofSpeck: "#c4ccc8", roofRim: "#e4e9e5", roofEdge: "#3c4a52",
  solar: "#3f627a", solarLight: "#527b93", solarLine: "#8fb3c6", unit: "#9ba7a4",
  doorGlass: "#2f4a57", doorFrame: "#e6ebe7",
  // 소품
  lampPole: "#dfe2e0", lampDark: "#4a5258",
  letter: "#f6f4ec", letterShade: "#5f6166", heart: "#d9443f", heartLight: "#ee7a70",
  hair: "#2b2b33", cloth1: "#3b4a7a", cloth2: "#b0433f", cloth3: "#ece9e0",
  outline: PALETTE.outline,
};
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const C = Object.fromEntries(Object.entries(B_PALETTE).map(([k, v]) => [k, hex(v)]));

// 높이 표현 크기(px). 2m의 완만한 단차라 턱은 6px를 넘기지 않습니다(테스트가 확인).
export const LEDGE_PX = 5;
export const WALL_B_PX = 42; // 도서관 벽 높이: 받침 2 + 1층 8 + 띠 1 + 4개 층 × 7 + 처마 3
const TIER_M = 2.3; // 스탠드 한 단의 깊이
const TREAD_PX = 9; // 계단 디딤판 간격(넉넉하게)

// 주소의 ?mapStyle=b 만 새 그림체. 그 밖의 값 · 없음은 기존 그림
export const readMapStyle = (search = "") => (new URLSearchParams(search).get("mapStyle") === "b" ? "b" : null);

// 고정 시드 해시(0~1) · 8px 값 노이즈 — campusV2Paint.js와 같은 식(그 파일은 고치지 않으려고 여기 따로 둠)
const hash = (x, y) => {
  let h = (x * 374761393 + y * 668265263) ^ 0x5bd1e995;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const blob = (x, y) => {
  const gx = Math.floor(x / 8), gy = Math.floor(y / 8), fx = (x % 8) / 8, fy = (y % 8) / 8;
  const a = hash(gx, gy), b = hash(gx + 1, gy), c = hash(gx, gy + 1), d = hash(gx + 1, gy + 1);
  return a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy;
};

// 월드 픽셀 → 미터(E, N). toWorld가 선형이라 기준점 세 개로 역변환을 만듭니다.
const O = toWorld([0, 0]);
const EX = toWorld([1, 0]);
const NX = toWorld([0, 1]);
const ex = [EX[0] - O[0], EX[1] - O[1]];
const nx = [NX[0] - O[0], NX[1] - O[1]];
const DET = ex[0] * nx[1] - nx[0] * ex[1];
export const toMeters = (x, y) => {
  const dx = x - O[0], dy = y - O[1];
  return [(dx * nx[1] - nx[0] * dy) / DET, (ex[0] * dy - dx * ex[1]) / DET];
};
export const inSample = (E, N) => E >= MAP_B_SAMPLE_M.e0 && E < MAP_B_SAMPLE_M.e1 && N >= MAP_B_SAMPLE_M.n0 && N < MAP_B_SAMPLE_M.n1;

const distToPolyline = (E, N, pts) => {
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    const t = Math.max(0, Math.min(1, ((E - ax) * (bx - ax) + (N - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
    best = Math.min(best, Math.hypot(E - (ax + t * (bx - ax)), N - (ay + t * (by - ay))));
  }
  return best;
};

// 바닥 종류(표본 구역 안에서만 씀)
const CLS = { none: 0, pave: 1, road: 2, lawn: 3, grove: 4, forest: 5, stone: 6, sand: 7, terrace: 8, stairs: 9, seating: 10, ramp: 11, building: 20 };
const GREEN = new Set([CLS.lawn, CLS.grove, CLS.forest, CLS.stone]);
const HARD = new Set([CLS.pave, CLS.road, CLS.terrace, CLS.ramp]);
const OPEN_GROUND = new Set([CLS.pave, CLS.road, CLS.lawn, CLS.grove, CLS.stone, CLS.sand, CLS.terrace]); // 구역 · 턱 · 소품을 올릴 수 있는 바닥

// AREAS에서 특별히 다르게 칠할 다각형(첫 꼭짓점으로 찾음)
const areaIndex = (kind, [E, N]) => AREAS.findIndex(([k, p]) => k === kind && p[0][0] === E && p[0][1] === N);
const STONE_AREAS = new Set([areaIndex("pave", [-29.5, -70.5]), areaIndex("pave", [10.9, -72.2])]); // 잔디광장 X자 길 = 판석 징검다리
const SAND_AREAS = new Set([areaIndex("pave", [-73, -67.5]), areaIndex("pave", [-38.4, -66.2])]); // 서쪽 잔디 X자 길 = 흙길(사진 없음, 단순하게)
const TERRACE_AREA = areaIndex("steps", [-72.5, -114]); // 서쪽 잔디 남쪽 계단 광장
// 정문 진입로(보도 · 차도)는 표본 구역 모서리에 조금만 걸려, 길 한가운데에 색 경계가 생기지 않게 이번 단계에서는 기존 그림 그대로 둡니다.
const KEEP_AREAS = new Set([areaIndex("pave", [8.5, -53.8]), areaIndex("road", [10.8, -48.8])]);
// 동서 · 남북으로 반듯한 보행로 사각형에는 길을 가로지르는 진회색 띠를 넣습니다. axis: 띠가 나란한 좌표("E" = 같은 E 값을 따라 남북으로 선 띠)
const BAND_AXIS = AREAS.map(([kind, p]) => {
  if (kind !== "pave" || p.length !== 4) return null;
  const es = p.map((q) => q[0]), ns = p.map((q) => q[1]);
  if (new Set(es).size !== 2 || new Set(ns).size !== 2) return null;
  const de = Math.max(...es) - Math.min(...es), dn = Math.max(...ns) - Math.min(...ns);
  return Math.max(de, dn) < 30 ? null : de >= dn ? "E" : "N";
});
const BAND_GAP_M = 9;
const BAND_W_M = 0.7;

// 잔디광장의 어린 나무(작게) [E, N, 반지름 m] · 가로등 · 글자 조형물 · 스탠드에 앉은 사람 — 자리는 사진을 보고 어림한 값
const YOUNG_TREES = [[8.5, -108, 1.3], [9, -119.5, 1.3], [-10, -110.5, 1.2], [-14, -121, 1.2], [2, -126, 1.2], [-45, -78, 1.3], [-64, -93, 1.3], [-46, -105, 1.3], [-62, -76, 1.2]];
const LAMPS = [[11.4, -110], [-27, -137.2]];
const LETTERS_AT = [-27.9, -121]; // "HUFS♥" 첫 글자(H) 자리. 스탠드(서쪽) 맨 윗단을 따라 북쪽으로 한 글자씩. "잔디광장" 이름표(스탠드 굽은 모서리 위)와 겹치지 않게 남쪽에 둠
const SITTERS = [[-25.2, -116, "cloth1"], [-25, -118.2, "cloth3"], [-22.8, -126, "cloth2"], [-6, -92.2, "cloth1"], [2.5, -94.6, "cloth2"]];
const FONT = {
  H: ["101", "101", "111", "101", "101"],
  U: ["101", "101", "101", "101", "111"],
  F: ["111", "100", "110", "100", "100"],
  S: ["111", "100", "111", "001", "111"],
};
const HEART = ["01010", "11111", "11111", "01110", "00100"];

const sampleZones = STAIR_ZONES_M.map((z, k) => {
  const es = z.poly.map((p) => p[0]), ns = z.poly.map((p) => p[1]);
  const down = z.down ?? null;
  const ts = down ? z.poly.map(([E, N]) => E * down[0] + N * down[1]) : [0];
  return { ...z, k, e0: Math.min(...es), e1: Math.max(...es), n0: Math.min(...ns), n1: Math.max(...ns), t0: Math.min(...ts), t1: Math.max(...ts) };
});
// 스탠드 두 구역(⑤ ⑥)의 윗단 선을 하나로 이어, 단이 굽은 모서리를 따라 끊기지 않게 합니다.
const SEAT_TOP = (() => {
  const out = [];
  for (const z of STAIR_ZONES_M.filter((s) => s.kind === "seating")) for (const p of z.top) if (!out.length || out.at(-1)[0] !== p[0] || out.at(-1)[1] !== p[1]) out.push(p);
  return out;
})();

let layer = null;
// 표본 구역을 감싸는 사각형만큼의 덧칠 그림. { x0, y0, w, h, rgba, mask } — mask가 1인 픽셀만 기존 그림을 덮어씁니다.
export function sampleLayer() {
  if (layer) return layer;
  const { mat, W, H } = rasterize();
  const S = MAP_B_SAMPLE_M;
  const corners = [[S.e0, S.n0], [S.e1, S.n0], [S.e1, S.n1], [S.e0, S.n1]].map(toWorld);
  const x0 = Math.max(0, Math.floor(Math.min(...corners.map((p) => p[0]))) - 1);
  const y0 = Math.max(0, Math.floor(Math.min(...corners.map((p) => p[1]))) - 1);
  const x1 = Math.min(W, Math.ceil(Math.max(...corners.map((p) => p[0]))) + 2);
  const y1 = Math.min(H, Math.ceil(Math.max(...corners.map((p) => p[1]))) + 2);
  const w = x1 - x0, h = y1 - y0, n = w * h;
  const rgba = new Uint8ClampedArray(n * 4);
  const mask = new Uint8Array(n);
  const inRect = new Uint8Array(n);
  const keepOld = new Uint8Array(n);
  const cls = new Uint8Array(n);
  const zoneOf = new Int8Array(n).fill(-1);
  const mE = new Float32Array(n), mN = new Float32Array(n);
  const ok = (x, y) => x >= x0 && y >= y0 && x < x1 && y < y1;
  const at = (x, y) => (y - y0) * w + (x - x0);
  const clsAt = (x, y) => (ok(x, y) ? cls[at(x, y)] : CLS.none);
  const set = (j, c) => { rgba[j * 4] = c[0]; rgba[j * 4 + 1] = c[1]; rgba[j * 4 + 2] = c[2]; rgba[j * 4 + 3] = 255; mask[j] = 1; };
  const darken = (j, f) => { if (!mask[j]) return; for (let c = 0; c < 3; c++) rgba[j * 4 + c] = Math.round(rgba[j * 4 + c] * f); };

  // 1) 표본 사각형 안 픽셀 · 미터 좌표
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const j = at(x, y);
      const [E, N] = toMeters(x + 0.5, y + 0.5);
      mE[j] = E; mN[j] = N;
      inRect[j] = inSample(E, N) ? 1 : 0;
    }
  }
  // 2) 어느 AREAS 다각형이 칠한 자리인지(그리는 순서 = 배열 순서, rasterize와 같음)
  const areaOf = new Uint8Array(n);
  AREAS.forEach(([, poly], k) => fillPolygon(areaOf, w, h, poly.map(toWorld).map(([x, y]) => [x - x0, y - y0]), k + 1));
  // 3) 바닥 종류
  const sampleIds = new Set(S.buildings.map((id) => BUILDING_BASE + BUILDINGS.find((b) => b.id === id).index));
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const j = at(x, y);
      if (!inRect[j]) continue;
      const m = mat[y * W + x];
      const k = areaOf[j] - 1;
      if (m >= BUILDING_BASE) cls[j] = sampleIds.has(m) ? CLS.building : CLS.none;
      else if (KEEP_AREAS.has(k)) cls[j] = CLS.none;
      else if (m === MAT.pave) cls[j] = STONE_AREAS.has(k) ? CLS.stone : SAND_AREAS.has(k) ? CLS.sand : CLS.pave;
      else if (m === MAT.road) cls[j] = CLS.road;
      else if (m === MAT.dirt || m === MAT.lawn) cls[j] = CLS.lawn;
      else if (m === MAT.grove) cls[j] = CLS.grove;
      else if (m === MAT.forest) cls[j] = CLS.forest;
      else if (m === MAT.steps) cls[j] = k === TERRACE_AREA ? CLS.terrace : CLS.lawn; // 잔디광장을 가로지르던 옛 계단 띠는 스탠드(⑤ ⑥)가 대신함
      if (!OPEN_GROUND.has(cls[j])) continue;
      for (const z of sampleZones) {
        if (mE[j] < z.e0 || mE[j] > z.e1 || mN[j] < z.n0 || mN[j] > z.n1 || !pointInPolygon([mE[j], mN[j]], z.poly)) continue;
        cls[j] = CLS[z.kind];
        zoneOf[j] = z.k;
        break;
      }
    }
  }
  // 4) 기존 가로수: 그림 전체가 표본 구역의 바닥 위에 있으면 새 그림체로 다시 그리고, 가장자리에 걸치면 기존 그림을 그대로 둡니다.
  const treesB = [];
  for (const [E, N, r] of cleanedTrees().kept) {
    const [cx, cy] = toWorld([E, N]);
    const R = r * PX_PER_M;
    if (cx + R + 3 < x0 || cy + R + 3 < y0 || cx - R - 1 > x1 || cy - R - 1 > y1) continue;
    const foot = [];
    let whole = true;
    for (let dy = -R; dy <= R + 2; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        if (dx * dx + dy * dy > R * R && dx * dx + (dy - 2) * (dy - 2) > R * R) continue;
        const px = Math.round(cx + dx), py = Math.round(cy + dy);
        if (!ok(px, py) || !OPEN_GROUND.has(cls[at(px, py)]) && !(cls[at(px, py)] >= CLS.stairs && cls[at(px, py)] <= CLS.ramp)) whole = false;
        if (ok(px, py)) foot.push(at(px, py));
      }
    }
    const base = ok(Math.round(cx), Math.round(cy)) ? cls[at(Math.round(cx), Math.round(cy))] : CLS.none;
    if (whole && base >= CLS.stairs && base <= CLS.ramp) continue; // 계단 · 스탠드 · 경사로 위에 선 가로수는 새 그림체에서 뺌
    if (whole) treesB.push({ cx, cy, R: R * 0.8 });
    else for (const j of foot) keepOld[j] = 1;
  }

  // 5) 바닥 색
  const paveColor = (x, y, base, alt, light, joint) => {
    const row = Math.floor(y / 4);
    const sx = x + (row % 2) * 4;
    if (y % 4 === 0 || sx % 8 === 0) return joint;
    const r = hash(Math.floor(sx / 8), row);
    return r < 0.1 ? light : r < 0.38 ? alt : base;
  };
  const lawnColor = (x, y, base, patch = C.lawnPatch) => {
    const gx = Math.floor(x / 11), gy = Math.floor(y / 9);
    if (hash(gx * 7 + 1, gy * 13 + 5) < 0.5) {
      const ox = gx * 11 + 2 + Math.floor(hash(gx, gy + 99) * 6), oy = gy * 9 + 3 + Math.floor(hash(gx + 99, gy) * 4);
      if ((x === ox && y === oy) || (x === ox + 1 && y === oy - 1) || (x === ox + 2 && y === oy)) return C.tuft;
    }
    const r = hash(x, y);
    if (r < 0.05) return C.lawnDark;
    if (r > 0.95) return C.lawnLight;
    return blob(x + 300, y + 500) > 0.64 ? patch : base;
  };
  const stoneColor = (x, y) => {
    const cy = Math.floor(y / 4);
    const sx = x + (cy % 2) * 3;
    const cx = Math.floor(sx / 6), lx = sx % 6, ly = y % 4;
    const r = hash(cx * 3 + 11, cy * 5 + 7);
    if (r < 0.1 || lx >= 4 + (r > 0.6 ? 1 : 0) || ly >= 3) return null; // 돌 사이 · 빠진 돌은 잔디
    if ((lx === 0 && ly === 0 && r > 0.4) || (lx === 3 && ly === 2 && r < 0.7)) return null; // 모서리를 깎아 불규칙하게
    return r > 0.78 ? C.stoneLight : r < 0.35 ? C.stoneDark : C.stone;
  };
  const forestColor = (x, y) => {
    let best = null;
    const gx = Math.floor(x / 9), gy = Math.floor(y / 8);
    for (let j = gy - 1; j <= gy + 1; j++) {
      for (let i = gx - 1; i <= gx + 1; i++) {
        const cx = i * 9 + 2 + hash(i, j) * 5, cy = j * 8 + 2 + hash(i + 50, j + 50) * 4, r = 4.2 + hash(i + 9, j + 3) * 1.6;
        const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy);
        if (d <= r && (!best || cy > best.cy)) best = { cy, d, r, dx, dy };
      }
    }
    if (!best) return C.forest;
    if (best.d > best.r - 1 && best.dx + best.dy > 0) return C.forest;
    return best.dx + best.dy < -best.r * 0.5 ? C.canopyMid : best.dx + best.dy < best.r * 0.4 ? C.canopy : C.canopyDark;
  };
  const stairsColor = (j, z) => {
    const E = mE[j], N = mN[j];
    // 양옆(내려가는 방향과 나란한 변)의 낮은 화강석 옆벽
    let side = Infinity;
    for (let i = 0; i < z.poly.length; i++) {
      const a = z.poly[i], b = z.poly[(i + 1) % z.poly.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (Math.abs(((b[0] - a[0]) * z.down[1] - (b[1] - a[1]) * z.down[0]) / len) > 0.3) continue;
      side = Math.min(side, distToPolyline(E, N, [a, b]));
    }
    if (side < 0.55) return C.graniteLight;
    if (side < 0.8) return C.graniteDark;
    const tp = Math.floor((E * z.down[0] + N * z.down[1] - z.t0) * PX_PER_M) % TREAD_PX;
    return tp === 0 ? C.graniteLight : tp === TREAD_PX - 1 ? C.graniteDark : tp === TREAD_PX - 2 ? C.graniteMid : C.granite;
  };
  const seatingColor = (j) => {
    const d = distToPolyline(mE[j], mN[j], SEAT_TOP);
    const tier = Math.floor(d / TIER_M);
    const tp = Math.floor((d - tier * TIER_M) * PX_PER_M);
    const last = Math.floor(TIER_M * PX_PER_M) - 1;
    if (tp === 0) return C.graniteLight;
    if (tp >= last) return C.graniteDark;
    if (tp === last - 1) return C.graniteMid;
    return tier % 2 ? C.granite : C.curb;
  };
  const rampColor = (x, y, j, z) => {
    // 계단이 아닌 완만한 경사로: 디딤판 없이 포장 그대로, 위쪽(높은 쪽)이 밝고 아래쪽으로 갈수록 조금씩 어둡게
    const f = (mE[j] * z.down[0] + mN[j] * z.down[1] - z.t0) / (z.t1 - z.t0 || 1);
    const level = Math.max(0, Math.min(4, Math.floor(f * 5 + ((x + y) % 2 ? 0.18 : -0.18))));
    const base = C[["ramp0", "ramp1", "ramp2", "ramp3", "ramp4"][level]];
    return paveColor(x, y, base, base, base, C[["ramp1", "ramp2", "ramp3", "ramp4", "rampJoint"][level]]);
  };
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const j = at(x, y);
      if (keepOld[j]) continue;
      switch (cls[j]) {
        case CLS.pave: {
          const axis = BAND_AXIS[areaOf[j] - 1];
          const v = axis === "E" ? mE[j] : axis === "N" ? mN[j] : null;
          const band = v !== null && ((v % BAND_GAP_M) + BAND_GAP_M) % BAND_GAP_M < BAND_W_M;
          set(j, band ? paveColor(x, y, C.band, C.band, C.band, C.bandJoint) : paveColor(x, y, C.pave, C.paveAlt, C.paveLight, C.paveJoint));
          break;
        }
        case CLS.road: set(j, paveColor(x, y, C.road, C.roadAlt, C.road, C.roadJoint)); break;
        case CLS.lawn: set(j, lawnColor(x, y, C.lawn)); break;
        case CLS.grove: set(j, lawnColor(x, y, C.shade, C.lawn)); break;
        case CLS.forest: set(j, forestColor(x, y)); break;
        case CLS.stone: set(j, stoneColor(x, y) ?? lawnColor(x, y, C.lawn)); break;
        case CLS.sand: set(j, hash(x, y) < 0.12 ? C.sandDark : C.sand); break;
        case CLS.terrace: set(j, y % 6 === 0 ? C.graniteMid : y % 6 === 1 ? C.graniteLight : C.granite); break;
        case CLS.stairs: set(j, stairsColor(j, sampleZones[zoneOf[j]])); break;
        case CLS.seating: set(j, seatingColor(j)); break;
        case CLS.ramp: set(j, rampColor(x, y, j, sampleZones[zoneOf[j]])); break;
        default: break;
      }
    }
  }
  // 6) 경계석: 길과 잔디 사이 밝은 화강석 1px, 잔디가 화면 아래쪽이면 그 아래 1px 옆면
  const curbs = [];
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const j = at(x, y);
      if (!mask[j] || !HARD.has(cls[j])) continue;
      const near = [clsAt(x - 1, y), clsAt(x + 1, y), clsAt(x, y - 1), clsAt(x, y + 1)];
      if (near.some((c) => GREEN.has(c)) || (cls[j] === CLS.pave && near.includes(CLS.road))) curbs.push([x, y]);
    }
  }
  for (const [x, y] of curbs) set(at(x, y), C.curb);
  for (const [x, y] of curbs) if (GREEN.has(clsAt(x, y + 1)) && mask[at(x, y + 1)] && clsAt(x, y + 1) !== CLS.forest) set(at(x, y + 1), C.curbFace);

  // 7) 높이 경계의 턱: 선 바로 아래(낮은 쪽 = 화면 아래)에 LEDGE_PX 높이의 면. 포장은 화강석 턱, 잔디는 잔디 경사면.
  //    계단 · 스탠드 · 경사로 구역 안, 건물 위, noLedge 구간(역사관)에는 그리지 않습니다.
  const tops = new Map(); // x → [y...]
  const pts = ELEVATION_LINE_M.points;
  for (let i = 0; i + 1 < pts.length; i++) {
    if (ELEVATION_LINE_M.noLedge.some((s) => i >= s.from && i < s.to)) continue;
    const a = toWorld(pts[i]), b = toWorld(pts[i + 1]);
    const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2);
    for (let s = 0; s <= steps; s++) {
      const x = Math.floor(a[0] + ((b[0] - a[0]) * s) / steps), y = Math.floor(a[1] + ((b[1] - a[1]) * s) / steps);
      if (!ok(x, y)) continue;
      const j = at(x, y);
      if (!inRect[j] || keepOld[j] || !OPEN_GROUND.has(cls[j])) continue;
      if (!tops.has(x)) tops.set(x, new Set());
      tops.get(x).add(y);
    }
  }
  const ledge = []; // 테스트용: 턱이 덮은 [x, 맨 위 y, 맨 아래 y]
  for (const [x, ys] of tops) {
    const sorted = [...ys].sort((p, q) => p - q);
    for (let i = 0; i < sorted.length; ) {
      let k = i;
      while (k + 1 < sorted.length && sorted[k + 1] - sorted[k] <= 1) k++;
      const top = sorted[i], bottom = sorted[k] + LEDGE_PX - 1;
      const green = GREEN.has(cls[at(x, top)]);
      let end = top;
      for (let y = top; y <= bottom + 2; y++) {
        if (!ok(x, y)) break;
        const j = at(x, y);
        if (!mask[j] || keepOld[j] || !OPEN_GROUND.has(cls[j])) break;
        if (y > bottom) { if (green) { if ((x + y) % 2 === 0 && y === bottom + 1) set(j, C.slopeDark); } else darken(j, y === bottom + 1 ? 0.8 : 0.9); continue; }
        end = y;
        if (green) set(j, y === top ? C.slopeLight : y === bottom ? C.slopeDark : C.slope);
        else set(j, y === top ? C.graniteLight : y === bottom ? C.graniteDark : C.graniteMid);
      }
      ledge.push([x, top, end]);
      i = k + 1;
    }
  }

  // 8) 도서관(B방식): 지붕 = 바닥 모양을 위로 WALL_B_PX 올린 것과 바닥 모양이 겹치는 부분, 벽 = 나머지(화면 아래쪽 면)
  for (const b of BUILDINGS.filter((q) => S.buildings.includes(q.id))) {
    const id = BUILDING_BASE + b.index;
    const same = (x, y) => x >= 0 && y >= 0 && x < W && y < H && mat[y * W + x] === id;
    const roofAt = (x, y) => same(x, y) && same(x, y + WALL_B_PX);
    const poly = b.polysPx[0];
    const low = poly.reduce((p, q) => (q[1] > p[1] ? q : p)); // 화면 맨 아래 꼭짓점: 여기서 넓은 면(오른쪽)과 좁은 면(왼쪽)이 갈림
    const cornerX = Math.round(low[0]);
    const ns = b.polys[0].map((p) => p[1]), es = b.polys[0].map((p) => p[0]);
    const nTop = Math.max(...ns), nBot = Math.min(...ns), eLeft = Math.min(...es);
    for (let y = Math.floor(b.box.y0) - 1; y <= b.box.y1 + 1; y++) {
      for (let x = Math.floor(b.box.x0) - 1; x <= b.box.x1 + 1; x++) {
        if (!same(x, y) || !ok(x, y) || !inRect[at(x, y)]) continue;
        const j = at(x, y);
        if (!same(x - 1, y) || !same(x + 1, y) || !same(x, y - 1) || !same(x, y + 1)) { set(j, C.outline); continue; }
        if (roofAt(x, y)) {
          if (![[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => roofAt(x + dx, y + dy))) { set(j, C.roofEdge); continue; } // 지붕 테두리 1px
          if (![[3, 0], [-3, 0], [0, 3], [0, -3], [2, 2], [-2, 2], [2, -2], [-2, -2]].every(([dx, dy]) => roofAt(x + dx, y + dy))) { set(j, C.roofRim); continue; } // 난간
          const [E, N] = toMeters(x + 0.5, y + WALL_B_PX + 0.5); // 지붕 픽셀이 덮는 바닥 자리
          if (N > nBot + (nTop - nBot) * 0.36 && N < nTop - 3) {
            // 태양광 패널: 건물 방향으로 줄지은 판
            const u = (E - eLeft - 2) % 7.4, v = (nTop - 3 - N) % 4.4;
            if (u >= 0 && u < 6.4 && v < 3.2) {
              const light = hash(Math.floor((E - eLeft - 2) / 7.4), Math.floor((nTop - 3 - N) / 4.4)) < 0.3;
              set(j, u % 1.6 < 0.26 || v < 0.26 ? C.solarLine : light ? C.solarLight : C.solar);
              continue;
            }
          }
          const unit = (E > 16 && E < 23 && N < -186 && N > -191) || (E > 34 && E < 39 && N < -185.5 && N > -189);
          set(j, unit ? C.unit : hash(x, y) < 0.06 ? C.roofSpeck : C.roofBase);
          continue;
        }
        // 벽: v = 바닥에서 위로 몇 px
        let v = 0;
        while (v < WALL_B_PX && same(x, y + v + 1)) v++;
        if (x === cornerX) { set(j, C.plinth); continue; }
        if (v <= 1) { set(j, C.plinth); continue; }
        if (v >= WALL_B_PX - 3) { set(j, v === WALL_B_PX - 3 ? C.glassDark : v === WALL_B_PX - 2 ? C.wallShade : C.graniteLight); continue; } // 맨 위 얇은 처마
        if (x > cornerX) {
          // 넓게 보이는 면: 전면 유리(청록 격자 + 층마다 가로 띠)
          const mullion = x % 6 === 0;
          if (v <= 9) { set(j, mullion ? C.glass : (x + v) % 23 < 5 ? C.glass : C.glassDark); continue; } // 1층(조금 어두운 유리)
          const fv = (v - 10) % 7, floor = Math.floor((v - 10) / 7);
          if (fv === 0) { set(j, C.glassBand); continue; }
          const shine = hash(Math.floor(x / 6), floor) > 0.72 || (x + v * 2) % 41 < 7;
          set(j, mullion ? C.glassDark : fv === 6 || shine ? C.glassLight : C.glass);
        } else {
          // 좁게 보이는 면: 흰 벽 + 세로로 긴 창
          const xw = x % 9;
          const win = (xw === 3 || xw === 4) && v >= 5 && v <= 37 && (v - 5) % 8 < 6;
          set(j, win ? ((v - 5) % 8 === 5 ? C.glassLight : C.glassDark) : v === 10 || xw === 8 ? C.wallShade : C.wallWhite);
        }
      }
    }
    // 문: 자리 · 크기는 기존 그림과 같고(campusV2.js doorOf · doorArtOffsets) 색만 유리문으로
    const d = doorOf(b);
    if (d) {
      const face = d.fixed ? d.face : "down";
      const rect = doorArtOffsets(d.face, Boolean(d.fixed));
      for (let dy = rect.y0; dy <= rect.y1; dy++) {
        for (let dx = rect.x0; dx <= rect.x1; dx++) {
          const x = d.x + dx, y = d.y + dy;
          if (!same(x, y) || !ok(x, y) || !inRect[at(x, y)]) continue;
          const frame = dx === rect.x0 || dx === rect.x1 || dy === rect.y0 || dy === rect.y1;
          const open = (face === "down" && dy === rect.y1) || (face === "up" && dy === rect.y0) || (face === "right" && dx === rect.x1) || (face === "left" && dx === rect.x0);
          set(at(x, y), frame && !open ? C.doorFrame : C.doorGlass);
        }
      }
    }
    // 건물 아래쪽 땅 그림자 3px
    for (let x = Math.floor(b.box.x0); x <= b.box.x1; x++) {
      for (let y = Math.floor(b.box.y0); y <= b.box.y1; y++) {
        if (!same(x, y) || same(x, y + 1)) continue;
        [0.72, 0.8, 0.9].forEach((f, k) => { if (ok(x, y + 1 + k) && cls[at(x, y + 1 + k)] !== CLS.building) darken(at(x, y + 1 + k), f); });
      }
    }
  }

  // 9) 소품 · 나무(걷기에 영향 없음, 바닥 그림에 같이 굽습니다)
  const canDraw = (x, y) => ok(x, y) && mask[at(x, y)] && !keepOld[at(x, y)] && cls[at(x, y)] !== CLS.building && cls[at(x, y)] !== CLS.none;
  const dot = (x, y, c) => { if (canDraw(x, y)) set(at(x, y), c); };
  const footOn = (cx, cy, R, allowed) => {
    for (let dy = -R - 1; dy <= R + 3; dy++) for (let dx = -R - 1; dx <= R + 1; dx++) {
      const x = Math.round(cx + dx), y = Math.round(cy + dy);
      if (!ok(x, y) || keepOld[at(x, y)] || !mask[at(x, y)] || !allowed.has(cls[at(x, y)])) return false;
    }
    return true;
  };
  // 잔디광장의 어린 나무(잔디 위에 온전히 설 때만)
  for (const [E, N, r] of YOUNG_TREES) {
    const [cx, cy] = toWorld([E, N]);
    if (footOn(cx, cy, r * PX_PER_M, new Set([CLS.lawn]))) treesB.push({ cx, cy, R: r * PX_PER_M });
  }
  // 나무 사이 산책 숲: 일정한 간격의 작은 나무(자리 · 크기는 고정 해시)
  for (let N = S.n1; N > S.n0; N -= 6.5) {
    for (let E = S.e0; E < S.e1; E += 6.5) {
      const gi = Math.round(E * 2), gj = Math.round(N * 2);
      const p = [E + 1.5 + hash(gi, gj) * 3.5, N - 1.5 - hash(gi + 7, gj + 3) * 3.5];
      const [cx, cy] = toWorld(p);
      const R = (1.5 + hash(gi + 1, gj + 9) * 0.6) * PX_PER_M;
      if (!footOn(cx, cy, R, new Set([CLS.grove]))) continue;
      if (treesB.some((t) => Math.hypot(t.cx - cx, t.cy - cy) < t.R + R + 2)) continue;
      treesB.push({ cx, cy, R });
    }
  }
  treesB.sort((p, q) => p.cy - q.cy);
  // 그림자(한 픽셀은 한 번만 어둡게)
  const shaded = new Uint8Array(n);
  const shadow = (x, y, f = 0.76) => { if (canDraw(x, y) && !shaded[at(x, y)]) { shaded[at(x, y)] = 1; darken(at(x, y), f); } };
  for (const { cx, cy, R } of treesB) {
    for (let dy = -R; dy <= R; dy++) for (let dx = -R - 1; dx <= R + 1; dx++) {
      if ((dx / (R * 0.95)) ** 2 + (dy / (R * 0.5)) ** 2 <= 1) shadow(Math.round(cx + 1 + dx), Math.round(cy + R * 0.62 + dy));
    }
  }
  // 가로등
  for (const p of LAMPS) {
    const [fx, fy] = toWorld(p).map(Math.round);
    if (!footOn(fx, fy - 4, 5, new Set([...OPEN_GROUND]))) continue;
    for (let dx = -1; dx <= 3; dx++) shadow(fx + dx, fy + 1);
    shadow(fx + 1, fy + 2);
    for (let k = 0; k <= 9; k++) { dot(fx, fy - k, C.lampPole); dot(fx + 1, fy - k, C.graniteDark); }
    for (let dx = -2; dx <= 3; dx++) { dot(fx + dx, fy - 11, C.lampPole); dot(fx + dx, fy - 10, C.lampDark); }
  }
  // "HUFS♥" 글자 조형물: 스탠드 맨 윗단을 따라 한 글자씩(글자마다 2px씩 올라가 단의 기울기를 따름)
  {
    const [lx, ly] = toWorld(LETTERS_AT).map(Math.round);
    const glyphs = [...["H", "U", "F", "S"].map((ch) => ({ rows: FONT[ch], c: C.letter })), { rows: HEART, c: C.heart }];
    let gx = lx;
    glyphs.forEach((g, k) => {
      const gy = ly - k * 2;
      const on = (r, i) => g.rows[r]?.[i] === "1";
      // 받침(어두운 바탕) → 글자 순서로: 흰 글자가 밝은 화강석 위에서도 읽히게
      if (g.c !== C.heart) for (let r = -1; r <= g.rows.length; r++) for (let i = -1; i <= g.rows[0].length; i++) dot(gx + i, gy - 4 + r, C.letterShade);
      g.rows.forEach((row, r) => [...row].forEach((bit, i) => {
        if (bit !== "1") return;
        dot(gx + i, gy - 4 + r, g.c === C.heart && r === 1 && i === 1 ? C.heartLight : g.c);
        if (g.c === C.heart && !on(r + 1, i)) dot(gx + i, gy - 3 + r, C.letterShade);
      }));
      gx += g.rows[0].length + 2;
    });
  }
  // 스탠드에 앉은 학생(특정 인물이 아닌 2×4px 일반 인물)
  for (const [E, N, cloth] of SITTERS) {
    const [sx, sy] = toWorld([E, N]).map(Math.round);
    if (!canDraw(sx, sy) || cls[at(sx, sy)] !== CLS.seating) continue;
    dot(sx, sy - 3, C.hair); dot(sx + 1, sy - 3, C.hair);
    dot(sx, sy - 2, C[cloth]); dot(sx + 1, sy - 2, C[cloth]);
    dot(sx, sy - 1, C[cloth]); dot(sx + 1, sy - 1, C[cloth]);
    dot(sx, sy, C.lampDark); dot(sx + 1, sy, C.lampDark);
  }
  // 나무: 둥근 수관(왼쪽 위가 밝은 3단계 초록 + 오른쪽 아래 어두운 가장자리)
  for (const { cx, cy, R } of treesB) {
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const d = Math.hypot(dx, dy);
      if (d > R) continue;
      const x = Math.round(cx + dx), y = Math.round(cy + dy);
      const lit = (dx + dy) / R + (hash(x, y) - 0.5) * 0.5;
      const rim = d > R - 1.2;
      dot(x, y, rim && lit > -0.2 ? C.canopyDark : lit < -0.6 ? C.canopyLight : lit < 0.15 ? C.canopyMid : C.canopy);
    }
  }

  layer = { x0, y0, w, h, rgba, mask, ledge, trees: treesB.length };
  return layer;
}

// 월드 픽셀 사각형(x0, y0, w, h)을 RGBA로: 기존 그림 위에 표본 구역만 새 그림체로 덮습니다.
export function paintRegionB(x0, y0, w, h) {
  const out = paintRegion(x0, y0, w, h);
  const L = sampleLayer();
  const ax = Math.max(x0, L.x0), ay = Math.max(y0, L.y0), bx = Math.min(x0 + w, L.x0 + L.w), by = Math.min(y0 + h, L.y0 + L.h);
  for (let y = ay; y < by; y++) {
    for (let x = ax; x < bx; x++) {
      const j = (y - L.y0) * L.w + (x - L.x0);
      if (!L.mask[j]) continue;
      const o = ((y - y0) * w + (x - x0)) * 4;
      out[o] = L.rgba[j * 4]; out[o + 1] = L.rgba[j * 4 + 1]; out[o + 2] = L.rgba[j * 4 + 2];
    }
  }
  return out;
}

// 주소 문자열(location.search)로 색칠 함수를 고릅니다. ?mapStyle=b 가 아니면 기존 함수 그 자체를 돌려줍니다.
export const pickPaintRegion = (search = "") => (readMapStyle(search) === "b" ? paintRegionB : paintRegion);
