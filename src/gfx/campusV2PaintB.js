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
  // 경사로(계단 아님): 높은 쪽이 밝고 낮은 쪽이 어두운 또렷한 3단계(섞지 않음) + 단계마다 줄눈
  ramp0: "#dad6ca", ramp1: "#cdc8b9", ramp2: "#bdb8a9", rampJoint0: "#c6c1b3", rampJoint1: "#b9b4a5", rampJoint2: "#a9a495",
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
  forestFloor: "#5c9646", forestPatch: "#64a04b", canopy: "#3f8346", canopyMid: "#5a9e4e", canopyLight: "#7dbb5e", canopyDark: "#2f6a3a",
  // 도서관: 유리 커튼월(하늘색 3단계 + 흰 멀리온 · 층 띠) · 받침층(진한 청록) · 석재 코어 · 흰 벽 · 처마 · 지붕
  glass: "#6fb0d2", glassLight: "#93c9e2", glassDark: "#5596bd", glassShine: "#c6e6f2", glassBand: "#f1f5f3", mullion: "#cfe4ec",
  topGlass: "#3d7391", recess: "#2b4656",
  podium: "#2f7884", podiumLight: "#4a98a2", podiumDark: "#245f6b", podiumLine: "#9fcfd2", podiumCap: "#dfe8e6",
  terrace: "#d5dbd8", rail: "#8ea2a8", brace: "#e9eeec",
  core: "#bcc2c1", coreShade: "#99a1a0",
  eave: "#f4f6f3", eaveFace: "#dde3e0", eaveShade: "#3c5565",
  wallWhite: "#ebe8df", wallShade: "#cfcbc0", plinth: "#56656c",
  roofBase: "#cfd6d2", roofSpeck: "#c6cdc9", roofRim: "#e4e9e5", roofShade: "#b3bcb8", roofEdge: "#3c4a52",
  solar: "#3f627a", solarLine: "#8fb3c6", unit: "#9ba7a4",
  doorGlass: "#2f4a57", doorGap: "#1f3440", canopyTop: "#a9b3b0", canopyFace: "#7f8b88",
  // 소품
  lampPole: "#dfe2e0", lampDark: "#4a5258",
  letter: "#f6f4ec", letterShade: "#5f6166", heart: "#d9443f", heartLight: "#ee7a70",
  outline: PALETTE.outline,
};
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const C = Object.fromEntries(Object.entries(B_PALETTE).map(([k, v]) => [k, hex(v)]));

// 높이 표현 크기(px). 2m의 완만한 단차라 턱은 6px를 넘기지 않습니다(테스트가 확인).
export const LEDGE_PX = 5;
// 도서관 벽(6층으로 읽히게): 받침 2 + 받침층(포디움) 2개 층 16 + 테라스 3 + 유리 몸통 3개 층 × 7 + 들어간 최상층 6 + 처마 그늘 1 + 처마 2
// core · gap: 모서리 쪽 석재 코어 폭 · 코어와 유리 사이 틈(사선 지지대) 폭
const LIB = { plinth: 2, podium: 16, terrace: 3, floor: 7, floors: 3, top: 6, core: 10, gap: 6 };
export const WALL_B_PX = LIB.plinth + LIB.podium + LIB.terrace + LIB.floor * LIB.floors + LIB.top + 3;
const TIER_M = 2.3; // 스탠드 한 단의 깊이
const TREAD_PX = 3; // 계단(④ 짧은 계단 한 덩어리) 디딤판 한 단: 밝은 줄 · 면 · 어두운 줄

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
const GREEN = new Set([CLS.lawn, CLS.grove, CLS.forest]);
const HARD = new Set([CLS.pave, CLS.road, CLS.terrace, CLS.ramp]);
const OPEN_GROUND = new Set([CLS.pave, CLS.road, CLS.lawn, CLS.grove, CLS.sand, CLS.terrace]); // 구역 · 턱 · 소품을 올릴 수 있는 바닥

