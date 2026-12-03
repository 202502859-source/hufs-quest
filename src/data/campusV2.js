import { AREAS, AREAS_B, BUILDINGS_M, CYBER_BACK_PX, DECK_STEPS_M, FACULTY_WALK_PX, LIB_BACK_PX, DOOR_OVERRIDES, DOOR_OVERRIDES_B, HISTORY_FOUNTAIN_M, HISTORY_LABEL_M, GATE_PILLARS_M, MINERVA_ENTRANCE_M, OPEN_SPACES_M, PASSAGES_M, ROTATION_DEG, SPAWN_M, TREES } from "./campusV2Data.js";
import { buildingInfo } from "./buildingInfo.js";

/*
 * 캠퍼스 맵 v2(기본). 미터 좌표 다각형(campusV2Data.js)을 ROTATION_DEG만큼 돌려
 * 1m = 4px 픽셀 격자에 직접 채웁니다(안티앨리어싱 없음 → 곧은 픽셀 선).
 * - 그림: 재질 격자(mat)를 src/gfx/campusV2Texture.js가 색으로 칠해 2×2 조각 텍스처로 만듭니다.
 * - 걷기: 같은 재질 격자에서 1m 칸마다 가운데 점을 읽어 판정 격자(walk)를 만듭니다.
 * - 이동: 캐릭터 발 상자(10×7px)가 막힌 칸에 닿지 않게 moveFeet로 움직입니다(벽을 따라 미끄러짐).
 * 브라우저 API를 쓰지 않아 테스트(node)에서도 그대로 돌립니다.
 */
export { ROTATION_DEG };
export const PX_PER_M = 4;
export const CELL_PX = 4; // 판정 격자 한 칸(1m)

const ANGLE = ((90 - ROTATION_DEG) * Math.PI) / 180;
const SIN = Math.sin(ANGLE);
const COS = Math.cos(ANGLE);
// 미터(E, N) → 화면 미터(오른쪽 +, 아래 +)
export const toScreenM = ([E, N]) => [E * SIN + N * COS, E * COS - N * SIN];

// 그릴 범위: 모든 다각형을 감싸는 사각형 + 여유 4m
// (건물은 예전 그림 윤곽만 셉니다 — 새 그림체 전용 윤곽("b")은 이 범위 안에 있어야 하고, 그래야 두 그림체의 맵 크기가 같습니다)
const allPts = [...AREAS.flatMap(([, p]) => p), ...BUILDINGS_M.flatMap((b) => b.polys.flat()), ...TREES.map(([E, N]) => [E, N])].map(toScreenM);
const PAD = 4;
const MIN_X = Math.min(...allPts.map((p) => p[0])) - PAD;
const MIN_Y = Math.min(...allPts.map((p) => p[1])) - PAD;
export const WORLD_W = Math.ceil((Math.max(...allPts.map((p) => p[0])) + PAD - MIN_X) * PX_PER_M / CELL_PX) * CELL_PX;
export const WORLD_H = Math.ceil((Math.max(...allPts.map((p) => p[1])) + PAD - MIN_Y) * PX_PER_M / CELL_PX) * CELL_PX;
export const GRID_W = WORLD_W / CELL_PX;
export const GRID_H = WORLD_H / CELL_PX;

// 미터(E, N) → 월드 픽셀(텍스처 좌표)
export function toWorld(p) {
  const [sx, sy] = toScreenM(p);
  return [(sx - MIN_X) * PX_PER_M, (sy - MIN_Y) * PX_PER_M];
}

export const MAT = {
  outside: 0, outerRoad: 1, road: 2, pave: 3, dirt: 4, lawn: 5, grove: 6, forest: 7, parking: 8,
  field: 9, track: 10, line: 11, court: 12, water: 13, skylight: 14, steps: 15, crosswalk: 16,
};
export const BUILDING_BASE = 32;
// 기본은 걸을 수 있음. 캠퍼스 밖 · 바깥 도로 · 빽빽한 숲 · 물 · 건물만 막습니다.
const BLOCKED = new Set([MAT.outside, MAT.outerRoad, MAT.forest, MAT.water, MAT.skylight]);
export const isBlockedMat = (m) => m >= BUILDING_BASE || BLOCKED.has(m);

// 다각형 채우기(픽셀 가운데가 안에 있으면 칠함). pts는 월드 픽셀.
export function fillPolygon(buf, W, H, pts, value) {
  const ys = pts.map((p) => p[1]);
  const j0 = Math.max(0, Math.ceil(Math.min(...ys) - 0.5));
  const j1 = Math.min(H - 1, Math.floor(Math.max(...ys) - 0.5));
  const xs = [];
  for (let j = j0; j <= j1; j++) {
    const yc = j + 0.5;
    xs.length = 0;
    for (let k = 0; k < pts.length; k++) {
      const [x0, y0] = pts[k];
      const [x1, y1] = pts[(k + 1) % pts.length];
      if ((y0 <= yc && y1 > yc) || (y1 <= yc && y0 > yc)) xs.push(x0 + ((yc - y0) * (x1 - x0)) / (y1 - y0));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const i0 = Math.max(0, Math.ceil(xs[k] - 0.5));
      const i1 = Math.min(W - 1, Math.floor(xs[k + 1] - 0.5));
      buf.fill(value, j * W + i0, j * W + i1 + 1);
    }
  }
}