// AREAS에서 특별히 다르게 칠할 다각형(첫 꼭짓점으로 찾음)
const areaIndex = (kind, [E, N]) => AREAS.findIndex(([k, p]) => k === kind && p[0][0] === E && p[0][1] === N);
// 잔디광장의 옛 X자 길(스탠드 쪽으로 치우친 대각선 두 줄)은 새 그림체에서 잔디로 칠하고, 돌길은 아래 LAWN_X_M 자리에 새로 놓습니다.
const OLD_X_AREAS = new Set([areaIndex("pave", [-29.5, -70.5]), areaIndex("pave", [10.9, -72.2])]);
// 잔디광장 X자 판석 돌길(12/1 종헌): 스탠드 안쪽 잔디 면(스탠드 ~ 큰길 · 도서관 앞 보행로)을 감싸는 사각형의 모서리에서 모서리로 두 줄.
// 교차점 = 사각형 가운데(E -3.5, N -121) → 좌우 · 상하 대칭. 끝은 스탠드 · 경사로 · 보행로 가장자리에서 잘립니다. 그림만(걷기 판정과 무관).
export const LAWN_X_M = { e0: -18.5, e1: 11.5, n0: -139.5, n1: -102.5 };
const STONE_PATH_W = 12; // 돌길 폭(px): 돌 두 줄(돌 5px + 틈 1px)
const STONE_LEN = 7; // 돌 한 칸 길이(px): 돌 6px + 틈 1px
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

// 잔디광장의 어린 나무(작게) [E, N, 반지름 m] · 가로등 · 글자 조형물 — 자리는 사진을 보고 어림한 값.
// 사람 · 차량 · 버스 · 천막 · 현수막처럼 사진에 찰나에 찍힌 것은 그리지 않습니다(12/1 종헌).
const YOUNG_TREES = [[8.5, -108, 1.3], [9, -119.5, 1.3], [-10, -110.5, 1.2], [-14, -121, 1.2], [2, -126, 1.2], [-45, -78, 1.3], [-64, -93, 1.3], [-46, -105, 1.3], [-62, -76, 1.2]];
const LAMPS = [[11.4, -110], [-27, -137.2]];
const LETTERS_AT = [-27.9, -121]; // "HUFS♥" 첫 글자(H) 자리. 스탠드(서쪽) 맨 윗단을 따라 북쪽으로 한 글자씩. "잔디광장" 이름표(스탠드 굽은 모서리 위)와 겹치지 않게 남쪽에 둠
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