export function pointInPolygon([x, y], pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function distToPolygon(p, pts) {
  if (pointInPolygon(p, pts)) return 0;
  let best = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[(i + 1) % pts.length];
    const t = Math.max(0, Math.min(1, ((p[0] - ax) * (bx - ax) + (p[1] - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
    best = Math.min(best, Math.hypot(p[0] - (ax + t * (bx - ax)), p[1] - (ay + t * (by - ay))));
  }
  return best;
}

const bboxOf = (polys) => {
  const pts = polys.flat();
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
};
const polyArea = (pts) => Math.abs(pts.reduce((s, [x, y], i) => { const [x2, y2] = pts[(i + 1) % pts.length]; return s + x * y2 - x2 * y; }, 0)) / 2;
const centroid = (pts) => [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];

// 전체 지도 이름표가 이웃과 겹치는 곳만 mapLabelOffset(월드 px)으로 옮깁니다.
const offset = ([x, y], o) => (o ? [x + o[0], y + o[1]] : [x, y]);
// 이름은 buildingInfo.js에서. 거기에 없는 건물(예전 그림에만 남은 출판부)은 맵 데이터에 적어 둔 이름을 씁니다.
const named = (id, own = {}) => {
  if (own.name) return { name: own.name, mapName: own.mapName, nameEn: own.nameEn ?? null };
  const { name, mapName, nameEn } = buildingInfo(id);
  return { name, mapName, nameEn };
};
// 그림체별 건물 모양: 새 그림체("b")는 campusV2Data.js의 "b" 칸으로 덮어씁니다(국제관 · 대학원 각도, 출판부 칸 = 신관). 목록의 순서 · 개수는 같습니다.
const shapeOf = (raw, variant) => {
  if (variant !== "b" || !raw.b) return raw;
  const { b, name, mapName, nameEn, ...rest } = raw;
  return { ...rest, ...b };
};

// (BUILDINGS를 만들 때 쓰려고 MAP_VARIANT와 같은 값을 여기서 먼저 계산합니다)
// ★ 기본 전환 스위치(한 곳): 주소 문자열 → "b"(새 그림체) | "default"(예전 그림). 그림을 고르는 쪽(src/gfx의 readMapStyle)도 이 함수를 씁니다.
//   12/2 기본 전환 준비: 주소에 아무것도 없으면 새 그림체("b")입니다. 예전 그림 · 예전 걷기 판정은 ?mapStyle=classic 으로 봅니다(?mapStyle=b 도 그대로 새 그림체).
//   되돌리려면 이 한 줄만 예전 식(=== "b" ? "b" : "default")으로 바꾸면 그림 · 걷기 판정 · 이름표 자리가 함께 돌아갑니다(docs/GRAPHICS.md 14-8 기본 전환 체크리스트).
//   ("default"는 코드 안에서 예전 그림을 가리키는 이름으로 그대로 둡니다 — walkGridOf("default") 등. ?map=v1 은 이것과 별개인 옛 맵 전체 되돌리기입니다)
export const mapVariantOf = (search = "") => (new URLSearchParams(search).get("mapStyle") === "classic" ? "default" : "b");
const MAP_VARIANT_EARLY = mapVariantOf(typeof location !== "undefined" ? location.search : "");
export const BUILDINGS = BUILDINGS_M.map((raw, index) => {
  const b = shapeOf(raw, MAP_VARIANT_EARLY);
  const polysPx = b.polys.map((p) => p.map(toWorld));
  const areaPolys = (b.footprint ? [b.footprint] : b.polys).map((p) => p.map(toWorld));
  const box = bboxOf(polysPx);
  const largest = areaPolys.reduce((p, q) => (polyArea(q) > polyArea(p) ? q : p));
  const built = {
    ...b, ...named(b.id, b), index, kind: "building", polysPx, areaPolys, box,
    tag: { x: (box.x0 + box.x1) / 2, y: box.y0 + 10 },
    mapLabel: offset(centroid(largest), b.mapLabelOffset),
  };
  if (MAP_VARIANT_EARLY === "b" && b.id === "minerva") {
    // 새 그림체: "Minerva Complex" 이름표 · 시설 안내문 팻말 · 미니맵 이름표를 역사관 밑 실제 입구 앞(꺼진 마당 바닥, 유리문 앞)으로(12/1 종헌).
    // 이름표가 내려간 바닥 위라면 그 깊이만큼 내립니다. 팻말 자리는 4px 격자점에 맞춥니다.
    const M = MINERVA_ENTRANCE_M;
    const snap = (v) => Math.round((v - 2) / CELL_PX) * CELL_PX + 2;
    const [gx, gy] = toWorld(M.guide);
    built.labelAt = { x: M.labelPx[0], y: M.labelPx[1], scale: M.labelScale, maxW: M.labelMaxW }; // 역사기념관 지붕 그림 안(아래쪽)
    built.guideAt = { x: snap(gx), y: snap(gy) };
    built.mapLabel = toWorld(M.mapLabel);
  }
  if (MAP_VARIANT_EARLY === "b" && b.id === "history") {
    // 새 그림체: 역사기념관 이름표를 지붕 위쪽 가운데로(12/1 종헌) — 벽의 금색 글자 · 미네르바 입구를 가리지 않게
    built.labelAt = { x: HISTORY_LABEL_M.px[0], y: HISTORY_LABEL_M.px[1], scale: 1, maxW: HISTORY_LABEL_M.maxW };
  }
  if (MAP_VARIANT_EARLY === "b" && b.id === "newhall") {
    // 새 그림체: 신관은 높은 벽 그림(별도 이미지)이 건물 자리를 통째로 덮어 지붕 위 자리가 없습니다 → 이름표를 앞면 벽(무늬 층 높이)에 붙입니다.
    // depth: 벽 그림(깊이 = 밑변 y) 바로 위. 건물 뒤에 선 캐릭터는 원래 가려지고, 앞에 선 캐릭터는 이름표보다 앞입니다.
    built.labelAt = { x: Math.round((box.x0 + box.x1) / 2), y: Math.round(box.y1) - 42, scale: 1, maxW: 68, depth: Math.ceil(box.y1) + 1 };
  }
  return built;
});
export const OPEN_SPACES = OPEN_SPACES_M.map((s) => {
  const poly = s.poly.map(toWorld);
  const c = centroid(poly);
  // tagM(미터)이 있으면 맵 위 이름표를 그 자리에, 없으면 공간 가운데(정문 광장: 현수막 · 시작 캐릭터 · 정문안내실 간판을 피한 자리)
  const tag = s.tagM ? toWorld(s.tagM) : c;
  // tagFallbackM: 기본 자리 근처에 빈자리가 없을 때 쓰는 두 번째 자리(정문: 정문 아래 진입로, 12/3 — buildingLabels.js placeOpenLabel fallback)
  const fallback = s.tagFallbackM ? toWorld(s.tagFallbackM) : null;
  return { ...s, ...named(s.id), kind: "open", areaPolys: [poly], tag: { x: tag[0], y: tag[1] }, tagFallback: fallback && { x: fallback[0], y: fallback[1] }, mapLabel: offset(c, s.mapLabelOffset) };
});

// ── 재질 격자(텍스처 해상도) ──────────────────────────────
// 재질 격자는 그림체마다 하나씩(건물 윤곽이 다름). rasterize() = 지금 화면의 그림체, rasterOf("default") = 예전 그림(걷기 판정 walkGridOf("default")의 바탕)
const rasters = new Map();
export function rasterOf(variant = "default") {
  const key = variant === "b" ? "b" : "default";
  if (rasters.has(key)) return rasters.get(key);
  const mat = new Uint8Array(WORLD_W * WORLD_H); // 0 = 캠퍼스 밖
  for (const [kind, poly] of AREAS) fillPolygon(mat, WORLD_W, WORLD_H, poly.map(toWorld), MAT[kind]);
  if (key === "b") for (const [kind, poly] of AREAS_B) fillPolygon(mat, WORLD_W, WORLD_H, poly.map(toWorld), MAT[kind]);
  BUILDINGS_M.forEach((raw, index) => shapeOf(raw, key).polys.forEach((p) => fillPolygon(mat, WORLD_W, WORLD_H, p.map(toWorld), BUILDING_BASE + index)));
  const r = { W: WORLD_W, H: WORLD_H, mat };
  rasters.set(key, r);
  return r;
}
export const rasterize = () => rasterOf(MAP_VARIANT_EARLY);
export const matAt = (x, y) => {
  const { mat } = rasterize();
  const i = Math.floor(x);
  const j = Math.floor(y);
  return i < 0 || j < 0 || i >= WORLD_W || j >= WORLD_H ? MAT.outside : mat[j * WORLD_W + i];
};

// ── 지형 변형(새 그림체 전용) ─────────────────────────
// 주소에 ?mapStyle=b 가 있을 때만 "b" — 본관 앞 데크 계단을 걸을 수 있게 열고, 역사관 앞 미네르바 입구의 유리벽 · 옆벽 · 화단을 막고,
// "Minerva Complex" 이름표 · 안내 자리를 입구 앞으로 옮깁니다(12/1 종헌 승인). 기본 그림(?mapStyle 없음)은 판정 · 자리 모두 전과 같습니다.
export const MAP_VARIANT = MAP_VARIANT_EARLY;
// 새 그림체에서 그림이 크게 바뀐 자리(데크 계단 · 미네르바 입구 계단 · 마당 · 옆벽 · 화단): 퀴즈 상자를 두지 않습니다
export function inTerrainB(x, y) {
  const [E, N] = toMetersM(x, y);
  const D = DECK_STEPS_M, M = MINERVA_ENTRANCE_M, F = HISTORY_FOUNTAIN_M;
  const dE = E - M.center[0], dN = N - M.center[1];
  const nearFan = E >= M.wallE - 1 && Math.hypot(dE, dN) <= M.outerR + 1.5 && Math.abs(Math.atan2(dN, dE)) <= ((M.half + 8) * Math.PI) / 180;
  return inRectM(D, E, N) || nearFan || (E >= M.planter.e0 - 1 && E < M.planter.e1 + 1 && N >= M.planter.n0 - 1 && N < M.planter.n1 + 1) || (E >= F.e0 - 1 && E < F.e1 + 1 && N >= F.n0 - 1 && N < F.n1 + 1);
}
// 월드 픽셀 → 미터(E, N). toWorld의 역변환
export function toMetersM(x, y) {
  const sx = x / PX_PER_M + MIN_X, sy = y / PX_PER_M + MIN_Y;
  return [sx * SIN + sy * COS, sx * COS - sy * SIN];
}
const inRectM = (r, E, N) => E >= r.e0 && E < r.e1 && N >= r.n0 && N < r.n1;
// 미네르바 입구(부채꼴 계단 + 꺼진 마당) 안의 한 점: null(밖) 또는 { depth(바닥이 내려간 px), step(0 = 마당, 1 = 맨 윗단 ~ steps), f(단 안에서 바깥 0 → 안쪽 1), r }
export function minervaPitM(E, N) {
  const M = MINERVA_ENTRANCE_M;
  if (E < M.wallE) return null;
  const dE = E - M.center[0], dN = N - M.center[1];
  const r = Math.hypot(dE, dN);
  if (r > M.outerR || Math.abs(Math.atan2(dN, dE)) > (M.half * Math.PI) / 180) return null;
  if (r <= M.courtR) return { depth: M.depthPx, step: 0, f: 0, r };
  const run = (M.outerR - M.courtR) / M.steps;
  const k = Math.min(M.steps, Math.floor((M.outerR - r) / run) + 1);
  return { depth: Math.round((M.depthPx * k) / M.steps), step: k, f: (M.outerR - r) / run - (k - 1), r };
}
// 부채꼴 양옆의 옆벽(부채꼴 바로 바깥, 폭 wall m)
export function minervaSideWallM(E, N) {
  const M = MINERVA_ENTRANCE_M;
  if (E < M.wallE) return false;
  const dE = E - M.center[0], dN = N - M.center[1];
  const r = Math.hypot(dE, dN);
  if (r > M.outerR) return false;
  const a = Math.abs(Math.atan2(dN, dE)), h = (M.half * Math.PI) / 180;
  return a > h && r * Math.sin(a - h) <= M.wall && a - h < Math.PI / 2;
}
// 새 그림체에서 판정이 바뀌는 칸: 칸 가운데(미터)가 어디에 드는지. "open" = 걸을 수 있게, "block" = 막음, null = 그대로
export function terrainChangeB(E, N) {
  const D = DECK_STEPS_M, M = MINERVA_ENTRANCE_M, F = HISTORY_FOUNTAIN_M;
  if (inRectM(D, E, N)) return N < D.n0 + D.wallS || inRectM(D.block, E, N) ? null : "open";
  if (inRectM(F, E, N)) return "block"; // 역사관 남쪽 분수 수반(물)
  if (inRectM(M.planter, E, N)) return "block";
  if (minervaSideWallM(E, N)) return "block"; // 부채꼴 계단 · 마당 양옆 옆벽
  if (minervaPitM(E, N) && E < M.wallE + M.glassDepth) return "block"; // 마당 안쪽 끝의 유리벽 · 유리문 줄
  return null;
}
// 사이버관 뒤편(12차, 새 그림체 전용, 월드 px): 막는 자리 = 캔틸레버 아래 유리 로비 띠. 계단의 화단 상자 2개는 14차(12/1 종헌)부터 그림만 — 걸어서 통과
const inRectPx = (r, x, y) => x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1;
export const cyberBackBlockPx = (x, y) => inRectPx(CYBER_BACK_PX.lobby, x, y);

// ── 도서관 ~ 교수연구동 사이 길(14차, LIB_BACK_PX) ─────────────
// 빵명장 자리 계산: 교수연구동 동쪽 면의 선(along) 기준 (t, d) → 월드 px. d의 +쪽은 건물 바깥(찻길 쪽)
const breadAxes = (() => {
  const [[ax, ay], [bx, by]] = FACULTY_WALK_PX.along;
  const len = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / len, uy = (by - ay) / len;
  return { ax, ay, len, ux, uy, nx: uy, ny: -ux };
})();
export const breadPt = (t, d) => [breadAxes.ax + breadAxes.ux * breadAxes.len * t + breadAxes.nx * d, breadAxes.ay + breadAxes.uy * breadAxes.len * t + breadAxes.ny * d];
const breadTD = (x, y) => { const dx = x - breadAxes.ax, dy = y - breadAxes.ay; return [(dx * breadAxes.ux + dy * breadAxes.uy) / breadAxes.len, dx * breadAxes.nx + dy * breadAxes.ny]; };
const inTD = (r, t, d) => t >= r.t0 && t < r.t1 && d >= r.d0 && d < r.d1;
// 15차: 빵명장 새 자리 · 보도로 바꾸는 찻길 구간의 기준 = 찻길 중심선(LIB_BACK_PX.plaza.axis). (s, d) px ↔ 월드 px
const plazaAxes = (() => {
  const [[ax, ay], [bx, by]] = LIB_BACK_PX.plaza.axis;
  const len = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / len, uy = (by - ay) / len;
  return { ax, ay, ux, uy, nx: uy, ny: -ux };
})();
export const breadSitePt = (s, d) => [plazaAxes.ax + plazaAxes.ux * s + plazaAxes.nx * d, plazaAxes.ay + plazaAxes.uy * s + plazaAxes.ny * d];
const plazaSD = (x, y) => { const dx = x - plazaAxes.ax, dy = y - plazaAxes.ay; return [dx * plazaAxes.ux + dy * plazaAxes.uy, dx * plazaAxes.nx + dy * plazaAxes.ny]; };
const inSD = (r, s, d) => s >= r.s0 && s < r.s1 && d >= r.d0 && d < r.d1;
// 보도로 바꾸는 찻길 픽셀인지(찻길 재질이면서 plaza 구간 안)
const plazaRoadPx = (x, y) => {
  if (matAt(x, y) !== MAT.outerRoad) return false;
  const P = LIB_BACK_PX.plaza, [s, d] = plazaSD(Math.floor(x) + 0.5, Math.floor(y) + 0.5);
  return s >= P.s0 && s < P.s1 && Math.abs(d) <= P.half;
};
// 16차: 빵명장 남쪽 ~ 횡단보도 사이의 찻길(보도로 바뀜). 양옆 화단 규칙에서는 계속 찻길로 칩니다
const laneRoadPx = (x, y) => {
  if (matAt(x, y) !== MAT.outerRoad) return false;
  const P = LIB_BACK_PX.plaza, [[ax, ay], [bx, by]] = P.lane.endLine, px = Math.floor(x) + 0.5, py = Math.floor(y) + 0.5;
  const [s, d] = plazaSD(px, py);
  return s >= P.lane.s0 && Math.abs(d) <= P.half && (bx - ax) * (py - ay) - (by - ay) * (px - ax) < 0;
};
// 빵명장 주변의 한 픽셀: "building"(건물) · "planter"(둥근 화단) · "deck" · "around"(둘레 보도) · "alley" · "front"(옛 자리의 골목 · 앞 보도 타일) · null
export function breadKindPx(x, y) {
  const B = LIB_BACK_PX.bread, S = B.site, [s, d] = plazaSD(x + 0.5, y + 0.5);
  const [px, py] = breadSitePt(S.planter.s, S.planter.d);
  if (Math.hypot(x + 0.5 - px, y + 0.5 - py) <= S.planter.r) return "planter";
  if (inSD(S.rect, s, d)) return "building";
  if (inSD(S.deck, s, d)) return "deck";
  const [t, e] = breadTD(x + 0.5, y + 0.5);
  if (inTD(B.alley, t, e)) return "alley";
  if (inTD(B.front, t, e) || pointInPolygon([x + 0.5, y + 0.5], B.fill)) return "front";
  if (inSD(S.around, s, d)) return "around";
  return null;
}
// 길 넓히기 규칙: 한 픽셀이 "walk"(보도) · "bed"(가로수 · 관목 화단, 막음) · null(그대로) 중 무엇인지. 재질(matAt)만 보고 정합니다
const libBackMemo = new Map();
export function libBackKindPx(x, y) {
  const L = LIB_BACK_PX, A = L.area;
  if (x < A.x0 || x >= A.x1 || y < A.y0 || y >= A.y1) return null;
  const key = y * WORLD_W + x;
  if (libBackMemo.has(key)) return libBackMemo.get(key);
  const m = matAt(x, y);
  let kind = null;
  const road = (xx, yy) => matAt(xx, yy) === MAT.outerRoad && !plazaRoadPx(xx, yy); // 옆 화단을 두는 기준 찻길(16차에 보도가 된 lane 구간 포함 — 가로수 줄 유지)
  const kept = (xx, yy) => road(xx, yy) && !laneRoadPx(xx, yy); // 실제로 남은 찻길
  const nearCross = () => { for (let dy = -L.clearPx; dy <= L.clearPx; dy += 2) for (let dx = -L.clearPx; dx <= L.clearPx; dx += 2) if (matAt(x + dx, y + dy) === MAT.crosswalk) return true; return false; };
  const scan = (dir) => { for (let k = 1; k <= L.reachPx; k++) { const mm = matAt(x + dir * k, y); if (mm === MAT.outerRoad || mm === MAT.crosswalk) return k; if (mm >= BUILDING_BASE) return 0; } return 0; };
  const inGap = m === MAT.outside && pointInPolygon([x + 0.5, y + 0.5], L.gap);
  if (m === MAT.outerRoad) {
    // 15차: 보도로 바꾸는 찻길. 남은 찻길과 맞닿는 capPx 안은 관목 화단으로 마감
    if (plazaRoadPx(x, y)) {
      const c = L.plaza.capPx;
      let cap = false;
      for (let dy = -c; dy <= c && !cap; dy++) for (let dx = -c; dx <= c; dx++) if (dx * dx + dy * dy <= c * c && kept(x + dx, y + dy)) { cap = true; break; }
      kind = cap ? "bed" : "walk";
    } else if (laneRoadPx(x, y)) kind = "walk";
  } else if (m === MAT.lawn || inGap) {
    const toLeft = scan(-1); // 찻길이 왼쪽 = 도서관 쪽 띠
    const toRight = y < L.facultyMaxY || inGap ? scan(1) : 0; // 찻길이 오른쪽 = 교수연구동 쪽 띠
    const near = inGap ? toRight || toLeft || 1 : toLeft && toRight ? Math.min(toLeft, toRight) : toLeft || toRight;
    if (near) {
      const dir = inGap || !toLeft || (toRight && toRight < toLeft) ? 1 : -1;
      let byRoad = false;
      for (let k = 1; k <= L.bedPx; k++) if (road(x + dir * k, y)) { byRoad = true; break; }
      kind = byRoad && !nearCross() && !(dir === 1 && y >= L.facultyBedMaxY) ? "bed" : "walk";
    }
  }
  libBackMemo.set(key, kind);
  return kind;
}
// 그림 · 판정이 함께 쓰는 최종 종류: "building" · "planter" · "bed"(막음) / "deck" · "walk"(걸음) / null(그대로)
export function libBackFinalPx(x, y) {
  const bk = breadKindPx(x, y);
  if (bk === "building" || bk === "planter") return matAt(x, y) >= BUILDING_BASE ? null : bk;
  const k = libBackKindPx(x, y), m = matAt(x, y);
  if (bk) {
    if (k === "bed" && bk === "around") return "bed"; // 둘레 보도 안이라도 남은 찻길과 맞닿는 화단은 그대로
    if (m === MAT.outside || m === MAT.lawn || (m === MAT.outerRoad && k)) return bk === "deck" ? "deck" : "walk";
    return null;
  }
  return k;
}
// 새 그림체에서 이 길 때문에 판정이 바뀌는 칸: "open"(맵 바깥 · 찻길이던 칸을 엶) · "block"(가로수 화단 · 빵명장 건물 · 둥근 화단) · null
export function libBackChangePx(x, y) {
  const f = libBackFinalPx(x, y), m = matAt(x, y);
  if (f === "building" || f === "planter" || f === "bed") return "block";
  if (f === "walk" || f === "deck") return m === MAT.outside || m === MAT.outerRoad ? "open" : null;
  return null;
}
// 사이버관 뒤편에서 퀴즈 상자를 두지 않는 자리: 계단 · 높은 마당 · 로비 · 상자 앞 화강석 띠(둘레 4px 여유)
export const inCyberBackPx = (x, y) => [CYBER_BACK_PX.stairs, CYBER_BACK_PX.yard, CYBER_BACK_PX.lobby, CYBER_BACK_PX.apron].some((r) => x >= r.x0 - 4 && x < r.x1 + 4 && y >= r.y0 - 4 && y < r.y1 + 4);
// 미네르바 입구 계단 · 마당에서 바닥이 땅보다 내려간 정도(화면 px, 새 그림체 전용). 캐릭터 그림을 그만큼 내려 그립니다(판정 좌표는 그대로).
export function groundDropB(x, y) {
  return minervaPitM(...toMetersM(x, y))?.depth ?? 0;
}

// ── 1m 판정 격자 ─────────────────────────────────────
const grids = new Map();
// variant "default" = 기존 판정(모든 테스트 · 기본 그림), "b" = 새 그림체 지형 변경을 더한 판정
export function walkGridOf(variant = "default") {
  if (grids.has(variant)) return grids.get(variant);
  const base = buildWalkGrid(variant);
  if (variant === "b") {
    const minerva = BUILDING_BASE + BUILDINGS_M.findIndex((b) => b.id === "minerva");
    const { mat } = rasterOf("b");
    for (let j = 0; j < GRID_H; j++) for (let i = 0; i < GRID_W; i++) {
      const px = i * CELL_PX + 2, py = j * CELL_PX + 2;
      const change = terrainChangeB(...toMetersM(px + 0.5, py + 0.5));
      if (change === "open" && mat[py * WORLD_W + px] === minerva) base[j * GRID_W + i] = 1; // 데크 계단: 미네르바 유리 칸만 엶
      else if (change === "block" || cyberBackBlockPx(px, py)) base[j * GRID_W + i] = 0;
      else { const lb = libBackChangePx(px, py); if (lb === "open") base[j * GRID_W + i] = 1; else if (lb === "block") base[j * GRID_W + i] = 0; }
    }
  }
  grids.set(variant, base);
  return base;
}
export const walkGrid = () => walkGridOf(MAP_VARIANT);
function buildWalkGrid(variant) {
  const { mat } = rasterOf(variant);
  const walk = new Uint8Array(GRID_W * GRID_H);
  for (let j = 0; j < GRID_H; j++) {
    for (let i = 0; i < GRID_W; i++) {
      const m = mat[(j * CELL_PX + 2) * WORLD_W + i * CELL_PX + 2];
      walk[j * GRID_W + i] = isBlockedMat(m) ? 0 : 1;
    }
  }
  // 정문 기둥 받침(그림은 텍스처 밖에 따로 세우므로 재질 격자는 그대로, 판정 격자에서만 막음)
  for (const p of GATE.pillars) for (const [i, j] of p.cells) walk[j * GRID_W + i] = 0;
  return walk;
}
export const cellWalkable = (i, j) => i >= 0 && j >= 0 && i < GRID_W && j < GRID_H && walkGrid()[j * GRID_W + i] === 1;

// 캐릭터 발 상자(스프라이트 가운데 기준 px). CampusScene의 물리 몸통(10×7, 아래쪽)과 같은 크기입니다.
export const FEET = { left: -5, right: 5, top: 1, bottom: 8 };
export function fits(x, y) {
  const i0 = Math.floor((x + FEET.left) / CELL_PX);
  const i1 = Math.floor((x + FEET.right - 0.001) / CELL_PX);
  const j0 = Math.floor((y + FEET.top) / CELL_PX);
  const j1 = Math.floor((y + FEET.bottom - 0.001) / CELL_PX);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (!cellWalkable(i, j)) return false;
  return true;
}

// 한 번 이동. 막히면 x · y 따로, 그래도 막히면 비스듬한 벽을 따라 미끄러지게 방향을 ±35° · ±65° 틀어 봅니다.
// blocked(x, y): 판정 격자 밖의 장애물(예: 건물 소개 안내원). 이미 겹쳐 있으면(순간 이동 직후 등) 빠져나갈 수 있게 무시합니다.
const SLIDE = [35, -35, 65, -65].map((d) => (d * Math.PI) / 180);
export function moveFeet(x, y, dx, dy, blocked = null) {
  if (!dx && !dy) return { x, y };
  const free = blocked && !blocked(x, y) ? blocked : null;
  const ok = (px, py) => fits(px, py) && !(free && free(px, py));
  if (ok(x + dx, y + dy)) return { x: x + dx, y: y + dy };
  const axis = Math.abs(dx) >= Math.abs(dy) ? [[dx, 0], [0, dy]] : [[0, dy], [dx, 0]];
  for (const [ax, ay] of axis) if ((ax || ay) && ok(x + ax, y + ay)) return { x: x + ax, y: y + ay };
  for (const t of SLIDE) {
    const c = Math.cos(t);
    const s = Math.sin(t);
    const nx = (dx * c - dy * s) * c;
    const ny = (dx * s + dy * c) * c;
    if (ok(x + nx, y + ny)) return { x: x + nx, y: y + ny };
  }
  return { x, y };
}

// 서 있는 캐릭터(안내원)와 발 상자가 겹치는지. 두 발 상자(FEET)가 같은 크기라 가운데 거리로 봅니다.
export const feetOverlap = (x, y, ox, oy) => Math.abs(x - ox) < FEET.right - FEET.left && Math.abs(y - oy) < FEET.bottom - FEET.top;

// ── 정문 기둥 · 현수막(그림은 src/gfx/campusGate.js) ─────────────
// 받침: 판정 칸(1m) 가운데 점이 받침 다각형 안이면 막습니다(4×2칸). 그림 사각형은 그 칸들의 바깥 테두리에 맞춥니다.
// 크기(11/27 승인 · 같은 날 기둥 폭 16 → 24px): 기둥 24×54px(+바닥 그림자 2px), 현수막은 두 기둥 안쪽 면 사이(108×22px)
// — 받침 바닥에서 26~48px 위, 양 끝 2px는 기둥 안쪽(가장 높은 판) 면에 물림.
// 깊이: 캐릭터 · 안내원 · 퀴즈 상자는 깊이 = 스프라이트 가운데 y이고 발바닥은 가운데 + 8px(FEET.bottom)입니다.
//       같은 기준으로 비교하도록 정문 깊이 = 받침 바닥 y − 8. 받침 바로 아래(바깥)에 선 캐릭터는 앞에, 안쪽은 뒤에 그려집니다.
export const GATE_ART = { pillarW: 24, pillarH: 54, shadow: 2, bannerTop: 48, bannerH: 22, bannerOverlap: 2 };
export const GATE = (() => {
  const pillars = GATE_PILLARS_M.map((poly) => {
    const px = poly.map(toWorld);
    const box = bboxOf([px]);
    const cells = [];
    for (let j = Math.floor(box.y0 / CELL_PX); j <= Math.floor(box.y1 / CELL_PX); j++) {
      for (let i = Math.floor(box.x0 / CELL_PX); i <= Math.floor(box.x1 / CELL_PX); i++) {
        if (pointInPolygon([i * CELL_PX + CELL_PX / 2, j * CELL_PX + CELL_PX / 2], px)) cells.push([i, j]);
      }
    }
    const x0 = Math.min(...cells.map(([i]) => i)) * CELL_PX;
    const x1 = (Math.max(...cells.map(([i]) => i)) + 1) * CELL_PX;
    const y0 = Math.min(...cells.map(([, j]) => j)) * CELL_PX;
    const y1 = (Math.max(...cells.map(([, j]) => j)) + 1) * CELL_PX;
    return { cells, base: { x0, x1, y0, y1 } };
  }).sort((a, b) => a.base.x0 - b.base.x0);
  const baseY = Math.max(...pillars.map((p) => p.base.y1));
  const { pillarW, pillarH, shadow, bannerTop, bannerH, bannerOverlap } = GATE_ART;
  pillars.forEach((p) => {
    p.rect = { x: p.base.x0 + (p.base.x1 - p.base.x0 - pillarW) / 2, y: baseY - pillarH, w: pillarW, h: pillarH + shadow };
  });
  const [west, east] = pillars;
  const bx0 = west.rect.x + pillarW - bannerOverlap;
  const banner = { x: bx0, y: baseY - bannerTop, w: east.rect.x + bannerOverlap - bx0, h: bannerH };
  return { pillars, banner, baseY, depth: baseY - FEET.bottom };
})();
// 정문 그림(기둥 · 그림자 · 현수막)이 덮는 사각형들
export const gateRects = () => [...GATE.pillars.map((p) => p.rect), GATE.banner];
export const QUIZ_BOX_HALF = 8; // 퀴즈 상자 16×16px
export const QUIZ_BOX_BOB = 2; // 위로 2px 흔들림(src/quizBoxes.js 트윈)
export const QUIZ_LABEL_CLEAR = 4; // 이름표 · 안내원 글자 · 팻말 · 부스와 둘 여유(11/27)
// 퀴즈 상자(가운데 x, y)가 흔들리며 덮는 사각형, margin만큼 넓혀서(x0, y0, x1, y1)
export const quizBoxRect = (x, y, margin = 0) => ({
  x0: x - QUIZ_BOX_HALF - margin,
  x1: x + QUIZ_BOX_HALF + margin,
  y0: y - QUIZ_BOX_HALF - QUIZ_BOX_BOB - margin,
  y1: y + QUIZ_BOX_HALF + margin,
});
const overlapsGate = (x, y) => {
  const q = quizBoxRect(x, y);
  return gateRects().some((r) => q.x0 < r.x + r.w && r.x < q.x1 && q.y0 < r.y + r.h && r.y < q.y1);
};

// ── 시작 위치 · 도달 가능 칸(4px 격자점 BFS) ─────────────────
const snap = (v) => Math.floor(v / CELL_PX) * CELL_PX + CELL_PX / 2;
const stateKey = (x, y) => ((y - 2) / CELL_PX) * GRID_W + (x - 2) / CELL_PX;
export const SPAWN = (() => {
  const [x, y] = toWorld(SPAWN_M);
  return { x: snap(x), y: snap(y) };
})();

let reach = null;
// SPAWN에서 발 상자를 4px씩 상하좌우로 옮겨 닿는 격자점. prev는 경로 되짚기용.
export function reachable() {
  if (reach) return reach;
  const prev = new Int32Array(GRID_W * GRID_H).fill(-2);
  const queue = [];
  if (fits(SPAWN.x, SPAWN.y)) {
    prev[stateKey(SPAWN.x, SPAWN.y)] = -1;
    queue.push(stateKey(SPAWN.x, SPAWN.y));
  }
  for (let q = 0; q < queue.length; q++) {
    const k = queue[q];
    const x = (k % GRID_W) * CELL_PX + 2;
    const y = Math.floor(k / GRID_W) * CELL_PX + 2;
    for (const [dx, dy] of [[CELL_PX, 0], [-CELL_PX, 0], [0, CELL_PX], [0, -CELL_PX]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= WORLD_W || ny >= WORLD_H) continue;
      const nk = stateKey(nx, ny);
      if (prev[nk] !== -2 || !fits(nx, ny)) continue;
      prev[nk] = k;
      queue.push(nk);
    }
  }
  reach = { prev, list: queue.map((k) => ({ x: (k % GRID_W) * CELL_PX + 2, y: Math.floor(k / GRID_W) * CELL_PX + 2 })) };
  return reach;
}
export const isReachable = (x, y) => reachable().prev[stateKey(snap(x), snap(y))] !== -2;

// SPAWN → (x, y) 격자점 경로(없으면 null)
export function pathTo(x, y) {
  const { prev } = reachable();
  let k = stateKey(snap(x), snap(y));
  if (prev[k] === -2) return null;
  const path = [];
  while (k !== -1) {
    path.push({ x: (k % GRID_W) * CELL_PX + 2, y: Math.floor(k / GRID_W) * CELL_PX + 2 });
    k = prev[k];
  }
  return path.reverse();
}

// ── 입구 · 안내원 자리 ─────────────────────────────────
// 입구는 건물 아래쪽 벽(화면 기준, 벽 · 문이 보이는 면) 가운데에서 가장 가까운, 걸어서 닿는 칸에 둡니다.
// 아래쪽 벽에 닿는 칸이 없으면(예: 교수연구동은 건널목이 화면 위쪽) 옆면 · 위쪽 면 순서로 찾습니다.
// 단 campusV2Data.js DOOR_OVERRIDES에 있는 건물(11곳)은 정해 둔 문 앞 자리(front)와 외벽 면(face)을 씁니다.
const SIDES = [
  { face: "down", probe: (x, y) => [0, 1, 2, 3, 4].map((k) => [x, y - k]) },
  { face: "left", probe: (x, y) => [6, 7, 8, 9, 10].map((k) => [x + k, y + 4]) },
  { face: "right", probe: (x, y) => [6, 7, 8, 9, 10].map((k) => [x - k, y + 4]) },
  { face: "up", probe: (x, y) => [9, 10, 11, 12, 13].map((k) => [x, y + k]) },
];
let doors = null;
function computeDoors() {
  if (doors) return doors;
  doors = new Map();
  const { list } = reachable();
  for (const b of BUILDINGS) {
    const target = [(b.box.x0 + b.box.x1) / 2, b.box.y1];
    for (const side of SIDES) {
      let best = null;
      for (const s of list) {
        const hit = side.probe(s.x, s.y).find(([px, py]) => matAt(px, py) === BUILDING_BASE + b.index);
        if (!hit) continue;
        const d = Math.hypot(s.x - target[0], s.y - target[1]);
        if (!best || d < best.d) best = { d, door: { x: hit[0], y: hit[1], face: side.face }, front: { x: s.x, y: s.y } };
      }
      if (best) {
        doors.set(b.id, best);
        break;
      }
    }
  }
  for (const b of BUILDINGS) {
    const fixed = fixedDoor(b);
    if (fixed) doors.set(b.id, fixed);
  }
  return doors;
}

// 고정 입구: 문 앞 자리(미터)를 4px 격자점에 맞추고, 발 가운데에서 face 쪽 외벽으로 곧게 가다 처음 만나는 건물 픽셀을 문 자리로 씁니다.
const TOWARD_WALL = { down: [0, -1], up: [0, 1], right: [-1, 0], left: [1, 0] };
export const FIXED_DOOR_IDS = Object.keys(DOOR_OVERRIDES);
function fixedDoor(b, o = (MAP_VARIANT_EARLY === "b" && DOOR_OVERRIDES_B[b.id]) || DOOR_OVERRIDES[b.id]) { // 새 그림체 전용 문 자리(역사기념관)가 있으면 그것
  if (!o) return null;
  const [wx, wy] = toWorld(o.front);
  const front = { x: snap(wx), y: snap(wy) };
  const [dx, dy] = TOWARD_WALL[o.face];
  for (let t = 0; t <= 40; t++) {
    const x = front.x + dx * t;
    const y = front.y + 4 + dy * t;
    if (matAt(x, y) === BUILDING_BASE + b.index) return { d: 0, door: { x: Math.floor(x), y: Math.floor(y), face: o.face, fixed: true }, front };
  }
  return null;
}
export const doorOf = (building) => computeDoors().get(building.id)?.door ?? null;
// 새 그림체 그림(색칠 · 굽기)이 쓰는 문 자리: 주소와 상관없이 항상 새 그림체 기준(굽기는 주소 없이 Node에서 돌기 때문). 새 그림체 전용 문이 없는 건물은 doorOf와 같음
export const doorOfB = (building) => (DOOR_OVERRIDES_B[building.id] ? fixedDoor(building, DOOR_OVERRIDES_B[building.id])?.door ?? null : doorOf(building));

// ── 문 그림 칸(그리기는 src/gfx/campusV2Paint.js) ─────────────────
// 문 자리(doorOf) 기준 px. 아래쪽 면은 7×8, 위쪽 면은 아래로, 옆면은 건물 안쪽으로 6×8. 자동 계산 입구는 아래쪽 면 모양.
// DOOR_ART_SCALE: 그림만 키우는 배율(문 앞 칸 · 충돌 · 맵 다각형은 그대로). 문 자리에서 바깥쪽으로 같은 비율로 늘립니다.
export const DOOR_ART_BASE = {
  down: { x0: -3, x1: 3, y0: -7, y1: 0 },
  up: { x0: -3, x1: 3, y0: 0, y1: 7 },
  right: { x0: -5, x1: 0, y0: -5, y1: 2 },
  left: { x0: 0, x1: 5, y0: -5, y1: 2 },
};
export const DOOR_ART_SCALE = 1.5; // 11/27 오후: 출입문 그림을 1.5배로(7×8 → 11×12, 옆면 6×8 → 9×12)
const scaleOut = (v) => Math.sign(v) * Math.round(Math.abs(v) * DOOR_ART_SCALE);
// 문 그림 범위(문 자리 기준, 양 끝 포함)
export const doorArtOffsets = (face, fixed = true) => {
  const base = DOOR_ART_BASE[fixed ? face : "down"];
  return { x0: scaleOut(base.x0), x1: scaleOut(base.x1), y0: scaleOut(base.y0), y1: scaleOut(base.y1) };
};
// 문 그림이 덮는 월드 사각형(x0 · y0 · x1 · y1, 끝 픽셀 다음까지). 팻말 · 부스 자리가 피합니다.
export function doorArtRect(building) {
  const d = doorOf(building);
  if (!d) return null;
  const o = doorArtOffsets(d.face, Boolean(d.fixed));
  return { x0: d.x + o.x0, x1: d.x + o.x1 + 1, y0: d.y + o.y0, y1: d.y + o.y1 + 1 };
}
export const doorFrontOf = (building) => computeDoors().get(building.id)?.front ?? null;

// 안내원 자리: 문 앞 칸의 옆(문을 바라보고 섰을 때 옆쪽). 아래 · 위쪽 면의 문은 좌우로, 왼쪽 · 오른쪽 면의 문은 위아래로 비켜 섭니다.
// 걸어서 닿는 칸이고 어느 건물의 문 앞 칸과도 12px 넘게 떨어진 곳 가운데 가까운 쪽부터 고릅니다.
export function npcSpotOf(building) {
  const front = doorFrontOf(building);
  if (!front) return null;
  const face = doorOf(building)?.face;
  const along = face === "left" || face === "right" ? [0, 1] : [1, 0];
  const fronts = BUILDINGS.map(doorFrontOf).filter(Boolean);
  for (const off of [-16, 16, -24, 24]) {
    const x = front.x + along[0] * off;
    const y = front.y + along[1] * off;
    if (isReachable(x, y) && fronts.every((f) => Math.hypot(f.x - x, f.y - y) >= 12)) return { x, y };
  }
  return { ...front };
}

// ── 퀴즈 상자 자리 ────────────────────────────────────
const QUIZ_MATS = new Set([MAT.pave, MAT.lawn, MAT.dirt, MAT.steps, MAT.grove]);
// skipGate: 정문 그림과 겹치는 후보를 빼지 않은 목록(빠진 개수 확인용, 테스트)
export function quizSpots({ skipGate = true } = {}) {
  const keep = [SPAWN, ...BUILDINGS.map(doorFrontOf), ...BUILDINGS.map(npcSpotOf)].filter(Boolean);
  return reachable().list.filter(
    ({ x, y }) =>
      (x - 2) % 16 === 0 &&
      (y - 2) % 16 === 0 &&
      QUIZ_MATS.has(matAt(x, y + 4)) &&
      keep.every((k) => Math.hypot(k.x - x, k.y - y) >= 20) &&
      !(MAP_VARIANT === "b" && (inTerrainB(x, y) || inCyberBackPx(x, y))) &&
      !(skipGate && overlapsGate(x, y)),
  );
}

// ── 장소 찾기 ───────────────────────────────────────
export function nearestPlace(x, y) {
  let best = null;
  let bestD = Infinity;
  [...BUILDINGS, ...OPEN_SPACES].forEach((p) => {
    const d = Math.min(...p.areaPolys.map((poly) => distToPolygon([x, y], poly)));
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  });
  return best;
}

export const PASSAGES = PASSAGES_M.map(([name, seg]) => ({ name, seg, segPx: seg.map(toWorld) }));
// ── 가로수 정리(그림만, 걷기 · 충돌과 무관) ─────────────────
// 11/27 오후(PM 결정: 이종헌): campusV2Data.js TREES(원본, 맵 범위 계산에도 쓰임)는 그대로 두고 그릴 나무만 고릅니다.
// - 길 위 나무 삭제: 밑동(줄기 가운데)이 차도 · 보도 · 건널목 · 주차장 · 계단 칸 위면 그리지 않습니다(보도 가장자리 가로수 줄은 예외, 아래 TREE_ROW).
//   잔디 · 수풀 · 흙에 서 있고 잎만 길로 튀어나온 나무는 그대로 둡니다.
// - 겹친 나무 합치기: 두 나무 가운데 거리가 나무 지름(둘 중 큰 쪽)의 TREE_MERGE_RATIO 미만이면 먼저 나온 하나만 남깁니다.
export const TREE_PATH_MATS = [MAT.road, MAT.pave, MAT.crosswalk, MAT.parking, MAT.steps, MAT.outerRoad];
export const TREE_MERGE_RATIO = 0.6;
/*
 * 가로수 줄 되살리기(11/27 저녁, PM 결정: 이종헌): 길 위 나무라도 "보도 가장자리를 따라 일정한 간격으로 줄지어 선 가로수"는 그립니다.
 * 줄 판정(TREE_ROW): 아래를 모두 만족하는 나무가 한 직선 위에 같은 간격으로 minCount그루 이상
 * - mats: 밑동이 보도 칸 위(차도 · 주차장 · 건널목 · 계단 위 나무는 줄이어도 지움)
 * - edgePx: 밑동에서 보도가 아닌 칸까지 이 거리 이하(= 보도 가장자리. 걷는 길 한가운데 나무는 지움)
 * - maxGapPx: 이웃 나무와의 간격이 이 값 이하, tolerancePx: 같은 간격 · 같은 직선에서 벗어나도 되는 정도
 */
export const TREE_ROW = { mats: [MAT.pave], edgePx: 12, minCount: 3, maxGapPx: 40, tolerancePx: 3 };
// 밑동에서 가장 가까운 "보도가 아닌 칸"까지의 거리(px). limit보다 멀면 Infinity
export function treeEdgeDistance(x, y, limit = TREE_ROW.edgePx) {
  const mats = new Set(TREE_ROW.mats);
  let best = Infinity;
  for (let dy = -limit; dy <= limit; dy++) {
    for (let dx = -limit; dx <= limit; dx++) {
      const d = Math.hypot(dx, dy);
      if (d <= limit && d < best && !mats.has(matAt(x + dx, y + dy))) best = d;
    }
  }
  return best;
}
// 길 위 나무 가운데 가로수 줄에 든 나무(Set)
export function treeRows(trees = TREES) {
  const { mats, minCount, maxGapPx, tolerancePx } = TREE_ROW;
  const rowMats = new Set(mats);
  const points = trees
    .map((tree) => ({ tree, p: toWorld([tree[0], tree[1]]) }))
    .filter(({ p }) => rowMats.has(matAt(p[0], p[1])) && treeEdgeDistance(p[0], p[1]) <= TREE_ROW.edgePx);
  const at = (x, y) => points.find((q) => Math.hypot(q.p[0] - x, q.p[1] - y) <= tolerancePx);
  const inRow = new Set();
  for (const a of points) {
    for (const b of points) {
      const dx = b.p[0] - a.p[0];
      const dy = b.p[1] - a.p[1];
      const gap = Math.hypot(dx, dy);
      if (a === b || gap > maxGapPx || gap <= tolerancePx) continue;
      // a에서 b 방향으로 같은 간격만큼씩 나아가며 이어지는 나무를 모읍니다(a가 줄의 시작일 때만 minCount를 채움).
      const run = [a, b];
      for (let next = at(b.p[0] + dx, b.p[1] + dy); next && !run.includes(next); next = at(next.p[0] + dx, next.p[1] + dy)) run.push(next);
      if (run.length >= minCount) run.forEach((q) => inRow.add(q.tree));
    }
  }
  return inRow;
}
let treeResult = null;
// { kept: [[E, N, r], …](그릴 나무), rows: 길 위지만 가로수 줄이라 되살린 나무(kept에 들어 있음), onPath: 길 위라 지운 나무, merged: 겹쳐서 합친(지운) 나무 }
export function cleanedTrees() {
  if (treeResult) return treeResult;
  const pathMats = new Set(TREE_PATH_MATS);
  const rowTrees = treeRows();
  const kept = [];
  const rows = [];
  const onPath = [];
  const merged = [];
  for (const tree of TREES) {
    const [x, y] = toWorld([tree[0], tree[1]]);
    if (pathMats.has(matAt(x, y))) {
      if (!rowTrees.has(tree)) {
        onPath.push(tree);
        continue;
      }
      rows.push(tree);
    }
    const tooClose = kept.some((k) => {
      const [kx, ky] = toWorld([k[0], k[1]]);
      return Math.hypot(kx - x, ky - y) < Math.max(k[2], tree[2]) * 2 * PX_PER_M * TREE_MERGE_RATIO;
    });
    if (tooClose) {
      merged.push(tree);
      if (rows.at(-1) === tree) rows.pop();
    } else kept.push(tree);
  }
  treeResult = { kept, rows, onPath, merged };
  return treeResult;
}
export { TREES };