// 구역의 옆 변(내려가는 방향과 거의 나란한 변)까지의 거리(m)
const sideDist = (z, E, N, limit = 0.3) => {
  let side = Infinity;
  for (let i = 0; i < z.poly.length; i++) {
    const a = z.poly[i], b = z.poly[(i + 1) % z.poly.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (Math.abs(((b[0] - a[0]) * z.down[1] - (b[1] - a[1]) * z.down[0]) / len) > limit) continue;
    side = Math.min(side, distToPolyline(E, N, [a, b]));
  }
  return side;
};
const STAIR_WALL_M = 1; // 계단 옆벽 폭(밝은 윗면 + 어두운 안쪽 선)
const STAIR_WALL_EXTRA_M = 1.5; // 옆벽은 계단 위아래로 이만큼 더 이어짐
// 계단 구역 안의 한 점이 계단 덩어리(디딤판 · 옆벽)인지. flight가 있으면 그 구간만 계단이고 나머지는 평평한 보행로
const stairPart = (z, E, N) => {
  if (!z.flight) return true;
  const t = E * z.down[0] + N * z.down[1] - z.t0;
  if (t >= z.flight[0] && t < z.flight[1]) return true;
  return t >= z.flight[0] - STAIR_WALL_EXTRA_M && t < z.flight[1] + STAIR_WALL_EXTRA_M && sideDist(z, E, N) < STAIR_WALL_M;
};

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
      else if (m === MAT.pave) cls[j] = OLD_X_AREAS.has(k) ? CLS.lawn : SAND_AREAS.has(k) ? CLS.sand : CLS.pave;
      else if (m === MAT.road) cls[j] = CLS.road;
      else if (m === MAT.dirt || m === MAT.lawn) cls[j] = CLS.lawn;
      else if (m === MAT.grove) cls[j] = CLS.grove;
      else if (m === MAT.forest) cls[j] = CLS.forest;
      else if (m === MAT.steps) cls[j] = k === TERRACE_AREA ? CLS.terrace : CLS.lawn; // 잔디광장을 가로지르던 옛 계단 띠는 스탠드(⑤ ⑥)가 대신함
      if (!OPEN_GROUND.has(cls[j])) continue;
      for (const z of sampleZones) {
        if (mE[j] < z.e0 || mE[j] > z.e1 || mN[j] < z.n0 || mN[j] > z.n1 || !pointInPolygon([mE[j], mN[j]], z.poly)) continue;
        cls[j] = z.kind === "stairs" && !stairPart(z, mE[j], mN[j]) ? CLS.pave : CLS[z.kind];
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
    if (whole && zoneOf[at(Math.round(cx), Math.round(cy))] >= 0) continue; // 계단 · 스탠드 · 경사로 구역 위에 선 가로수는 새 그림체에서 뺌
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
  const stairsColor = (j, z) => {
    const E = mE[j], N = mN[j];
    // 양옆의 낮은 화강석 옆벽: 밝은 윗면 + 안쪽 어두운 선
    const side = sideDist(z, E, N);
    if (side < STAIR_WALL_M - 0.25) return C.graniteLight;
    if (side < STAIR_WALL_M) return C.graniteDark;
    const tp = Math.floor((E * z.down[0] + N * z.down[1] - z.t0 - (z.flight?.[0] ?? 0)) * PX_PER_M) % TREAD_PX;
    return tp === 0 ? C.graniteLight : tp === TREAD_PX - 1 ? C.graniteDark : C.granite;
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
    // 계단이 아닌 완만한 경사로: 디딤판 없이 포장 그대로. 높은 쪽부터 밝음 → 보통 → 어두움의 또렷한 3단계, 양옆은 화강석 경계선
    const side = sideDist(z, mE[j], mN[j], 0.45);
    if (side < 0.28) return C.curb;
    if (side < 0.55) return C.graniteMid;
    const f = (mE[j] * z.down[0] + mN[j] * z.down[1] - z.t0) / (z.t1 - z.t0 || 1);
    const level = Math.max(0, Math.min(2, Math.floor(f * 3)));
    const base = C[["ramp0", "ramp1", "ramp2"][level]];
    return paveColor(x, y, base, base, base, C[["rampJoint0", "rampJoint1", "rampJoint2"][level]]);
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
        case CLS.forest: set(j, lawnColor(x, y, C.forestFloor, C.forestPatch)); break; // 빽빽한 숲(걷기 막힘): 짙은 잔디 바닥, 나무는 아래에서 성기게
        case CLS.sand: set(j, hash(x, y) < 0.12 ? C.sandDark : C.sand); break;
        case CLS.terrace: set(j, y % 6 === 0 ? C.graniteMid : y % 6 === 1 ? C.graniteLight : C.granite); break;
        case CLS.stairs: set(j, stairsColor(j, sampleZones[zoneOf[j]])); break;
        case CLS.seating: set(j, seatingColor(j)); break;
        case CLS.ramp: set(j, rampColor(x, y, j, sampleZones[zoneOf[j]])); break;
        default: break;
      }
    }
  }
  // 5-1) 잔디광장 X자 판석 돌길: 길 방향으로 나란한 돌 두 줄(크기 · 간격 일정, 줄끼리 반 칸 엇갈림). 잔디 위에만 놓입니다.
  const pathMask = new Uint8Array(n); // 돌길이 지나는 자리(돌 사이 틈 포함) — 나무 · 가로등이 피함
  {
    const X = LAWN_X_M;
    const lines = [[[X.e0, X.n1], [X.e1, X.n0]], [[X.e1, X.n1], [X.e0, X.n0]]].map(([p, q]) => {
      const a = toWorld(p), b = toWorld(q), len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return { a, ux: (b[0] - a[0]) / len, uy: (b[1] - a[1]) / len, len };
    });
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const j = at(x, y);
        if (keepOld[j] || (cls[j] !== CLS.lawn && cls[j] !== CLS.grove)) continue;
        for (let k = 0; k < lines.length; k++) {
          const L = lines[k];
          const dx = x + 0.5 - L.a[0], dy = y + 0.5 - L.a[1];
          const along = dx * L.ux + dy * L.uy, across = dy * L.ux - dx * L.uy;
          if (along < 0 || along > L.len || Math.abs(across) >= STONE_PATH_W / 2) continue;
          pathMask[j] = 1;
          const row = across < 0 ? 0 : 1;
          const tt = Math.floor(across + STONE_PATH_W / 2) % 6; // 0~4 돌, 5 틈
          const ss = Math.floor(along + row * 3.5);
          const cell = Math.floor(ss / STONE_LEN), sl = ss % STONE_LEN; // 0~5 돌, 6 틈
          if (tt === 5 || sl === STONE_LEN - 1) break;
          const r = hash(cell * 5 + k * 31 + 3, row * 7 + 11);
          if ((sl === 0 || sl === STONE_LEN - 2) && (tt === 0 || tt === 4) && r > 0.3) break; // 모서리를 깎아 돌 모양으로
          set(j, r > 0.75 ? C.stoneLight : r < 0.3 ? C.stoneDark : C.stone);
          break;
        }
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
  for (const [x, y] of curbs) if (GREEN.has(clsAt(x, y + 1)) && mask[at(x, y + 1)]) set(at(x, y + 1), C.curbFace);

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
      if (!inRect[j] || keepOld[j] || zoneOf[j] >= 0 || !OPEN_GROUND.has(cls[j])) continue;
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

  // 8) 도서관(B방식): 지붕 = 바닥 모양을 위로 WALL_B_PX 올린 것과 바닥 모양이 겹치는 부분, 벽 = 나머지(화면 아래쪽 면).
  //    벽은 위에서 아래로 처마 → 들어간 최상층 → 유리 커튼월 3개 층 → 테라스 난간 → 앞으로 나온 받침층(2개 층) → 받침. v = 바닥에서 위로 몇 px.
  const V = (() => {
    const podium0 = LIB.plinth, terrace0 = podium0 + LIB.podium, body0 = terrace0 + LIB.terrace;
    const top0 = body0 + LIB.floors * LIB.floor, shade = top0 + LIB.top, eave0 = shade + 1;
    return { podium0, terrace0, body0, top0, shade, eave0 };
  })();
  for (const b of BUILDINGS.filter((q) => S.buildings.includes(q.id))) {
    const id = BUILDING_BASE + b.index;
    const same = (x, y) => x >= 0 && y >= 0 && x < W && y < H && mat[y * W + x] === id;
    const roofAt = (x, y) => same(x, y) && same(x, y + WALL_B_PX);
    const poly = b.polysPx[0];
    const low = poly.reduce((p, q) => (q[1] > p[1] ? q : p)); // 화면 맨 아래 꼭짓점: 여기서 넓은 면(오른쪽)과 좁은 면(왼쪽)이 갈림
    const cornerX = Math.round(low[0]);
    const wideWall = (x, v) => {
      const u = x - cornerX; // 모서리에서 오른쪽으로 몇 px
      if (v < V.podium0) return C.plinth;
      if (v >= V.eave0) return v === WALL_B_PX - 1 ? C.eave : C.eaveFace;
      if (v === V.shade) return C.eaveShade;
      // 모서리 쪽 끝: 회색 석재 세로 덩어리(계단 코어)
      if (u <= LIB.core) {
        if (u === LIB.core) return C.coreShade;
        if (v === V.shade - 1) return C.eave;
        const k = v - V.podium0;
        if ((u === 4 || u === 5) && v >= V.body0 + 4 && v < V.top0 + 3) return C.recess; // 코어의 세로로 긴 어두운 틈(사진의 계단실 창)
        return k % 9 === 8 || (u === 7 && Math.floor(k / 9) % 2 === 1) ? C.coreShade : C.core;
      }
      const gap = u <= LIB.core + LIB.gap;
      if (v < V.terrace0) {
        // 받침층(포디움): 더 진한 청록 유리, 멀리온 간격은 넓게
        if (v === V.terrace0 - 1) return C.podiumCap;
        if (u % 10 === 0 || v - V.podium0 === 8) return C.podiumLine;
        return hash(Math.floor(u / 10), Math.floor((v - V.podium0) / 8) + 40) > 0.62 ? C.podiumLight : (u + v) % 10 === 9 ? C.podiumDark : C.podium;
      }
      if (v < V.body0) return v === V.body0 - 1 ? (u % 4 === 0 ? C.eave : C.rail) : C.terrace; // 받침층 윗면(테라스) + 가는 난간선
      if (gap) {
        // 석재 코어와 유리 몸통 사이: 어두운 틈 + 사선 지지대
        const k = v - V.body0, g = u - LIB.core - 1;
        if (k < 12 && g === Math.floor(k / 2)) return C.brace; // 사선 한 줄(두 줄이면 흰 X자로 보임)
        return C.recess;
      }
      if (v >= V.top0) {
        // 안쪽으로 들어간 최상층: 어두운 유리 + 흰 기둥
        return u % 15 <= 1 ? C.eaveFace : v === V.top0 ? C.glassBand : v >= V.shade - 2 ? C.recess : C.topGlass;
      }
      // 몸통: 전면 유리 커튼월
      const k = v - V.body0, fv = k % LIB.floor, floor = Math.floor(k / LIB.floor);
      if (fv === LIB.floor - 1) return C.glassBand;
      const vent = (fv === 2 || fv === 3) && ((floor === 2 && ((u >= 58 && u <= 69) || (u >= 104 && u <= 115))) || (floor === 1 && u >= 82 && u <= 93));
      if (vent) return C.recess; // 가로로 긴 어두운 환기창
      if (u % 5 === 0) return C.mullion;
      const s = u - k * 1.3;
      if ((s >= 44 && s < 46) || (s >= 86 && s < 88) || (s >= 124 && s < 125.4)) return C.glassShine; // 가는 대각선 반사
      // 위층일수록 밝게(하늘색 3단계): 아래층은 어두운 유리 바탕, 맨 위층은 밝은 칸이 많음
      const base = floor === 0 ? C.glassDark : C.glass;
      if (fv === LIB.floor - 2) return floor === 0 ? C.topGlass : C.glassDark;
      return hash(Math.floor(u / 5), floor + 7) > (floor === 2 ? 0.5 : 0.85) ? C.glassLight : base;
    };
    const narrowWall = (x, v) => {
      const xw = (cornerX - x) % 8;
      if (v < V.podium0) return C.plinth;
      if (v >= V.eave0) return v === WALL_B_PX - 1 ? C.eave : C.eaveFace;
      if (v === V.shade) return C.eaveShade;
      if (v >= V.top0 + 1 && v <= V.shade - 2) return xw === 0 ? C.wallWhite : C.topGlass; // 처마 밑 가로 띠창
      const k = v - 8;
      const win = (xw === 3 || xw === 4) && k >= 0 && v < V.top0 - 2 && k % LIB.floor < LIB.floor - 1;
      if (win) return k % LIB.floor === LIB.floor - 2 ? C.glassLight : C.glassDark; // 세로로 긴 창 줄
      return xw === 0 || v === V.top0 ? C.wallShade : C.wallWhite;
    };
    // 지붕 위 작은 태양광 판 · 설비 상자(지붕 면의 미터 좌표)
    const PANELS = [[-6, 1, -164, -160], [4, 11, -164, -160], [14, 21, -164, -160], [24, 31, -164, -160]];
    const UNITS = [[30, 36, -177, -172], [4, 9, -184, -180]];
    const inBox = (E, N, [e0, e1, n0, n1]) => E >= e0 && E < e1 && N >= n0 && N < n1;
    const eaves = []; // 처마 픽셀 [x, y, 색] — 벽 양 끝에서 2px 바깥으로 내밀 때 씀
    for (let y = Math.floor(b.box.y0) - 1; y <= b.box.y1 + 1; y++) {
      for (let x = Math.floor(b.box.x0) - 1; x <= b.box.x1 + 1; x++) {
        if (!same(x, y) || !ok(x, y) || !inRect[at(x, y)]) continue;
        const j = at(x, y);
        if (!same(x - 1, y) || !same(x + 1, y) || !same(x, y - 1) || !same(x, y + 1)) { set(j, C.outline); continue; }
        if (roofAt(x, y)) {
          // 지붕(위에서 본 면): 밝은 회색 평지붕. 벽과 만나는 아래쪽 2px는 처마 윗면, 그 밖의 둘레는 테두리 1px + 난간 + 안쪽 그늘 1px
          if (!roofAt(x, y + 1) || !roofAt(x, y + 2)) { set(j, C.eave); continue; }
          const ring = (r) => [[r, 0], [-r, 0], [0, r], [0, -r]].every(([dx, dy]) => roofAt(x + dx, y + dy));
          if (!ring(1)) { set(j, C.roofEdge); continue; }
          if (!ring(3)) { set(j, C.roofRim); continue; }
          if (!ring(4)) { set(j, C.roofShade); continue; }
          const [E, N] = toMeters(x + 0.5, y + 0.5);
          const panel = PANELS.find((p) => inBox(E, N, p));
          if (panel) {
            const edge = !inBox(E + 0.3, N, panel) || !inBox(E - 0.3, N, panel) || !inBox(E, N + 0.3, panel) || !inBox(E, N - 0.3, panel);
            set(j, edge || Math.abs(E - (panel[0] + panel[1]) / 2) < 0.14 ? C.solarLine : C.solar);
            continue;
          }
          const unit = UNITS.find((p) => inBox(E, N, p));
          if (unit) { set(j, !inBox(E + 0.3, N - 0.3, unit) ? C.roofEdge : C.unit); continue; }
          set(j, hash(x, y) < 0.05 ? C.roofSpeck : C.roofBase);
          continue;
        }
        // 벽: v = 바닥에서 위로 몇 px
        let v = 0;
        while (v < WALL_B_PX && same(x, y + v + 1)) v++;
        const c = x === cornerX ? (v >= V.eave0 ? C.eaveFace : C.coreShade) : x > cornerX ? wideWall(x, v) : narrowWall(x, v);
        set(j, c);
        if (v >= V.eave0) eaves.push([x, y, c]);
      }
    }
    // 처마는 벽보다 2px 바깥으로: 벽 끝(건물 윤곽 1px)과 그 밖 땅 2px를 처마 색으로
    for (const [x, y, c] of eaves) {
      for (const dir of [-1, 1]) {
        if (same(x + dir, y) && same(x + 2 * dir, y)) continue;
        for (let k = 1, outside = 0; k <= 4 && outside < 2; k++) {
          const px = x + dir * k;
          if (!ok(px, y) || !inRect[at(px, y)]) break;
          if (same(px, y)) { set(at(px, y), c); continue; }
          if (!mask[at(px, y)] || keepOld[at(px, y)] || cls[at(px, y)] === CLS.none) break;
          set(at(px, y), c);
          outside += 1;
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
    // 정문: 문 자리 · 판정은 그대로(campusV2.js doorOf). 실제 정문이 화면에서 지붕 뒤쪽 면이라, 그 자리 지붕 가장자리에 걸친
    // 회색 처마(가로 12px) + 그 아래 진한 유리문 덩어리 + 문 앞 밝은 포장 3px을 그려 입구로 읽히게 합니다(그림만).
    const d = doorOf(b);
    if (d) {
      const out = d.face === "left" ? -1 : 1; // 건물 바깥쪽의 화면 방향(위 · 아래 면 문은 오른쪽으로 내밂)
      const paint = (x, y, c) => {
        if (!ok(x, y) || !inRect[at(x, y)]) return;
        if (same(x, y) || (mask[at(x, y)] && !keepOld[at(x, y)] && cls[at(x, y)] !== CLS.none)) set(at(x, y), c);
      };
      // 문 앞 포장(건물 밖 3px): 밝은 화강석 판
      for (let k = 4; k <= 6; k++) for (let y = d.y - 5; y <= d.y + 4; y++) { const x = d.x + out * k; if (!same(x, y)) paint(x, y, (y - d.y + 5) % 5 === 4 ? C.graniteMid : C.graniteLight); }
      for (let k = -8; k <= 3; k++) {
        const x = d.x + out * k;
        // 처마: 윗면(밝은 회색) 2px + 앞면(회색) 1px + 그늘 1px
        paint(x, d.y - 10, C.canopyTop);
        paint(x, d.y - 9, C.canopyTop);
        paint(x, d.y - 8, C.canopyFace);
        if (k === -8 || k === 3) { paint(x, d.y - 7, C.canopyFace); continue; }
        paint(x, d.y - 7, C.recess);
        // 유리문 덩어리: 진한 유리 + 가운데 가는 문틈, 흰 테두리는 쓰지 않음(일시정지 버튼처럼 보이지 않게)
        for (let y = d.y - 6; y <= d.y + 3; y++) paint(x, y, k === -7 || k === 2 ? C.plinth : k === -3 || k === -2 ? C.doorGap : y === d.y - 6 ? C.topGlass : C.doorGlass);
        paint(x, d.y + 4, C.plinth);
      }
      for (let k = -7; k <= 6; k++) {
        const x = d.x + out * k, y = d.y + 5;
        if (ok(x, y) && !same(x, y)) darken(at(x, y), 0.82);
      }
    }
  }

  // 9) 소품 · 나무(걷기에 영향 없음, 바닥 그림에 같이 굽습니다)
  const canDraw = (x, y) => ok(x, y) && mask[at(x, y)] && !keepOld[at(x, y)] && cls[at(x, y)] !== CLS.building && cls[at(x, y)] !== CLS.none;
  const dot = (x, y, c) => { if (canDraw(x, y)) set(at(x, y), c); };
  const footOn = (cx, cy, R, allowed) => {
    for (let dy = -R - 1; dy <= R + 3; dy++) for (let dx = -R - 1; dx <= R + 1; dx++) {
      const x = Math.round(cx + dx), y = Math.round(cy + dy);
      if (!ok(x, y) || keepOld[at(x, y)] || !mask[at(x, y)] || !allowed.has(cls[at(x, y)]) || pathMask[at(x, y)]) return false;
    }
    return true;
  };
  // 돌길에 걸리는 나무 · 가로등은 1~2m(4~8px) 비켜 세웁니다. 비킬 자리가 없으면 그리지 않습니다.
  const SHIFTS = [[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5], [8, 0], [-8, 0], [0, 8], [0, -8], [6, 6], [-6, 6], [6, -6], [-6, -6]];
  const settle = (cx, cy, R, allowed) => {
    for (const [dx, dy] of SHIFTS) if (footOn(cx + dx, cy + dy, R, allowed)) return [cx + dx, cy + dy];
    return null;
  };
  const touchesPath = ({ cx, cy, R }) => {
    for (let dy = -R - 1; dy <= R + 3; dy++) for (let dx = -R - 1; dx <= R + 1; dx++) {
      const x = Math.round(cx + dx), y = Math.round(cy + dy);
      if (ok(x, y) && pathMask[at(x, y)]) return true;
    }
    return false;
  };
  for (let i = treesB.length - 1; i >= 0; i--) {
    if (!touchesPath(treesB[i])) continue;
    const moved = settle(treesB[i].cx, treesB[i].cy, treesB[i].R, new Set([CLS.lawn, CLS.grove]));
    if (moved) { treesB[i].cx = moved[0]; treesB[i].cy = moved[1]; } else treesB.splice(i, 1);
  }
  // 잔디광장의 어린 나무(잔디 위에 온전히 설 때만)
  for (const [E, N, r] of YOUNG_TREES) {
    const spot = settle(...toWorld([E, N]), r * PX_PER_M, new Set([CLS.lawn]));
    if (spot) treesB.push({ cx: spot[0], cy: spot[1], R: r * PX_PER_M });
  }
  // 나무 사이 산책 숲 · 빽빽한 숲: 6.5m 간격으로 띄운 나무(자리 · 크기는 고정 해시). 빽빽한 숲도 울창하게 채우지 않고
  // 짙은 잔디 바닥 + 조금 큰 나무 + 그림자만 둡니다(예전의 절반 이하). 걷기 판정(막힌 칸)은 그대로입니다.
  for (let N = S.n1; N > S.n0; N -= 6.5) {
    for (let E = S.e0; E < S.e1; E += 6.5) {
      const gi = Math.round(E * 2), gj = Math.round(N * 2);
      const p = [E + 1.5 + hash(gi, gj) * 3.5, N - 1.5 - hash(gi + 7, gj + 3) * 3.5];
      const [px, py] = toWorld(p);
      const dense = clsAt(Math.round(px), Math.round(py)) === CLS.forest;
      const R = ((dense ? 2 : 1.5) + hash(gi + 1, gj + 9) * 0.6) * PX_PER_M;
      const spot = settle(px, py, R, dense ? new Set([CLS.forest, CLS.grove]) : new Set([CLS.grove]));
      if (!spot) continue;
      const [cx, cy] = spot;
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
    const spot = settle(...toWorld(p).map(Math.round).map((v, k) => v - k * 4), 5, new Set([...OPEN_GROUND]));
    if (!spot) continue;
    const [fx, fy] = [spot[0], spot[1] + 4];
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
