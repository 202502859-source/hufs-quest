import { NEWHALL_FRONT_PX } from "../data/campusV2Data.js";
import { BUILDINGS, BUILDING_BASE, MAT, PX_PER_M, matAt, breadSitePt, cleanedTrees, libBackFinalPx, doorArtOffsets, doorOfB as doorOf, fillPolygon, mapVariantOf, minervaPitM, minervaSideWallM, pointInPolygon, rasterize, toWorld } from "../data/campusV2.js";
import { AREAS, CYBER_BACK_PX, DECK_STEPS_M, ELEVATION_LINE_M, FACULTY_WALK_PX, LIB_BACK_PX, MAIN_FRONT_M, MINERVA_EXTRAS_M, HISTORY_FOUNTAIN_M, MAP_B_ZONES_M, MINERVA_ENTRANCE_M, PARKING_RAMP_M, STAIR_ZONES_M } from "../data/campusV2Data.js";
import { PALETTE, paintRegion } from "./campusV2Paint.js";
import { B_BUILDINGS, minervaGlass, wallColor } from "./campusV2BuildingsB.js";
import { B_PALETTE } from "./campusV2PaletteB.js";

/*
 * 캠퍼스 맵 새 그림체(B방식 · RPG 3/4 시점)의 색칠. 기준: docs/GRAPHICS.md 14장.
 * - 주소에 ?mapStyle=b 가 있을 때만 씁니다(pickPaintRegion). 없으면 기존 campusV2Paint.js paintRegion 그대로입니다.
 * - 기존 그림을 먼저 칠한 뒤, 새 그림체 구역(campusV2Data.js MAP_B_ZONES_M) 안의 바닥과 그 구역 건물만 덮어씁니다.
 *   구역 밖 · 외관을 아직 정하지 않은 건물은 기존 그림과 같습니다.
 * - 그림만 바꿉니다. 재질 격자(rasterize) · 판정 격자(walkGrid) · 문 자리는 읽기만 하고 고치지 않습니다.
 * - 참고 사진은 보기만 하고 새로 그렸습니다(따라 그리기 · 이미지 변환 · 잘라 붙이기 없음). 브라우저 API를 쓰지 않습니다.
 * - 건물 외관(층 · 벽 · 지붕)은 campusV2BuildingsB.js, 색은 campusV2PaletteB.js.
 */
export { B_PALETTE };
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const C = Object.fromEntries(Object.entries({ ...B_PALETTE, outline: PALETTE.outline }).map(([k, v]) => [k, hex(v)]));

// 높이 표현 크기(px). 2m의 완만한 단차라 턱은 6px를 넘기지 않습니다(테스트가 확인).
export const LEDGE_PX = 8; // 13차(12/1 종헌): 높이감을 1.5배 안팎으로(5 → 8px). 그림만 — 걷기 판정 · 경계선 위치는 그대로
export const WALL_MAX_RATIO = 0.45; // 벽 높이는 그 건물 덩어리 화면 높이의 45% 이하
const TIER_M = 2.3; // 스탠드 한 단의 깊이
const TREAD_PX = 3; // 계단(④ 짧은 계단 한 덩어리) 디딤판 한 단: 밝은 줄 · 면 · 어두운 줄

// 주소의 ?mapStyle=b 만 새 그림체. 그 밖의 값 · 없음은 기존 그림
// (스위치는 한 곳: src/data/campusV2.js mapVariantOf — 걷기 판정 · 이름표 자리와 항상 같은 값)
export const readMapStyle = (search = "") => (mapVariantOf(search) === "b" ? "b" : null);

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

// 새 그림체 구역: 미터 다각형 목록. 한 점이 어느 구역 안인지(없으면 -1)
const ZONES = MAP_B_ZONES_M.map((z) => {
  const pts = z.polys.flat();
  return { ...z, e0: Math.min(...pts.map((p) => p[0])), e1: Math.max(...pts.map((p) => p[0])), n0: Math.min(...pts.map((p) => p[1])), n1: Math.max(...pts.map((p) => p[1])) };
});
export const zoneIndexAt = (E, N) => ZONES.findIndex((z) => E >= z.e0 && E <= z.e1 && N >= z.n0 && N <= z.n1 && z.polys.some((p) => pointInPolygon([E, N], p)));
export const inZones = (E, N) => zoneIndexAt(E, N) >= 0;
// 새 그림체로 그리는 건물 id(구역에 들어 있고 외관이 정해진 것)
export const B_BUILDING_IDS = [...new Set(ZONES.flatMap((z) => z.buildings ?? []))].filter((id) => B_BUILDINGS[id]);

const distToPolyline = (E, N, pts) => {
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    const t = Math.max(0, Math.min(1, ((E - ax) * (bx - ax) + (N - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
    best = Math.min(best, Math.hypot(E - (ax + t * (bx - ax)), N - (ay + t * (by - ay))));
  }
  return best;
};

// 바닥 종류
const CLS = {
  none: 0, pave: 1, road: 2, lawn: 3, grove: 4, forest: 5, sand: 7, terrace: 8, stairs: 9, seating: 10, ramp: 11,
  asphalt: 12, parking: 13, field: 14, track: 15, line: 16, court: 17, water: 18, crosswalk: 19, plaza: 20, brick: 21, building: 30,
};
const GREEN = new Set([CLS.lawn, CLS.grove, CLS.forest]);
const HARD = new Set([CLS.pave, CLS.road, CLS.terrace, CLS.ramp, CLS.parking, CLS.plaza, CLS.brick, CLS.asphalt]); // 잔디와 만나는 곳에 경계석을 두는 바닥
const OPEN_GROUND = new Set([CLS.pave, CLS.road, CLS.lawn, CLS.grove, CLS.sand, CLS.terrace, CLS.parking, CLS.plaza, CLS.brick]); // 구역 · 턱 · 소품을 올릴 수 있는 바닥
const isElevCls = (c) => c >= CLS.stairs && c <= CLS.ramp;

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
const LAWN_STEP_AREAS = new Set([areaIndex("steps", [-29, -91.7]), areaIndex("steps", [-29, -103.6]), areaIndex("steps", [-29, -115.5])]); // 잔디광장을 가로지르던 옛 계단 띠 → 스탠드(⑤ ⑥)가 대신함
// 정문 광장: 따뜻한 분홍빛 블록(사진: 정문안내실 앞 모퉁이)
const PLAZA_AREAS = new Set([areaIndex("pave", [128.8, -115.5])]);
// 인문과학관 앞 지구본 분수: 둥근 포장(붉은 벽돌빛) 가운데 둥근 수조(사진 06-humanities-globe-fountain-plaza)
const FOUNTAIN_PAVE = AREAS.findIndex(([k, p]) => k === "pave" && p.length > 12);
const FOUNTAIN_WATER = AREAS.findIndex(([k]) => k === "water");
// 정문 진입로 차도: 가장자리 노란 선 + 가운데 화분 줄
const AVENUE_ROAD = areaIndex("road", [10.8, -48.8]);
const AVENUE_PAVE = areaIndex("pave", [8.5, -53.8]);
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

// 소품 자리(미터) — 사진을 보고 어림한 값. 사람 · 차량 · 버스 · 천막 · 현수막처럼 사진에 찰나에 찍힌 것은 그리지 않습니다(12/1 종헌).
const YOUNG_TREES = [[8.5, -108, 1.3], [9, -119.5, 1.3], [-10, -110.5, 1.2], [-14, -121, 1.2], [2, -126, 1.2], [-45, -78, 1.3], [-64, -93, 1.3], [-46, -105, 1.3], [-62, -76, 1.2]];
// 대운동장 축구 골대: 양쪽 골라인(AREAS의 운동장 끝 선) 가운데. [E, N, 화면에서 위쪽 골대인지]. 폭 7.32m = 29px, 그림만(걷기 판정 없음)
export const GOALS_M = [[66.2, -21.05, true], [138.6, -54.05, false]];
export const GOAL_PX = { width: 29, height: 8, depth: 5 }; // 기둥 사이 폭 · 가로대 높이 · 그물이 뒤로 뻗는 깊이
// 농구장(정문안내실 옆 코트): 실제 규격을 맵 축척(1m = 4px)으로 — 키 5.8 × 4.9m, 자유투 · 센터 서클 반지름 1.8m, 3점 라인 반지름 6.75m, 링은 끝선에서 1.575m, 백보드는 1.2m
export const HOOP_PX = { key: 23, keyHalf: 10, circle: 7, three: 27, rim: 6, board: 5, inset: 5 };
const COURT = AREAS.findIndex(([k]) => k === "court");
const LAMPS = [[11.4, -110], [-27, -137.2], [140, -93], [134.5, -111], [-52, 47.5], [-78, 59.5], [-34, -20], [-12, -45], [70, -140], [-88, -142]];
// 긴 의자(그림만). 정문 광장에는 코드 의자를 그리지 않습니다: 큰 의자 묶음 PNG(mapPropsB.js)가 놓이고, 그 옆의 작은 코드 의자는 크기가 달라 어색해서 뺌(12/1 종헌)
const BENCHES = [[-58, 66.5], [-73, 53], [-20, -55]];
const LETTERS_AT = [-29, -103]; // "HUFS♥" 조형물 기준점 = 스탠드 두 팔이 만나는 모서리의 맨 윗단(계단 정중앙). 글자는 여기서 아래로 LETTERS_DOWN_PX, 가로 가운데 정렬
const LETTERS_DOWN_PX = 17;
const FONT = {
  H: ["101", "101", "111", "101", "101"],
  U: ["101", "101", "101", "101", "111"],
  F: ["111", "100", "110", "100", "100"],
  S: ["111", "100", "111", "001", "111"],
};
const HEART = ["01010", "11111", "11111", "01110", "00100"];
const PLANTER_GAP_M = 9; // 진입로 가운데 화분 간격

const elevZones = STAIR_ZONES_M.map((z, k) => {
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
// ends가 true면 반대로 위 · 아래 끝 변(내려가는 방향을 가로지르는 변)까지의 거리
const sideDist = (z, E, N, limit = 0.3, ends = false) => {
  let side = Infinity;
  for (let i = 0; i < z.poly.length; i++) {
    const a = z.poly[i], b = z.poly[(i + 1) % z.poly.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if ((Math.abs(((b[0] - a[0]) * z.down[1] - (b[1] - a[1]) * z.down[0]) / len) > limit) !== ends) continue;
    side = Math.min(side, distToPolyline(E, N, [a, b]));
  }
  return side;
};
const STAIR_WALL_M = 1.5; // 계단 옆벽 폭(밝은 윗면 + 어두운 안쪽 선). 13차: 1 → 1.5m(높이감 1.5배)
const STAIR_WALL_EXTRA_M = 1.5; // 옆벽은 계단 위아래로 이만큼 더 이어짐
// 계단 구역 안의 한 점이 계단 덩어리(디딤판 · 옆벽)인지. flight가 있으면 그 구간만 계단이고 나머지는 평평한 보행로
const stairPart = (z, E, N) => {
  if (!z.flight) return true;
  const t = E * z.down[0] + N * z.down[1] - z.t0;
  if (t >= z.flight[0] && t < z.flight[1]) return true;
  return t >= z.flight[0] - STAIR_WALL_EXTRA_M && t < z.flight[1] + STAIR_WALL_EXTRA_M && sideDist(z, E, N) < STAIR_WALL_M;
};

// 건물 덩어리(다각형 하나)의 벽 높이(px): 외관에서 정한 높이를 그 덩어리 화면 높이의 45%로 자릅니다.
export function wallHeightOf(b, part) {
  const spec = B_BUILDINGS[b.id];
  if (!spec) return 0;
  const p = spec.parts?.[part] ?? spec.parts?.[0] ?? spec;
  const ys = b.polysPx[part].map((q) => q[1]);
  return Math.max(4, Math.min(p.h, Math.floor((Math.max(...ys) - Math.min(...ys)) * WALL_MAX_RATIO)));
}

// 새 그림체 건물 b의 세로줄 x에서 벽(창문 줄) 위 끝 y(월드 px) = 그 줄의 건물 아래 끝 − 벽 높이 + 1, 곧 지붕 앞 끝(처마) 바로 아래.
// y: 그 줄에서 건물 안인 아무 자리(여기서 아래로 내려가며 아래 끝을 찾음). 건물 밖이거나 솟은 덩어리(탑)면 null.
// 아래 8) 건물 그리기의 roofAt(지붕 = 벽 높이만큼 아래도 같은 건물)과 같은 경계입니다(12/3 사이버관 이름표 — tests/cameraView.test.js가 그림과 대조).
export function wallTopAt(b, x, y) {
  const spec = B_BUILDINGS[b.id];
  const own = (yy) => matAt(x, yy) === BUILDING_BASE + b.index;
  if (!spec || !own(y)) return null;
  let yb = Math.floor(y);
  while (own(yb + 1)) yb++;
  const found = b.polysPx.findIndex((poly) => pointInPolygon([x + 0.5, yb + 0.5], poly));
  const p = found < 0 ? 0 : found;
  if ((spec.parts?.[p] ?? spec).tower) return null;
  return yb - wallHeightOf(b, p) + 1;
}

// 별도 이미지로 올리는 솟은 덩어리(본관 탑)의 자리: 그림을 그리지 않고 바닥 모양만으로 계산합니다.
// { x, y, w, h } = 이미지가 놓일 월드 px 사각형, baseY = 화면에서 탑 벽의 맨 아래 y(이 값이 깊이 — 캐릭터 y가 이보다 작으면 탑 뒤)
// 솟은 덩어리의 바닥 모양(월드 px): poly = 미터 사각형 [E0, E1, N0, N1], polyM = 미터 다각형(돌아간 건물 — 신관)
const raisedShape = (rv) => {
  if (rv.polyM) return rv.polyM.map(toWorld);
  const [e0, e1, n0, n1] = rv.poly;
  return [[e0, n0], [e1, n0], [e1, n1], [e0, n1]].map(toWorld);
};
function raisedBox(rv) {
  const T = raisedShape(rv);
  const xa = Math.floor(Math.min(...T.map((p) => p[0]))), xb = Math.ceil(Math.max(...T.map((p) => p[0])));
  const ya = Math.floor(Math.min(...T.map((p) => p[1]))), yb = Math.ceil(Math.max(...T.map((p) => p[1])));
  let top = Infinity, bot = -Infinity;
  for (let x = xa; x <= xb; x++) for (let y = ya; y <= yb; y++) if (pointInPolygon([x + 0.5, y + 0.5], T)) { top = Math.min(top, y); bot = Math.max(bot, y); }
  return { x: xa, y: top - rv.top, w: xb - xa + 1, h: bot - rv.base - (top - rv.top) + 1, baseY: bot - rv.base }; // baseY: 화면에서 탑 벽의 맨 아래 줄(지붕 위에 선 자리)
}
export function overlayPlacementsB() {
  return Object.values(B_BUILDINGS).flatMap((spec) => (spec.raised ?? []).filter((rv) => rv.sprite).map((rv) => ({ key: rv.sprite, ...raisedBox(rv) })));
}
// 바닥 그림(paintRegionB) 위에 별도 이미지(탑)까지 얹은 그림 — 캡처 · 확인용. 게임에서는 탑을 이미지로 따로 올립니다.
export function paintRegionBFull(x0, y0, w, h) {
  const out = paintRegionB(x0, y0, w, h);
  for (const ov of sampleLayer().overlays) {
    for (let y = Math.max(ov.y, y0); y < Math.min(ov.y + ov.h, y0 + h); y++) for (let x = Math.max(ov.x, x0); x < Math.min(ov.x + ov.w, x0 + w); x++) {
      const s = ((y - ov.y) * ov.w + (x - ov.x)) * 4;
      if (!ov.rgba[s + 3]) continue;
      const o = ((y - y0) * w + (x - x0)) * 4;
      out[o] = ov.rgba[s]; out[o + 1] = ov.rgba[s + 1]; out[o + 2] = ov.rgba[s + 2];
    }
  }
  return out;
}

let layer = null;
// 맵 전체 크기의 덧칠 그림. { rgba, mask, W, H, ledge, trees } — mask가 1인 픽셀만 기존 그림을 덮어씁니다.
// 맵 텍스처를 다 만든 뒤에는 releaseLayer()로 메모리를 돌려줍니다(다시 부르면 다시 만듭니다).
function* buildLayer() {
  const { mat, W, H } = rasterize();
  const n = W * H;
  const rgba = new Uint8ClampedArray(n * 4);
  const mask = new Uint8Array(n);
  const inRect = new Uint8Array(n); // 새 그림체 구역 안(1)
  const keepOld = new Uint8Array(n);
  const cls = new Uint8Array(n);
  const baseCls = new Uint8Array(n); // 높이 구역으로 바뀌기 전의 바닥 종류
  const zoneOf = new Int8Array(n).fill(-1);
  const ok = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
  const at = (x, y) => y * W + x;
  const clsAt = (x, y) => (ok(x, y) ? cls[at(x, y)] : CLS.none);
  const set = (j, c) => { rgba[j * 4] = c[0]; rgba[j * 4 + 1] = c[1]; rgba[j * 4 + 2] = c[2]; rgba[j * 4 + 3] = 255; mask[j] = 1; };
  const darken = (j, f) => { if (!mask[j]) return; for (let c = 0; c < 3; c++) rgba[j * 4 + c] = Math.round(rgba[j * 4 + c] * f); };
  const metersAt = (x, y) => toMeters(x + 0.5, y + 0.5);

  yield; // ── 여기까지 한 단계(나눠 그릴 때 쉬는 자리)
  // 1) 구역 안 픽셀: 구역 다각형을 그대로 채웁니다(픽셀 가운데 기준, rasterize와 같은 방식)
  for (const z of ZONES) for (const p of z.polys) fillPolygon(inRect, W, H, p.map(toWorld), 1);
  yield; // ── 여기까지 한 단계(나눠 그릴 때 쉬는 자리)
  // 2) 어느 AREAS 다각형이 칠한 자리인지(그리는 순서 = 배열 순서, rasterize와 같음)
  const areaOf = new Uint8Array(n);
  AREAS.forEach(([, poly], k) => fillPolygon(areaOf, W, H, poly.map(toWorld), k + 1));
  yield; // ── 여기까지 한 단계(나눠 그릴 때 쉬는 자리)
  // 3) 바닥 종류
  const bIds = new Set(B_BUILDING_IDS.map((id) => BUILDING_BASE + BUILDINGS.find((b) => b.id === id).index));
  const elevBoxes = elevZones.map((z) => {
    const px = z.poly.map(toWorld);
    return { z, x0: Math.floor(Math.min(...px.map((p) => p[0]))) - 1, x1: Math.ceil(Math.max(...px.map((p) => p[0]))) + 1, y0: Math.floor(Math.min(...px.map((p) => p[1]))) - 1, y1: Math.ceil(Math.max(...px.map((p) => p[1]))) + 1 };
  });
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const j = at(x, y);
      if (!inRect[j]) continue;
      const m = mat[j];
      const k = areaOf[j] - 1;
      let c = CLS.none;
      if (m >= BUILDING_BASE) c = bIds.has(m) ? CLS.building : CLS.none;
      else if (m === MAT.pave) c = OLD_X_AREAS.has(k) ? CLS.lawn : SAND_AREAS.has(k) ? CLS.sand : PLAZA_AREAS.has(k) ? CLS.plaza : k === FOUNTAIN_PAVE ? CLS.brick : CLS.pave;
      else if (m === MAT.road) c = CLS.road;
      else if (m === MAT.dirt || m === MAT.lawn) c = CLS.lawn;
      else if (m === MAT.grove) c = CLS.grove;
      else if (m === MAT.forest) c = CLS.forest;
      else if (m === MAT.steps) c = LAWN_STEP_AREAS.has(k) ? CLS.lawn : CLS.terrace;
      else if (m === MAT.outerRoad) c = CLS.asphalt;
      else if (m === MAT.parking) c = CLS.parking;
      else if (m === MAT.field) c = CLS.field;
      else if (m === MAT.track) c = CLS.track;
      else if (m === MAT.line) c = CLS.line;
      else if (m === MAT.court) c = CLS.court;
      else if (m === MAT.water) c = CLS.water;
      else if (m === MAT.crosswalk) c = CLS.crosswalk;
      cls[j] = c;
      baseCls[j] = c;
    }
  }
  // 사이버관 뒤편(12차): 잔디 띠에 곧은 보도 한 줄을 내고(일반 보도와 같은 벽돌무늬), 계단 · 높은 마당 · 상자 앞 띠 · 로비 자리는 화강석 바닥으로 둡니다(세부 그림은 8-3)
  {
    const CB = CYBER_BACK_PX;
    const fill = (r, c) => { for (let y = r.y0; y < r.y1; y++) for (let x = r.x0; x < r.x1; x++) { const j = at(x, y); if (ok(x, y) && inRect[j] && (cls[j] === CLS.lawn || cls[j] === CLS.grove)) { cls[j] = c; baseCls[j] = c; } } };
    fill(CB.path, CLS.pave);
    for (const r of [CB.apron, CB.stairs, CB.yard, CB.lobby]) fill(r, CLS.terrace);
  }
  // 도서관 뒤편(12차 2단계): 교수연구동 동쪽 면을 따라 잔디 위에 보도 한 줄(일반 보도와 같은 벽돌무늬 · 경계석은 6단계에서 자동). 화단은 8-4에서
  const facultyWalk = (() => {
    const F = FACULTY_WALK_PX, [[ax, ay], [bx, by]] = F.along;
    const len = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / len, uy = (by - ay) / len, nx = uy, ny = -ux; // (nx, ny) = 건물 바깥쪽(화면 오른쪽 위)
    const pt = (t, d) => [ax + (bx - ax) * t + nx * d, ay + (by - ay) * t + ny * d];
    return { F, pt, len, poly: [pt(F.t0, F.gap), pt(F.t0, F.gap + F.width), pt(F.t1, F.gap + F.width), pt(F.t1, F.gap)], bedPoly: [pt(F.t0, F.gap + F.width + 1), pt(F.t0, F.gap + F.width + 1 + F.bed), pt(F.t1, F.gap + F.width + 1 + F.bed), pt(F.t1, F.gap + F.width + 1)] };
  })();
  const walkBuf = new Uint8Array(n);
  fillPolygon(walkBuf, W, H, facultyWalk.poly, 1);
  fillPolygon(walkBuf, W, H, facultyWalk.bedPoly, 2);
  for (let j = 0; j < n; j++) if (walkBuf[j] === 1 && inRect[j] && cls[j] === CLS.lawn) { cls[j] = CLS.pave; baseCls[j] = CLS.pave; }
  // 도서관 ~ 교수연구동 사이 길(14차): 찻길 옆 잔디 띠 · 맵 바깥 틈을 넓은 벽돌무늬 보도로, 찻길에 붙은 띠는 가로수 화단(잔디 바탕)으로. 빵명장 골목 · 정면 앞도 보도로
  const libBack = new Uint8Array(n); // 1 보도 · 2 화단 · 3 빵명장 건물 · 4 데크 · 5 둥근 화단
  {
    const A = LIB_BACK_PX.area;
    for (let y = Math.max(0, A.y0 - 140); y < Math.min(H, A.y1); y++) for (let x = Math.max(0, A.x0); x < Math.min(W, A.x1); x++) {
      const j = at(x, y);
      if (!inRect[j]) continue;
      const f = libBackFinalPx(x, y);
      if (!f) continue;
      if (f === "building") { libBack[j] = 3; continue; }
      libBack[j] = f === "planter" ? 5 : f === "deck" ? 4 : f === "bed" ? 2 : 1;
      cls[j] = baseCls[j] = f === "bed" ? CLS.lawn : CLS.pave;
    }
  }
  // 본관 앞(12차 3단계): 보도 동쪽은 잔디로(지금까지 블록 포장 광장으로 그렸던 자리 — 그림만, 걷기 판정은 그대로). 판석 보도 · 그레이팅 · 자갈은 5-2에서
  const inM = (r, E, N) => E >= r.e0 && E < r.e1 && N >= r.n0 && N < r.n1;
  const eachM = (r, fn) => {
    const c = [[r.e0, r.n0], [r.e1, r.n0], [r.e1, r.n1], [r.e0, r.n1]].map(toWorld);
    const xa = Math.max(0, Math.floor(Math.min(...c.map((p) => p[0]))) - 1), xb = Math.min(W - 1, Math.ceil(Math.max(...c.map((p) => p[0]))) + 1);
    const ya = Math.max(0, Math.floor(Math.min(...c.map((p) => p[1]))) - 1), yb = Math.min(H - 1, Math.ceil(Math.max(...c.map((p) => p[1]))) + 1);
    for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) { const [E, N] = metersAt(x, y); if (inM(r, E, N)) fn(x, y, E, N, at(x, y)); }
  };
  const flat = (j) => inRect[j] && (cls[j] === CLS.pave || cls[j] === CLS.plaza || cls[j] === CLS.lawn);
  eachM(MAIN_FRONT_M.lawn, (x, y, E, N, j) => { if (flat(j) && !MAIN_FRONT_M.gravel.some((g) => inM(g, E, N))) { cls[j] = CLS.lawn; baseCls[j] = CLS.lawn; } });
  // 높이 구역(경사로 · 계단 · 스탠드): 걸을 수 있는 열린 바닥 위에만
  for (const { z, x0, x1, y0, y1 } of elevBoxes) {
    for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++) {
      for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) {
        const j = at(x, y);
        if (!OPEN_GROUND.has(cls[j]) || zoneOf[j] >= 0) continue;
        const [E, N] = metersAt(x, y);
        if (!pointInPolygon([E, N], z.poly)) continue;
        if (z.kind !== "sunken") cls[j] = z.kind === "stairs" && !stairPart(z, E, N) ? CLS.pave : CLS[z.kind]; // sunken: 그림은 8-2에서, 여기서는 턱만 뺌
        zoneOf[j] = z.k;
      }
    }
  }
  yield; // ── 여기까지 한 단계(나눠 그릴 때 쉬는 자리)
  // 4) 기존 가로수: 그림 전체가 새 그림체 바닥 위에 있으면 새 그림체로 다시 그리고, 구역 가장자리에 걸치면 기존 그림을 그대로 둡니다.
  const treesB = [];
  for (const [E, N, r] of cleanedTrees().kept) {
    const [cx, cy] = toWorld([E, N]);
    const R = r * PX_PER_M;
    const foot = [];
    let whole = true, any = false;
    for (let dy = -R; dy <= R + 2; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        if (dx * dx + dy * dy > R * R && dx * dx + (dy - 2) * (dy - 2) > R * R) continue;
        const px = Math.round(cx + dx), py = Math.round(cy + dy);
        if (!ok(px, py)) { whole = false; continue; }
        const c = cls[at(px, py)];
        // 새 그림체로 그리는 건물에 조금 걸친 나무는 새 그림체로 그립니다(건물 위에는 칠하지 않음). 구역 밖 · 기존 그림 건물에 걸치면 기존 그림 유지
        if (c === CLS.none) whole = false; else if (c !== CLS.building) any = true;
        foot.push(at(px, py));
      }
    }
    if (!any) continue;
    if (!whole) { for (const j of foot) keepOld[j] = 1; continue; }
    const base = at(Math.round(cx), Math.round(cy));
    if (cls[base] === CLS.building) continue; // 밑동이 건물 자리면 그리지 않음
    if (zoneOf[base] >= 0) continue; // 계단 · 스탠드 · 경사로 구역 위에 선 가로수는 새 그림체에서 뺌
    treesB.push({ cx, cy, R: R * 0.8, kind: areaOf[base] - 1 === AVENUE_PAVE ? "ginkgo" : "tree" });
  }

  yield; // ── 여기까지 한 단계(나눠 그릴 때 쉬는 자리)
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
  const stairsColor = (E, N, z) => {
    // 양옆의 낮은 화강석 옆벽: 밝은 윗면 + 안쪽 어두운 선
    const side = sideDist(z, E, N);
    if (side < STAIR_WALL_M - 0.6) return C.graniteLight;
    if (side < STAIR_WALL_M - 0.3) return C.graniteMid; // 13차: 옆벽의 보이는 옆면(밝은 윗면 → 중간 → 어두운 선)
    if (side < STAIR_WALL_M) return C.graniteDark;
    const tp = Math.floor((E * z.down[0] + N * z.down[1] - z.t0 - (z.flight?.[0] ?? 0)) * PX_PER_M) % TREAD_PX;
    return tp === 0 ? C.graniteLight : tp === TREAD_PX - 1 ? C.graniteDark : C.granite;
  };
  const seatingColor = (E, N) => {
    const d = distToPolyline(E, N, SEAT_TOP);
    const tier = Math.floor(d / TIER_M);
    const tp = Math.floor((d - tier * TIER_M) * PX_PER_M);
    const last = Math.floor(TIER_M * PX_PER_M) - 1;
    if (tp === 0) return C.graniteLight;
    if (tp >= last) return C.graniteDark;
    if (tp === last - 1) return C.graniteMid;
    return tier % 2 ? C.granite : C.curb;
  };
  const rampColor = (x, y, E, N, z, onRoad) => {
    // 계단이 아닌 완만한 경사로: 디딤판 없이 포장 그대로. 높은 쪽부터 밝음 → 보통 → 어두움의 또렷한 3단계, 양옆은 화강석 경계선
    // 옆 변(내려가는 방향과 37도 안쪽으로 나란한 변)은 밝은 화강석 2px + 어두운 선 1px, 위 · 아래 끝 변은 어두운 선 1px
    const side = sideDist(z, E, N, 0.6);
    if (side < 0.5) return C.curb;
    if (side < 0.85) return C.graniteMid; // 13차: 경계석의 보이는 옆면
    if (side < 1.15) return C.graniteDark;
    if (sideDist(z, E, N, 0.6, true) < 0.27) return C.graniteMid;
    const f3 = ((E * z.down[0] + N * z.down[1] - z.t0) / (z.t1 - z.t0 || 1)) * 3;
    const level = Math.max(0, Math.min(2, Math.floor(f3)));
    // 단계가 바뀌는 자리에 어두운 선 1px(색이 섞여 보이지 않게)
    if (f3 >= 1 && f3 < 3 && (f3 - Math.floor(f3)) * (z.t1 - z.t0) / 3 < 0.27) return C.graniteDark;
    const keys = onRoad ? ["roadRamp0", "roadRamp1", "roadRamp2"] : ["ramp0", "ramp1", "ramp2"];
    const base = C[keys[level]];
    return paveColor(x, y, base, base, base, C[(onRoad ? ["roadRampJoint0", "roadRampJoint1", "roadRampJoint2"] : ["rampJoint0", "rampJoint1", "rampJoint2"])[level]]);
  };
  // 정문 진입로 차도의 긴 변(노란 선 자리) · 가운데 선(화분 자리)
  const avenue = AVENUE_ROAD >= 0 ? (() => {
    const p = AREAS[AVENUE_ROAD][1];
    const a = [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2], b = [(p[3][0] + p[2][0]) / 2, (p[3][1] + p[2][1]) / 2];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    return { a, u, len, half: Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]) / 2 };
  })() : null;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const j = at(x, y);
      const c = cls[j];
      if (c === CLS.none || c === CLS.building || keepOld[j]) continue;
      switch (c) {
        case CLS.pave: {
          const axis = BAND_AXIS[areaOf[j] - 1];
          let band = false;
          if (axis) {
            const [E, N] = metersAt(x, y);
            const v = axis === "E" ? E : N;
            band = ((v % BAND_GAP_M) + BAND_GAP_M) % BAND_GAP_M < BAND_W_M;
          }
          set(j, band ? paveColor(x, y, C.band, C.band, C.band, C.bandJoint) : paveColor(x, y, C.pave, C.paveAlt, C.paveLight, C.paveJoint));
          break;
        }
        case CLS.plaza: set(j, paveColor(x, y, C.plaza, C.plazaAlt, C.plazaLight, C.plazaJoint)); break;
        case CLS.brick: set(j, paveColor(x, y, C.brick, C.brickAlt, C.brickLight, C.brickJoint)); break;
        case CLS.road: {
          if (avenue && areaOf[j] - 1 === AVENUE_ROAD) {
            const [E, N] = metersAt(x, y);
            const across = Math.abs((E - avenue.a[0]) * avenue.u[1] - (N - avenue.a[1]) * avenue.u[0]);
            if (across > avenue.half - 1.2 && across < avenue.half - 0.7) { set(j, C.yellowLine); break; } // 차도 가장자리 노란 선
          }
          set(j, paveColor(x, y, C.road, C.roadAlt, C.road, C.roadJoint));
          break;
        }
        case CLS.parking: set(j, x % 12 === 0 && y % 24 > 3 ? C.parkingLine : paveColor(x, y, C.road, C.roadAlt, C.road, C.roadJoint)); break;
        case CLS.asphalt: set(j, x % 12 < 5 && y % 12 === 6 ? C.asphaltDash : hash(x, y) < 0.06 ? C.asphaltDark : C.asphalt); break;
        case CLS.crosswalk: set(j, x % 6 < 3 ? C.fieldLine : C.asphalt); break;
        case CLS.lawn: set(j, lawnColor(x, y, C.lawn)); break;
        case CLS.grove: set(j, lawnColor(x, y, C.shade, C.lawn)); break;
        case CLS.forest: set(j, lawnColor(x, y, C.forestFloor, C.forestPatch)); break; // 빽빽한 숲(걷기 막힘): 짙은 잔디 바닥, 나무는 아래에서 성기게
        case CLS.sand: set(j, hash(x, y) < 0.12 ? C.sandDark : C.sand); break;
        case CLS.terrace: set(j, y % 6 === 0 ? C.graniteMid : y % 6 === 1 ? C.graniteLight : C.granite); break;
        case CLS.field: set(j, Math.floor(y / 16) % 2 ? C.turfDark : C.turf); break;
        case CLS.track: set(j, hash(x, y) < 0.05 ? C.trackDark : C.track); break;
        case CLS.line: set(j, C.fieldLine); break;
        case CLS.court: set(j, hash(x, y) < 0.05 ? C.courtDark : C.court); break;
        case CLS.water: set(j, (x + y * 2) % 9 === 0 || hash(x, y) < 0.05 ? C.waterLight : (x * 2 + y) % 13 < 2 ? C.waterDark : C.water); break;
        case CLS.stairs: { const [E, N] = metersAt(x, y); set(j, stairsColor(E, N, elevZones[zoneOf[j]])); break; }
        case CLS.seating: { const [E, N] = metersAt(x, y); set(j, seatingColor(E, N)); break; }
        case CLS.ramp: { const [E, N] = metersAt(x, y); set(j, rampColor(x, y, E, N, elevZones[zoneOf[j]], baseCls[j] === CLS.road)); break; }
        default: break;
      }
    }
  }
  yield; // ── 여기까지 한 단계(나눠 그릴 때 쉬는 자리)
  // 5-1) 잔디광장 X자 판석 돌길: 길 방향으로 나란한 돌 두 줄(크기 · 간격 일정, 줄끼리 반 칸 엇갈림). 잔디 위에만 놓입니다.
  const pathMask = new Uint8Array(n); // 돌길이 지나는 자리(돌 사이 틈 포함) — 나무 · 가로등이 피함
  {
    const X = LAWN_X_M;
    const lines = [[[X.e0, X.n1], [X.e1, X.n0]], [[X.e1, X.n1], [X.e0, X.n0]]].map(([p, q]) => {
      const a = toWorld(p), b = toWorld(q), len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return { a, ux: (b[0] - a[0]) / len, uy: (b[1] - a[1]) / len, len };
    });
    const box = [[X.e0, X.n0], [X.e1, X.n0], [X.e1, X.n1], [X.e0, X.n1]].map(toWorld);
    const bx0 = Math.max(0, Math.floor(Math.min(...box.map((p) => p[0]))) - 8), bx1 = Math.min(W - 1, Math.ceil(Math.max(...box.map((p) => p[0]))) + 8);
    const by0 = Math.max(0, Math.floor(Math.min(...box.map((p) => p[1]))) - 8), by1 = Math.min(H - 1, Math.ceil(Math.max(...box.map((p) => p[1]))) + 8);
    for (let y = by0; y <= by1; y++) {
      for (let x = bx0; x <= bx1; x++) {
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

  yield; // ── 여기까지 한 단계(나눠 그릴 때 쉬는 자리)
  // 5-2) 본관 앞 판석 보도(짙은 회색 화강석 판석 + 띄엄띄엄 밝은 블록) · 배수 그레이팅 띠 · 흰 자갈 띠(12차 3단계). 본관 열주 계단은 뒤 단계에서 이 위에 그려집니다
  {
    const MF = MAIN_FRONT_M;
    const frac = (v, s) => ((v % s) + s) % s;
    eachM(MF.walk, (x, y, E, N, j) => {
      if (!inRect[j] || (cls[j] !== CLS.pave && cls[j] !== CLS.plaza)) return;
      const iE = Math.floor(E / 1.5), iN = Math.floor((N + (iE % 2) * 1.2) / 2.4);
      const joint = frac(E, 1.5) < 0.3 || frac(N + (iE % 2) * 1.2, 2.4) < 0.3;
      const r = hash(iE * 7 + 3, iN * 5 + 11);
      set(j, joint ? C.bandJoint : r > 0.9 ? C.granite : r < 0.12 ? C.stoneLight : C.band);
    });
    eachM({ ...MF.grate, n1: Math.min(MF.grate.n1, MF.lawn.n1) }, (x, y, E, N, j) => {
      if (!inRect[j] || cls[j] === CLS.building || cls[j] === CLS.none) return;
      const t = (E - MF.grate.e0) / (MF.grate.e1 - MF.grate.e0);
      set(j, t < 0.22 || t > 0.78 ? C.graniteLight : frac(N, 0.9) < 0.35 ? C.stoneDark : C.rail); // 화강석 테두리 사이 짙은 쇠살
      if (cls[j] === CLS.lawn) { cls[j] = CLS.pave; baseCls[j] = CLS.pave; }
    });
    for (const gr of MF.gravel) eachM(gr, (x, y, E, N, j) => {
      if (!flat(j)) return;
      const r = hash(x * 3 + 1, y * 5 + 2);
      set(j, r > 0.8 ? C.graniteMid : r < 0.25 ? C.basin : C.curb);
      cls[j] = CLS.pave; baseCls[j] = CLS.pave;
    });
  }
  // 6) 경계석: 길과 잔디 · 물 사이 밝은 화강석 1px, 잔디가 화면 아래쪽이면 그 아래 1px 옆면
  const curbs = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const j = at(x, y);
      if (!mask[j] || !HARD.has(cls[j])) continue;
      const near = [clsAt(x - 1, y), clsAt(x + 1, y), clsAt(x, y - 1), clsAt(x, y + 1)];
      if (near.some((c) => GREEN.has(c) || c === CLS.water) || ((cls[j] === CLS.pave || cls[j] === CLS.plaza) && near.includes(CLS.road))) curbs.push([x, y]);
    }
  }
  for (const [x, y] of curbs) set(at(x, y), C.curb);
  for (const [x, y] of curbs) if (GREEN.has(clsAt(x, y + 1)) && mask[at(x, y + 1)]) set(at(x, y + 1), C.curbFace);

  yield; // ── 여기까지 한 단계(나눠 그릴 때 쉬는 자리)
  // 7) 높이 경계의 턱: 선 바로 아래(낮은 쪽 = 화면 아래)에 LEDGE_PX 높이의 면. 포장은 화강석 턱, 잔디는 잔디 경사면.
  //    계단 · 스탠드 · 경사로 구역 안, 건물 위, noLedge 구간(역사관)에는 그리지 않습니다.
  //    선이 화면에서 세로로 선 곳(면이 옆으로 보이는 곳)은 면 대신 2px 세로 선으로 그립니다.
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
      if (!mask[j] || keepOld[j] || zoneOf[j] >= 0 || !OPEN_GROUND.has(cls[j])) continue;
      if (!tops.has(x)) tops.set(x, new Set());
      tops.get(x).add(y);
    }
  }
  const ledge = []; // 테스트용: 턱 면이 덮은 [x, 맨 위 y, 맨 아래 y]
  for (const [x, ys] of tops) {
    const sorted = [...ys].sort((p, q) => p - q);
    for (let i = 0; i < sorted.length; ) {
      let k = i;
      while (k + 1 < sorted.length && sorted[k + 1] - sorted[k] <= 1) k++;
      const top = sorted[i];
      const green = GREEN.has(cls[at(x, top)]);
      if (k - i >= 3) {
        // 세로로 선 경계: 밝은 선 + 오른쪽 어두운 선
        for (let y = top; y <= sorted[k]; y++) {
          set(at(x, y), green ? C.slopeLight : C.graniteLight);
          if (ok(x + 1, y) && mask[at(x + 1, y)] && OPEN_GROUND.has(cls[at(x + 1, y)]) && !tops.get(x + 1)?.has(y)) set(at(x + 1, y), green ? C.slope : C.graniteMid);
        }
        i = k + 1;
        continue;
      }
      const bottom = top + LEDGE_PX - 1;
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

  yield; // ── 여기까지 한 단계(나눠 그릴 때 쉬는 자리)
  // 8) 건물(B방식): 지붕 = 바닥 모양을 위로 벽 높이만큼 올린 것과 바닥 모양이 겹치는 부분, 벽 = 나머지(화면 아래쪽 면)
  const sameMat = (id) => (x, y) => ok(x, y) && mat[at(x, y)] === id;
  const paintOn = (same) => (x, y, c) => {
    if (!ok(x, y) || !inRect[at(x, y)]) return;
    if (same(x, y) || (mask[at(x, y)] && !keepOld[at(x, y)] && cls[at(x, y)] !== CLS.none && cls[at(x, y)] !== CLS.building)) set(at(x, y), c);
  };
  // 문: 자리 · 판정은 그대로(campusV2.js doorOf). 화면 아래쪽 면의 문은 벽에 유리문으로, 옆 · 위쪽 면(화면에서 지붕 뒤로 가려지는 면)의 문은
  // 지붕 가장자리에 걸친 처마 + 진한 유리문 덩어리 + 문 앞 밝은 포장으로 표시합니다(그림만).
  const paintDoor = (b, same, canopy = "canopyTop") => {
    const d = doorOf(b);
    if (!d) return;
    const paint = paintOn(same);
    const face = d.fixed ? d.face : "down";
    if (face === "down") {
      const rect = doorArtOffsets("down", Boolean(d.fixed));
      for (let dy = rect.y0; dy <= rect.y1; dy++) {
        for (let dx = rect.x0; dx <= rect.x1; dx++) {
          const x = d.x + dx, y = d.y + dy;
          if (!same(x, y)) continue;
          const frame = dx === rect.x0 || dx === rect.x1 || dy === rect.y0;
          set(at(x, y), dy <= rect.y0 + 1 ? (dy === rect.y0 ? C[canopy] : C.canopyFace) : frame ? C.plinth : dx === 0 ? C.doorGap : dy === rect.y0 + 2 ? C.topGlass : C.doorGlass);
        }
      }
      // 문 앞 밝은 포장 2px
      for (let dx = rect.x0; dx <= rect.x1; dx++) for (let k = 1; k <= 2; k++) { const x = d.x + dx, y = d.y + k; if (!same(x, y)) paint(x, y, k === 2 ? C.graniteMid : C.graniteLight); }
      return;
    }
    if (face === "up") {
      // 건물 위쪽 면의 문: 지붕 위쪽 가장자리에 걸친 처마 + 유리문(위로 3px 내밂) + 문 앞 포장
      for (let k = -5; k <= 5; k++) {
        const x = d.x + k;
        for (let y = d.y - 6; y <= d.y - 4; y++) if (!same(x, y)) paint(x, y, y === d.y - 4 ? C.graniteMid : C.graniteLight);
        paint(x, d.y - 3, C[canopy]);
        paint(x, d.y - 2, C[canopy]);
        paint(x, d.y - 1, C.canopyFace);
        if (k === -5 || k === 5) continue;
        for (let y = d.y; y <= d.y + 5; y++) paint(x, y, k === -4 || k === 4 ? C.plinth : k === 0 ? C.doorGap : y === d.y ? C.topGlass : C.doorGlass);
      }
      return;
    }
    const out = face === "left" ? -1 : 1; // 건물 바깥쪽의 화면 방향
    for (let k = 4; k <= 6; k++) for (let y = d.y - 5; y <= d.y + 4; y++) { const x = d.x + out * k; if (!same(x, y)) paint(x, y, (y - d.y + 5) % 5 === 4 ? C.graniteMid : C.graniteLight); }
    for (let k = -8; k <= 3; k++) {
      const x = d.x + out * k;
      paint(x, d.y - 10, C[canopy]);
      paint(x, d.y - 9, C[canopy]);
      paint(x, d.y - 8, C.canopyFace);
      if (k === -8 || k === 3) { paint(x, d.y - 7, C.canopyFace); continue; }
      paint(x, d.y - 7, C.recess);
      // 유리문 덩어리: 진한 유리 + 가운데 가는 문틈, 흰 테두리는 쓰지 않음(일시정지 버튼처럼 보이지 않게)
      for (let y = d.y - 6; y <= d.y + 3; y++) paint(x, y, k === -7 || k === 2 ? C.plinth : k === -3 || k === -2 ? C.doorGap : y === d.y - 6 ? C.topGlass : C.doorGlass);
      paint(x, d.y + 4, C.plinth);
    }
    for (let k = -7; k <= 6; k++) { const x = d.x + out * k, y = d.y + 5; if (ok(x, y) && !same(x, y)) darken(at(x, y), 0.82); }
  };
  const groundShadow = (b, same) => {
    for (let x = Math.floor(b.box.x0); x <= b.box.x1; x++) {
      for (let y = Math.floor(b.box.y0); y <= b.box.y1; y++) {
        if (!same(x, y) || same(x, y + 1)) continue;
        [0.72, 0.8, 0.9].forEach((f, k) => { if (ok(x, y + 1 + k) && cls[at(x, y + 1 + k)] !== CLS.building && mat[at(x, y + 1 + k)] < BUILDING_BASE) darken(at(x, y + 1 + k), f); });
      }
    }
  };

  const overlays = []; // 바닥 텍스처가 아니라 별도 이미지로 올리는 그림(본관 탑): { key, x, y, w, h, rgba, baseY }
  const raisedJobs = []; // 솟은 덩어리는 모든 건물을 그린 뒤에 그립니다(다른 건물에 덮이지 않게)
  for (const id of B_BUILDING_IDS) {
    yield; // 건물 하나마다 쉼
    const b = BUILDINGS.find((q) => q.id === id);
    const spec = B_BUILDINGS[id];
    const mid = BUILDING_BASE + b.index;
    const same = sameMat(mid);
    const X0 = Math.max(0, Math.floor(b.box.x0) - 1), Y0 = Math.max(0, Math.floor(b.box.y0) - 1), X1 = Math.min(W - 1, Math.ceil(b.box.x1) + 1), Y1 = Math.min(H - 1, Math.ceil(b.box.y1) + 1);
    const bw = X1 - X0 + 1;
    // 덩어리(다각형) 번호: 탑처럼 솟은 덩어리(tower)가 겹치는 자리를 먼저 차지
    const first = (i) => Number(Boolean(spec.parts?.[i]?.tower || spec.parts?.[i]?.first)); // first: 겹치는 자리를 먼저 차지하는 덩어리(본관 가운데 블록 = 정면)
    const order = b.polysPx.map((_, i) => i).sort((p, q) => first(q) - first(p));
    const partBuf = new Int8Array(bw * (Y1 - Y0 + 1)).fill(-1);
    // 덩어리가 하나뿐이면 어느 픽셀이든 그 덩어리입니다(다각형 판정을 건너뜀 — 결과는 같음)
    const single = order.length === 1;
    for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
      if (!same(x, y)) continue;
      partBuf[(y - Y0) * bw + x - X0] = single ? order[0] : order.find((i) => pointInPolygon([x + 0.5, y + 0.5], b.polysPx[i])) ?? order[0];
    }
    const partAt = (x, y) => (x < X0 || y < Y0 || x > X1 || y > Y1 ? -1 : partBuf[(y - Y0) * bw + x - X0]);
    const heights = b.polysPx.map((_, i) => wallHeightOf(b, i));
    const partX = b.polysPx.map((poly) => [Math.round(Math.min(...poly.map((q) => q[0]))), Math.round(Math.max(...poly.map((q) => q[0])))]); // 덩어리마다 화면 x 범위
    const lows = b.polysPx.map((poly) => Math.round(poly.reduce((p, q) => (q[1] > p[1] ? q : p))[0])); // 덩어리마다 화면 맨 아래 꼭짓점 x
    const partSpec = (i) => spec.parts?.[i] ?? spec.parts?.[0] ?? spec;
    // 덩어리 사이의 좁은 틈(NOTCH_PX 이하) 바로 위는 벽으로 그리지 않고 지붕으로 봅니다(둥근 동과 긴 동이 만나는 자리의 작은 삼각형 벽 방지).
    const NOTCH_PX = 12;
    const overNotch = (x, y) => {
      let k = 1;
      while (k <= heights[0] + 2 && same(x, y + k)) k++; // 바닥선까지 내려감
      for (let d = 1; d <= NOTCH_PX; d++) if (same(x, y + k + d)) return true;
      return false;
    };
    // 지붕인지는 픽셀마다 여러 번(테두리 · 난간 판정) 묻기 때문에 한 번 계산한 답을 적어 둡니다(0 모름 · 1 아님 · 2 지붕). 계산식은 그대로
    const roofMemo = new Uint8Array(partBuf.length);
    const roofAt = (x, y) => {
      const p = partAt(x, y);
      if (p < 0) return false;
      const k = (y - Y0) * bw + x - X0;
      if (roofMemo[k]) return roofMemo[k] === 2;
      const r = partSpec(p).tower ? partAt(x, y + heights[p]) === p : same(x, y + heights[p]) || overNotch(x, y);
      roofMemo[k] = r ? 2 : 1;
      return r;
    };
    if (b.underground) {
      // 지하 건물(미네르바 컴플렉스): 땅 위에는 건물이 없습니다. polys[0] = 본관 앞 데크 계단(12/1 종헌 확인 — 예전에는 큰 유리 천창으로 그렸음),
      // polys[1] = 지하주차장 입구(아래 8-2에서 그림). 데크 계단: 서쪽(화면 위 · 높음) → 동쪽(화면 아래 · 낮음)으로 넓은 단, 단마다 밝은 윗면 + 어두운 앞면.
      const D = DECK_STEPS_M;
      const run = (D.e1 - D.e0) / D.steps, runPx = run * 3.64; // 단 하나의 깊이(m · 화면 px)
      for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
        if (!same(x, y) || !inRect[at(x, y)]) continue;
        const [E, N] = metersAt(x, y);
        if (E < D.e0 || E >= D.e1 || N < D.n0 || N >= D.n1) continue;
        const j = at(x, y);
        const i = Math.min(D.steps - 1, Math.floor((E - D.e0) / run)), f = (E - D.e0) / run - i;
        let c;
        if (N < D.n0 + D.wallS) c = N > D.n0 + D.wallS - 0.3 ? C.rail : N < D.n0 + 0.3 ? C.wallStoneShade : C.wallStone; // 남쪽 낮은 옆벽 + 검은 난간
        else if (N >= D.n1 - D.rampN) {
          // 북쪽 끝 완만한 경사로(단 없음): 3단계 띠 + 계단 쪽 가장자리 옆벽 선
// 13차(12/1 종헌): 계단과 확실히 다르게 — 디딤판 줄 대신 위(서쪽 · 밝음) → 아래(동쪽 · 어두움)로 5단계 명암, 경사 방향과 직각인 가는 미끄럼 방지 줄(두 줄씩),
          //   바깥쪽(북쪽) 가장자리에 검은 난간 + 화강석 옆벽: 옆벽의 보이는 면(남쪽 면)이 위에서 높고 아래로 갈수록 낮아지는 쐐기꼴
          const t = (E - D.e0) / (D.e1 - D.e0), dn = D.n1 - N, ds = N - (D.n1 - D.rampN);
          const wedge = (1 - t) * 1.5; // 옆벽 보이는 면의 높이(m): 위 1.5 → 아래 0
          const lv = Math.min(4, Math.floor(t * 5)), mixc = (a, b) => a.map((v, i) => Math.round((v + b[i]) / 2));
          const shade = [C.ramp0, mixc(C.ramp0, C.ramp1), C.ramp1, mixc(C.ramp1, C.ramp2), C.ramp2][lv];
          const g = (((E - D.e0) % 1.6) + 1.6) % 1.6;
          if (dn < 0.28) c = C.rail;
          else if (dn < 0.7) c = C.curb;
          else if (dn < 0.7 + wedge) c = dn > 0.7 + wedge - 0.3 ? C.wallStoneShade : C.wallStone;
          else if (ds < 0.3) c = C.rail;
          else if (ds < 0.6) c = C.wallStone;
          else c = g < 0.24 || (g > 0.5 && g < 0.74) ? shade.map((v) => Math.round(v * 0.8)) : shade;
        } else if (E >= D.block.e0 && E < D.block.e1 && N >= D.block.n0 && N < D.block.n1) c = E > D.block.e1 - 0.7 ? C.concreteShade : C.concrete; // 가운데 콘크리트 블록(동쪽 면이 어두움)
        else if (f * runPx >= runPx - 2.4) c = C.deckDark; // 단의 앞면(동쪽 끝 2~3px)
        else if (f * runPx >= runPx - 3.4) c = C.deckLight; // 디딤판 모서리의 밝은 선
        else if (D.glass.includes(i) && f * runPx < 1.6) c = hash(Math.floor(N * 2), i) > 0.7 ? C.mainGlassLight : C.mainGlass; // 단 안쪽의 얇은 청록 유리 띠(미네르바 천창)
        else c = Math.abs(N * 0.7 - Math.round(N * 0.7)) < 0.09 && hash(Math.round(N * 0.7), i * 3 + 1) > 0.45 ? C.deckLine : C.deck; // 판자 결(드물게)
        set(j, c);
      }
      continue;
    }
    // 벽 바닥선의 기울기로 넓은 면(front) · 좁은 면(side)을 나눕니다: 오른쪽으로 갈수록 가파르게 내려가는 면이 좁은 면
    const bottomNear = (x, y, p) => { for (let d = 0; d <= 8; d++) for (const s of [-1, 1]) { const yy = y + d * s; if (partAt(x, yy) === p && partAt(x, yy + 1) !== p) return yy; } return null; };
    const faceCache = new Map();
    const faceOf = (x, yb, p) => {
      const key = (p << 24) | ((x - X0) << 12) | (yb - Y0);
      if (faceCache.has(key)) return faceCache.get(key);
      const l = bottomNear(x - 2, yb, p), r = bottomNear(x + 2, yb, p);
      const slope = l !== null && r !== null ? (r - l) / 4 : l !== null ? (yb - l) / 2 : r !== null ? (r - yb) / 2 : 0;
      const face = slope > 0.9 ? "side" : "front";
      faceCache.set(key, face);
      return face;
    };
    const eaves = [];
    for (let y = Y0; y <= Y1; y++) {
      for (let x = X0; x <= X1; x++) {
        if (!same(x, y) || !inRect[at(x, y)]) continue;
        const j = at(x, y);
        if (!same(x - 1, y) || !same(x + 1, y) || !same(x, y - 1) || !same(x, y + 1)) { set(j, C.outline); continue; }
        const p = partAt(x, y);
        const ps = partSpec(p);
        const Hh = heights[p];
        if (roofAt(x, y)) {
          // 지붕(위에서 본 면): 벽과 만나는 아래쪽 2px는 처마 윗면, 그 밖의 둘레는 테두리 1px + 난간 + 안쪽 그늘 1px
          const roof = ps.roof ?? spec.roof ?? {};
          if (!roofAt(x, y + 1) || !roofAt(x, y + 2)) { set(j, C[roof.eave ?? "eave"]); continue; }
          const ring = (r) => [[r, 0], [-r, 0], [0, r], [0, -r]].every(([dx, dy]) => roofAt(x + dx, y + dy));
          if (roof.art) {
            // 지붕 무늬 함수(일반대학원): 가장자리에서 안쪽으로 몇 px(d)인지와, 가장 가까운 가장자리를 따라가는 자리(s)를 넘김
            const far = (dx, dy) => { let r = 1; while (r <= 24 && roofAt(x + dx * r, y + dy * r)) r++; return r; };
            const dh = Math.min(far(-1, 0), far(1, 0)), dv = Math.min(far(0, -1), far(0, 1));
            const art = roof.art({ d: Math.min(dh, dv), s: dh <= dv ? y : x, rx: x - Math.ceil(b.box.x0), ry: y - Math.ceil(b.box.y0), hash });
            if (art) { set(j, C[art]); continue; }
          }
          if (!ring(1)) { set(j, C.roofEdge); continue; }
          if (!ring(3)) { set(j, C[roof.rim ?? "roofRim"]); continue; }
          if (!ring(4)) { set(j, C[roof.shade ?? "roofShade"]); continue; }
          let c = null;
          if (roof.features) {
            const [E, N] = metersAt(x, y);
            const inBox = ([e0, e1, n0, n1]) => E >= e0 && E < e1 && N >= n0 && N < n1;
            const panel = roof.features.panels?.find(inBox);
            if (panel) {
              const edge = E - panel[0] < 0.3 || panel[1] - E < 0.3 || N - panel[2] < 0.3 || panel[3] - N < 0.3;
              c = edge || Math.abs(E - (panel[0] + panel[1]) / 2) < 0.14 ? C.solarLine : C.solar;
            } else {
              const unit = roof.features.units?.find(inBox);
              if (unit) c = E + 0.3 >= unit[1] || N - 0.3 < unit[2] ? C.roofEdge : C.unit;
            }
          }
          if (!c && !roof.features) {
            // 넓은 지붕이 밋밋하지 않게 작은 설비 상자를 드문드문(자리 고정)
            const gx = Math.floor(x / 44), gy = Math.floor(y / 38);
            if (hash(gx * 3 + b.index * 17, gy * 5 + 7) < 0.34) {
              const ux = gx * 44 + 10 + Math.floor(hash(gx + 5, gy + b.index) * 18), uy = gy * 38 + 9 + Math.floor(hash(gx + b.index, gy + 11) * 14);
              // 상자 전체가 지붕 안쪽(가장자리에서 9px 넘게)에 들어올 때만 그립니다(잘린 조각 방지)
              if (x >= ux && x < ux + 8 && y >= uy && y < uy + 6 && [[13, 0], [-9, 0], [0, 12], [0, -9], [13, 12], [-9, 12], [13, -9], [-9, -9]].every(([dx, dy]) => roofAt(ux + dx, uy + dy))) {
                c = x === ux + 7 || y === uy + 5 ? C.roofEdge : y === uy ? C.roofRim : C.unit;
              }
            }
          }
          set(j, c ?? (hash(x, y) < 0.05 ? C[roof.speck ?? "roofSpeck"] : C[roof.base ?? "roofBase"]));
          continue;
        }
        // 벽: v = 바닥에서 위로 몇 px
        let v = 0;
        while (v < Hh && partAt(x, y + v + 1) === p) v++;
        const c = C[wallColor(spec, ps, { x, y, v, H: Hh, face: faceOf(x, y + v, p), cornerX: lows[p], hash, box: b.box, door: doorOf(b), part: p, px0: partX[p][0], px1: partX[p][1] }) ?? "wallWhite"];
        set(j, c);
        if (v >= Hh - 2) eaves.push([x, y, c]);
      }
    }
    // 처마는 벽보다 2px 바깥으로: 벽 끝(건물 윤곽 1px)과 그 밖 땅 2px를 처마 색으로
    if (spec.eaveOverhang !== false) {
      const paint = paintOn(same);
      for (const [x, y, c] of eaves) {
        for (const dir of [-1, 1]) {
          if (same(x + dir, y) && same(x + 2 * dir, y)) continue;
          for (let k = 1, outside = 0; k <= 4 && outside < 2; k++) {
            const px = x + dir * k;
            if (!ok(px, y) || !inRect[at(px, y)]) break;
            if (same(px, y)) { set(at(px, y), c); continue; }
            if (!mask[at(px, y)] || keepOld[at(px, y)] || cls[at(px, y)] === CLS.none || cls[at(px, y)] === CLS.building) break;
            paint(px, y, c);
            outside += 1;
          }
        }
      }
    }
    groundShadow(b, same);
    paintDoor(b, same, spec.canopy);
    // 옆면 문 앞 계단(교수학습개발원): 문 바깥쪽 땅에 세로 줄무늬 화강석 단. 그림만
    if (spec.sideSteps) {
      const d = doorOf(b);
      if (d && d.fixed && (d.face === "left" || d.face === "right")) {
        const out = d.face === "left" ? -1 : 1;
        const paint = paintOn(same);
        for (let k = 4; k <= 13; k++) for (let y = d.y - 7; y <= d.y + 6; y++) {
          const x = d.x + out * k;
          if (same(x, y)) continue;
          paint(x, y, y === d.y - 7 || y === d.y + 6 ? C.curb : k % 3 === 0 ? C.graniteDark : k % 3 === 1 ? C.graniteLight : C.granite);
        }
      }
    }
    // 본관 열주: 벽보다 화면 아래로 out px 튀어나온 부분(기단 · 기둥 아랫부분)과 그 앞 밝은 화강석 낮은 계단 steps단을 벽 앞 땅에 그립니다.
    // 줄마다 벽 바닥선을 그대로 따라 내려가므로 가로선이 정면 벽과 같은 기울기가 됩니다. 그림만 — 걷기 판정은 그대로
    if (spec.frontPortico) {
      const d = doorOf(b);
      const { out, half, steps, color, anyGround } = spec.frontPortico;
      if (d) for (let dx = -half - steps * 2; dx <= half + steps * 2; dx++) {
        const x = d.x + dx;
        let yb = null;
        for (let y = d.y + 40; y >= d.y - 40; y--) if (same(x, y) && !same(x, y + 1)) { yb = y; break; }
        if (yb === null) continue;
        for (let k = 1; k <= out + steps * 3; k++) {
          const j = ok(x, yb + k) ? at(x, yb + k) : -1;
          if (j < 0 || !mask[j] || keepOld[j] || !(anyGround ? OPEN_GROUND.has(cls[j]) : HARD.has(cls[j]))) continue;
          if (k <= out) { const c = color(dx, out - k); if (c) set(j, C[c]); continue; }
          const stepNo = Math.floor((k - out - 1) / 3);
          if (Math.abs(dx) > half + stepNo * 2) continue;
          set(j, (k - out - 1) % 3 === 2 ? C.graniteDark : C.graniteLight); // 단마다 밝은 디딤판 2px + 어두운 챌면 1px
        }
      }
    }
    // 사이버관 정면 광장: 금색 글자 줄이 있는 화강석 간판 벽 + 은색 뾰족한 금속 조형물(작게 세워 놓는 물체, 그림만)
    if (spec.plaza) {
      const d = doorOf(b);
      const spot = (x, y, c) => { if (ok(x, y) && mask[at(x, y)] && !keepOld[at(x, y)] && OPEN_GROUND.has(cls[at(x, y)])) set(at(x, y), c); };
      if (d && spec.plaza.signWall) {
        const [ox, oy] = [d.x + spec.plaza.signWall[0], d.y + spec.plaza.signWall[1]];
        for (let yy = 0; yy < 7; yy++) for (let xx = 0; xx < 22; xx++) {
          const mark = (xx - 4) ** 2 + (yy - 3) ** 2 <= 2.3; // 작은 남색 원형 마크
          const line = (yy === 4 && xx >= 8 && xx <= 18) || (yy === 2 && xx >= 8 && xx <= 15); // 금색 가는 가로줄 2개(글자 대신)
          spot(ox + xx, oy - yy, yy === 6 ? C.graniteLight : yy === 0 ? C.graniteDark : xx === 21 ? C.graniteMid : mark ? C.mainNavy : line ? C.gold : C.granite);
        }
        for (let xx = 0; xx < 23; xx++) if (ok(ox + xx, oy + 1) && mask[at(ox + xx, oy + 1)]) darken(at(ox + xx, oy + 1), 0.8);
      }
      if (d && spec.plaza.sculpture) {
        const [ox, oy] = [d.x + spec.plaza.sculpture[0], d.y + spec.plaza.sculpture[1]];
        // 받침 + 위로 갈수록 가늘어지는 은색 뾰족한 조형물(밝은 면 · 어두운 면)
        for (let xx = -3; xx <= 3; xx++) { spot(ox + xx, oy, C.graniteDark); spot(ox + xx, oy - 1, C.granite); }
        for (let k = 2; k <= 15; k++) { const wHalf = k < 6 ? 2 : k < 11 ? 1 : 0; for (let xx = -wHalf; xx <= wHalf; xx++) spot(ox + xx + (k > 9 ? 1 : 0), oy - k, xx > 0 ? C.cySilverDark : C.cySilver); }
        spot(ox - 2, oy - 7, C.cySilverDark); spot(ox - 3, oy - 5, C.cySilver); spot(ox - 3, oy - 4, C.cySilverDark);
        for (let xx = -3; xx <= 4; xx++) if (ok(ox + xx, oy + 1) && mask[at(ox + xx, oy + 1)]) darken(at(ox + xx, oy + 1), 0.8);
      }
    }
    // 덩어리 사이에 갇힌 작은 땅(국제관 원통 · 막대 · 연결부 사이 잔디 틈)을 지붕으로 메움. 그림만 — 재질 · 걷기 판정은 그대로(둘러싸여 닿을 수 없는 자리)
    if (spec.fillGaps) {
      const reach = new Uint8Array(bw * (Y1 - Y0 + 1));
      const stack = [];
      for (let x = X0; x <= X1; x++) stack.push([x, Y0], [x, Y1]);
      for (let y = Y0; y <= Y1; y++) stack.push([X0, y], [X1, y]);
      while (stack.length) {
        const [x, y] = stack.pop();
        if (x < X0 || y < Y0 || x > X1 || y > Y1 || same(x, y)) continue;
        const k = (y - Y0) * bw + x - X0;
        if (reach[k]) continue;
        reach[k] = 1;
        stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
      }
      const R = spec.fillGaps;
      for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
        if (same(x, y) || reach[(y - Y0) * bw + x - X0] || !ok(x, y) || !inRect[at(x, y)]) continue;
        const j = at(x, y);
        set(j, hash(x, y) < 0.05 ? C[R.speck] : C[R.base]);
        cls[j] = CLS.building;
        // 메운 자리 둘레 3px 안의 지붕 윤곽 · 처마 · 테두리 줄은 그 덩어리의 지붕 바탕으로(이음매가 선으로 남지 않게)
        for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
          const xx = x + dx, yy = y + dy;
          if (!same(xx, yy) || !inRect[at(xx, yy)]) continue;
          const rf = partSpec(partAt(xx, yy)).roof ?? R;
          set(at(xx, yy), hash(xx, yy) < 0.05 ? C[rf.speck ?? R.speck] : C[rf.base ?? R.base]);
        }
      }
      // 바깥으로 열린 좁은 홈(정문 옆: 원통 벽 끝 · 연결부 사이의 잔디 삼각형): 세 방향 이상(8px 안)이 이 건물인 잔디 칸은 정문 앞과 같은 화강석 포장으로
      const hits = (x, y) => [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => { for (let r = 1; r <= 8; r++) if (same(x + dx * r, y + dy * r)) return true; return false; }).length;
      for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
        if (same(x, y) || !ok(x, y) || !inRect[at(x, y)] || !GREEN.has(cls[at(x, y)]) || hits(x, y) < 3) continue;
        set(at(x, y), y % 5 === 4 ? C.graniteMid : C.graniteLight);
        cls[at(x, y)] = CLS.pave;
      }
    }
    if (spec.raised) raisedJobs.push({ b, spec });
  }
  // 8-1) 솟은 덩어리(본관 탑 · 파빌리온): 건물 지붕 위에 선 더 높은 상자. 바닥 모양 T를 위로 base · top px 올려 벽(그 사이)과 지붕(top)을 그립니다.
  //      건물 바닥 모양 밖(뒤쪽 땅 · 다른 덩어리 지붕)까지 덮을 수 있고, 덮은 자리는 나무 · 소품이 그려지지 않게 건물로 표시합니다.
  for (const { b, spec } of raisedJobs) {
    for (const rv of spec.raised) {
      const T = raisedShape(rv);
      const xa = Math.floor(Math.min(...T.map((p) => p[0]))), xb = Math.ceil(Math.max(...T.map((p) => p[0])));
      const ya = Math.floor(Math.min(...T.map((p) => p[1]))), yb2 = Math.ceil(Math.max(...T.map((p) => p[1])));
      const topY = new Map(), botY = new Map();
      for (let x = xa; x <= xb; x++) for (let y = ya; y <= yb2; y++) if (pointInPolygon([x + 0.5, y + 0.5], T)) { if (!topY.has(x)) topY.set(x, y); botY.set(x, y); }
      let cx, half;
      if (rv.polyM) {
        // 돌아간 건물(화면에 반듯한 사각형): 벽 가운데 · 반폭은 실제로 칠해지는 칸에서
        const xs = [...botY.keys()];
        cx = Math.round((Math.min(...xs) + Math.max(...xs) + 1) / 2); half = Math.round((Math.max(...xs) - Math.min(...xs) + 1) / 2);
      } else {
        const [e0, e1, n0, n1] = rv.poly;
        const [fcx] = toWorld([e1, (n0 + n1) / 2]); // 정면(동쪽 면) 가운데의 화면 x
        cx = Math.round(fcx); half = Math.round(((n1 - n0) * PX_PER_M * Math.sin((65.6 * Math.PI) / 180)) / 2);
      }
      // 긴 그림자(높은 건물): 바닥 모양을 dir 방향으로 len px 끌어 땅 · onto 건물(지붕)을 어둡게 — 그 밖의 건물은 건드리지 않음.
      //   신관(12/2 18차 손질): 위쪽(살짝 오른쪽)으로 길게 — 바로 위 일반대학원 지붕에 드리워 신관의 높이가 보이게
      if (rv.shadow?.dir) {
        const S = rv.shadow, onto = new Set((S.onto ?? []).map((id) => BUILDING_BASE + BUILDINGS.find((q) => q.id === id).index));
        const done = new Uint8Array(W * H);
        for (const [x, bot] of botY) for (let y = topY.get(x); y <= bot; y++) for (let d = 1; d <= S.len; d++) {
          const sx = Math.round(x + d * S.dir[0]), sy = Math.round(y + d * S.dir[1]);
          if (!ok(sx, sy)) continue;
          const j = at(sx, sy);
          if (done[j] || pointInPolygon([sx + 0.5, sy + 0.5], T)) continue;
          const ground = cls[j] !== CLS.building && mat[j] < BUILDING_BASE;
          if (!ground && !onto.has(mat[j])) continue;
          // 끝 fade px는 옅게(바닥 모양 위쪽 끝에서 그림자 방향으로 잰 거리)
          const far = (topY.get(x) - sy) / Math.abs(S.dir[1]) > S.len - (S.fade ?? 8);
          done[j] = 1;
          darken(j, far ? 0.88 : onto.has(mat[j]) ? 0.74 : 0.8);
        }
      } else if (rv.shadow) {
        const xr = Math.max(...botY.keys());
        for (const [x, bot] of botY) { if (x !== xr) continue; const top = topY.get(x);
          for (let d = 1; d <= rv.shadow.len; d++) for (let y = top; y <= bot; y++) { const sx = x + d, sy = Math.round(y - d * rv.shadow.rise); if (ok(sx, sy) && cls[at(sx, sy)] !== CLS.building && mat[at(sx, sy)] < BUILDING_BASE) darken(at(sx, sy), d > rv.shadow.len - 8 ? 0.9 : 0.8); } }
      }
      const Hh = rv.top - rv.base;
      const kind = (x, y) => { // 0 없음 · 1 벽 · 2 지붕
        if (!botY.has(x)) return 0;
        const bot = botY.get(x), top = topY.get(x);
        if (y + rv.top >= top && y + rv.top <= bot) return 2;
        if (y + rv.top > bot && y + rv.base <= bot) return 1;
        return 0;
      };
      const roof = rv.roof ?? {};
      // sprite: 바닥 그림에 칠하지 않고 따로 떼어 둡니다(장면이 이미지로 올리고 깊이를 밑변 y로 정함)
      let ov = null;
      if (rv.sprite) {
        const g = raisedBox(rv);
        ov = { key: rv.sprite, x: g.x, y: g.y, w: g.w, h: g.h, baseY: g.baseY, rgba: new Uint8ClampedArray(g.w * g.h * 4) };
        overlays.push(ov);
      }
      for (let x = xa; x <= xb; x++) {
        if (!botY.has(x)) continue;
        const bot = botY.get(x), top = topY.get(x);
        const slope = ((botY.get(x + 2) ?? bot) - (botY.get(x - 2) ?? bot)) / 4;
        const face = slope > 0.9 ? "side" : "front";
        for (let y = top - rv.top; y <= bot - rv.base; y++) {
          const k = kind(x, y);
          if (!k || !ok(x, y) || !inRect[at(x, y)]) continue;
          const j = at(x, y);
          let c;
          if (!kind(x - 1, y) || !kind(x + 1, y) || !kind(x, y - 1) || (ov && !kind(x, y + 1))) c = C.outline;
          else if (k === 2) {
            const lowEdge = kind(x, y + 1) !== 2 || kind(x, y + 2) !== 2;
            const rim = [[2, 0], [-2, 0], [0, -2]].some(([ax, ay]) => kind(x + ax, y + ay) !== 2);
            c = lowEdge ? C[roof.eave ?? "eave"] : rim ? C[roof.rim ?? "roofRim"] : hash(x, y) < 0.05 ? C[roof.speck ?? "roofSpeck"] : C[roof.base ?? "roofBase"];
          } else c = C[rv.facade({ x, y, v: bot - rv.base - y, H: Hh, face, cx, half, hash }) ?? "mainIvory"];
          if (ov) { const o = ((y - ov.y) * ov.w + (x - ov.x)) * 4; ov.rgba[o] = c[0]; ov.rgba[o + 1] = c[1]; ov.rgba[o + 2] = c[2]; ov.rgba[o + 3] = 255; continue; }
          set(j, c);
          cls[j] = CLS.building;
        }
      }
    }
    // 지붕 위 가는 국기 게양대(작게): 흰 깃대 + 2px 깃발. 지난번에 뺀 깃발 PNG와는 다른, 지붕 위 장식입니다.
    const blockH = spec.flagpoles ? wallHeightOf(b, 1) : 0;
    (spec.flagpoles ?? []).forEach(([E, N], i) => {
      const [fx, fy0] = toWorld([E, N]).map(Math.round);
      const fy = fy0 - blockH;
      for (let k = 0; k <= 9; k++) if (ok(fx, fy - k)) set(at(fx, fy - k), C.lampPole);
      const flag = [C.fieldLine, C.mainNavy, C.fieldLine][i % 3], flag2 = [C.heart, C.mainNavy, C.mainGlass][i % 3];
      for (const [ax, ay, col] of [[1, -9, flag], [2, -9, flag], [3, -9, flag2], [1, -8, flag], [2, -8, flag2], [3, -8, flag]]) if (ok(fx + ax, fy + ay)) set(at(fx + ax, fy + ay), col);
    });
  }

  // 8-1b) 신관 앞마당(12/2 18차, 그림만): 회색 판석(큰 판 12×8px, 줄눈) + 운동장 쪽 붉은 벽돌 계단식 단(왼쪽으로 갈수록 낮음: 단마다 밝은 윗면 + 어두운 앞선) + 작은 관목 화단
  {
    const F = NEWHALL_FRONT_PX, S = F.slab, K = F.brick;
    for (let y = K.y0; y < S.y1; y++) for (let x = K.x0; x < S.x1; x++) {
      if (!ok(x, y)) continue;
      const j = at(x, y);
      if (cls[j] !== CLS.pave || mat[j] !== MAT.pave) continue;
      if (x < K.x1) {
        const sx = (x - K.x0) % K.stepPx;
        set(j, sx === 0 ? C.nhBrickDark : sx === 1 ? C.nhBrickLight : (y + Math.floor((x - K.x0) / K.stepPx) * 2) % 4 === 0 || (x * 3 + y) % 7 === 0 ? C.nhBrickDark : C.nhBrick);
      } else {
        const gx = (x - S.x0) % 12, gy = (y - S.y0 + (Math.floor((x - S.x0) / 12) % 2) * 4) % 8;
        set(j, gx === 0 || gy === 0 ? C.stoneDark : hash(Math.floor((x - S.x0) / 12), Math.floor((y - S.y0) / 8) + 5) > 0.7 ? C.stoneLight : C.stone);
      }
    }
    for (const [px, py] of F.planters) for (let dy = -3; dy <= 3; dy++) for (let dx = -4; dx <= 4; dx++) {
      if (!ok(px + dx, py + dy) || cls[at(px + dx, py + dy)] !== CLS.pave) continue;
      const edge = Math.abs(dx) === 4 || Math.abs(dy) === 3;
      set(at(px + dx, py + dy), edge ? C.curb : (dx + dy) % 3 === 0 ? C.canopyLight : dy > 0 ? C.canopy : C.canopyMid);
    }
  }
  yield; // ── 여기까지 한 단계(나눠 그릴 때 쉬는 자리)
  // 8-2) 땅보다 내려간 자리(지하주차장 경사로 · 미네르바 입구 마당). 바닥을 깊이만큼 화면 아래로 내려 그려, 서쪽 끝 벽(카메라를 향한 면)과
  //      북쪽 옆벽의 앞면이 드러나게 합니다(안쪽으로 갈수록 옆벽 앞면이 넓어짐). 남쪽 옆벽에 가려지는 바닥은 그리지 않습니다.
  const canPot = (E, N) => { const [x, y] = toWorld([E, N]).map(Math.round); return ok(x, y) && mask[at(x, y)] && cls[at(x, y)] !== CLS.building && cls[at(x, y)] !== CLS.none; };
  const PXM_Y = 3.64; // 동쪽으로 1m = 화면 아래로 약 3.64px
  // Rm: 훑어볼 범위(미터 사각형), wallE: 서쪽 끝 벽의 E, dWest: 그 벽에서의 깊이, pit(E, N): 그 점의 깊이(px) 또는 null(밖)
  const drawPit = (Rm, wallE, dWest, pit, floorColor, westWall, sideColor) => {
    const cs = [[Rm.e0, Rm.n0], [Rm.e1, Rm.n0], [Rm.e1, Rm.n1], [Rm.e0, Rm.n1]].map(toWorld);
    const xa = Math.floor(Math.min(...cs.map((p) => p[0]))), xb = Math.ceil(Math.max(...cs.map((p) => p[0])));
    const ya = Math.floor(Math.min(...cs.map((p) => p[1]))), yb3 = Math.ceil(Math.max(...cs.map((p) => p[1])));
    for (let y = ya; y <= yb3; y++) for (let x = xa; x <= xb; x++) {
      if (!ok(x, y) || !inRect[at(x, y)]) continue;
      const [E, N] = metersAt(x, y);
      if (pit(E, N) === null) continue;
      const h = dWest - (E - wallE) * PXM_Y; // 서쪽 벽 면이면 바닥에서 위로 몇 px(> 0)
      set(at(x, y), h > 0 ? westWall(x, Math.ceil(h), N) : sideColor(E, N));
      cls[at(x, y)] = CLS.building;
    }
    for (let y = ya; y <= yb3; y++) for (let x = xa; x <= xb; x++) {
      const [E, N] = metersAt(x, y);
      const d = pit(E, N);
      if (d === null) continue;
      const Y = y + d;
      if (!ok(x, Y) || !inRect[at(x, Y)]) continue;
      if (pit(...metersAt(x, Y)) === null) continue; // 앞쪽 옆벽 뒤에 가려지는 바닥 · 밖으로 나가는 바닥은 그리지 않음
      set(at(x, Y), floorColor(E, N, x, Y));
    }
    // 이 자리에 걸친 가로수는 그리지 않음
    for (let i = treesB.length - 1; i >= 0; i--) { const [E, N] = toMeters(treesB[i].cx, treesB[i].cy); if (E > Rm.e0 - 3 && E < Rm.e1 + 3 && N > Rm.n0 - 4 && N < Rm.n1 + 5) treesB.splice(i, 1); }
  };
  const putAt = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (ok(x, y) && inRect[at(x, y)] && !keepOld[at(x, y)]) { set(at(x, y), c); cls[at(x, y)] = CLS.building; } };
  const potAt = (E, N) => { const [x, y] = toWorld([E, N]).map(Math.round); for (const [ax, ay, c] of [[0, 0, C.pot], [1, 0, C.potDark], [0, -1, C.canopyLight], [1, -1, C.canopy], [0, -2, C.canopyMid], [1, -2, C.canopyLight]]) putAt(x + ax, y + ay, c); };
  {
    // 지하주차장 입구: 큰길 쪽(동쪽)에서 본관 쪽(서쪽)으로 내려가는 차량 경사로. 서쪽 끝 = 카메라를 향해 열린 터널 입구. 전부 걸을 수 없는 자리(판정 그대로)
    const P = PARKING_RAMP_M;
    const depthAt = (E) => Math.round(P.depthPx * Math.min(1, Math.max(0, (P.e1 - 1.5 - E) / (P.e1 - 1.5 - P.e0 - 2))));
    drawPit(P, P.e0, depthAt(P.e0), (E, N) => (E >= P.e0 && E < P.e1 && N >= P.n0 && N < P.n1 ? depthAt(E) : null),
      (E, N) => {
        if (N < P.n0 + 0.45 || N > P.n1 - 0.45) return C.warn; // 가장자리 노란 줄
        if (E < P.e0 + 1.4) return Math.floor(N * 1.5) % 2 ? C.warn : C.tunnel; // 입구 앞 바닥 경고 줄
        return [C.rampP3, C.rampP2, C.rampP1, C.rampP0][Math.min(3, Math.floor(((E - P.e0) / (P.e1 - P.e0)) * 4))]; // 안쪽으로 갈수록 어두운 4단계 띠
      },
      (x, h, N) => (N < P.n0 + 0.8 || N > P.n1 - 0.8 ? C.wallStoneShade : h >= P.depthPx - 3 && h <= P.depthPx - 2 && x % 6 === 2 ? C.tunnelLamp : C.tunnel), // 터널 입구 + 천장 불빛
      (E, N) => (N > P.n1 - 0.35 ? C.wallStone : C.wallStoneShade));
    // 입구 위 진회색 띠 간판(서쪽 끝 땅 위, 벽 바닥선 기울기를 따름) + 가운데 노란 "P" + 양옆 작은 흰 점(OUT · IN)
    const a = toWorld([P.e0, P.n0]), bq = toWorld([P.e0, P.n1]);
    const steps = Math.ceil(bq[0] - a[0]);
    const GLYPH_P = ["111", "101", "111", "100", "100"];
    for (let s = 0; s <= steps; s++) {
      const x = Math.round(a[0] + s), y = Math.round(a[1] + ((bq[1] - a[1]) * s) / steps);
      for (let k = 1; k <= 7; k++) putAt(x, y - k, k === 7 ? C.wallStone : C.signBand);
      const mid = Math.round(steps / 2);
      const gx = s - (mid - 1);
      if (gx >= 0 && gx < 3) for (let r = 0; r < 5; r++) if (GLYPH_P[r][gx] === "1") putAt(x, y - 6 + r, C.signP);
      if (s === mid - 9 || s === mid - 7 || s === mid + 8 || s === mid + 10) putAt(x, y - 4, C.fieldLine);
      if (s === mid + 9) { putAt(x, y - 3, C.fieldLine); putAt(x, y - 5, C.fieldLine); }
    }
    // 양옆 벽 위 검은 난간 1px + 입구 앞(큰길 쪽) 양옆 큰 화분
    for (const n of [P.n0, P.n1]) { const p = toWorld([P.e0, n]), q = toWorld([P.e1 - 1.5, n]); const len = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1])); for (let s = 0; s <= len; s++) putAt(p[0] + ((q[0] - p[0]) * s) / len, p[1] + ((q[1] - p[1]) * s) / len - 1, C.rail); }
    for (const [E, N] of [[P.e1 + 0.8, P.n0 - 0.8], [P.e1 + 0.8, P.n1 + 0.6], [P.e1 - 2.5, P.n0 - 0.9], [P.e1 - 2.5, P.n1 + 0.7]]) if (canPot(E, N)) potAt(E, N);
  }
  {
    // 미네르바 입구(역사관 동쪽 면 아래, 12/1 12:24 종헌 정정): 큰길 쪽에서 부채꼴로 넓게 퍼진 어두운 갈색 데크 계단이 역사관 쪽으로 모여 내려가
    // 꺼진 마당(데크 바닥)에 닿고, 마당 안쪽 벽이 미네르바 1층 유리벽입니다(벽 위 흰 띠의 금색 글자는 역사관 벽 무늬 쪽에서 그림).
    const M = MINERVA_ENTRANCE_M;
    const reach = M.center[0] + M.outerR; // 부채꼴이 가장 멀리 나간 E
    const spread = M.outerR * Math.sin((M.half * Math.PI) / 180) + M.wall + 1;
    const box = { e0: M.wallE, e1: reach + 0.5, n0: M.center[1] - spread, n1: M.center[1] + spread };
    drawPit(box, M.wallE, M.depthPx, (E, N) => minervaPitM(E, N)?.depth ?? null,
      (E, N, x, y) => {
        const p = minervaPitM(E, N);
        if (p.step === 0) {
          // 마당: 나무 데크 바닥(판자 줄) + 유리문 앞 노란 점자 블록 띠
          if (E < M.wallE + M.glassDepth + 0.9 && E >= M.wallE + M.glassDepth + 0.5 && Math.abs(N - M.center[1]) < 1.6) return Math.floor(N * 3) % 2 ? C.warn : C.deckDeeper;
          return y % 3 === 0 ? C.deckDark : C.deckDeeper;
        }
        // 계단: 디딤판(밝은 윗면) → 끝의 노란 줄 1px → 그 안쪽 그늘. 내려갈수록 한 단계씩 어두운 띠
        const tone = p.step <= 2 ? [C.deckLight, C.deck] : p.step <= 4 ? [C.deck, C.deckDeep] : [C.deckDeep, C.deckDeeper];
        return p.f > 0.88 ? tone[1] : p.f > 0.7 ? C.gold : tone[0]; // 디딤판 끝의 노란 줄(가늘게)
      },
      (x, h) => C[minervaGlass(x, h, hash)],
      (E, N) => (minervaPitM(E, N).step === 0 ? C.graniteMid : C.graniteDark));
    // 양옆 옆벽(화강석 윗면) + 화분 줄
    {
      const cs = [[box.e0, box.n0], [box.e1, box.n0], [box.e1, box.n1], [box.e0, box.n1]].map(toWorld);
      for (let y = Math.floor(Math.min(...cs.map((p) => p[1]))); y <= Math.ceil(Math.max(...cs.map((p) => p[1]))); y++) for (let x = Math.floor(Math.min(...cs.map((p) => p[0]))); x <= Math.ceil(Math.max(...cs.map((p) => p[0]))); x++) {
        const [E, N] = metersAt(x, y);
        if (minervaSideWallM(E, N) && minervaPitM(...metersAt(x, y - 1)) === null) putAt(x, y, C.curb);
      }
      const h = (M.half * Math.PI) / 180;
      for (const sgn of [-1, 1]) for (let r = (M.wallE - M.center[0]) / Math.cos(h) + 1.6; r < M.outerR - 0.4; r += 2.3) {
        const a = sgn * (h + (M.wall * 0.55) / r);
        potAt(M.center[0] + r * Math.cos(a), M.center[1] + r * Math.sin(a));
      }
    }
    // 북쪽 대나무 화단(흰 화강석 화단 벽 + 흙 + 대나무)
    const Pl = M.planter;
    const pc = [[Pl.e0, Pl.n0], [Pl.e1, Pl.n0], [Pl.e1, Pl.n1], [Pl.e0, Pl.n1]].map(toWorld);
    for (let y = Math.floor(Math.min(...pc.map((p) => p[1]))); y <= Math.ceil(Math.max(...pc.map((p) => p[1]))); y++) for (let x = Math.floor(Math.min(...pc.map((p) => p[0]))); x <= Math.ceil(Math.max(...pc.map((p) => p[0]))); x++) {
      const [E, N] = metersAt(x, y);
      if (E < Pl.e0 || E >= Pl.e1 || N < Pl.n0 || N >= Pl.n1) continue;
      const edge = E - Pl.e0 < 0.3 || Pl.e1 - E < 0.45 || N - Pl.n0 < 0.3 || Pl.n1 - N < 0.3;
      putAt(x, y, edge ? (Pl.e1 - E < 0.45 ? C.curbFace : C.curb) : C.soil);
    }
    for (let E = Pl.e0 + 0.7; E < Pl.e1 - 0.5; E += 0.8) for (const N of [Pl.n0 + 0.7, Pl.n0 + 1.5]) {
      const [x, y] = toWorld([E, N]).map(Math.round);
      const tall = 7 + Math.floor(hash(x, y) * 5);
      for (let k = 0; k <= tall; k++) putAt(x, y - k, k > tall - 3 ? C.bamboo : hash(x, k) > 0.5 ? C.bambooDark : C.bamboo); // 대나무: 세로 초록 줄
      putAt(x + 1, y - tall + 1, C.bamboo);
    }
    for (let i = treesB.length - 1; i >= 0; i--) { const [E, N] = toMeters(treesB[i].cx, treesB[i].cy); if (E > Pl.e0 - 3 && E < Pl.e1 + 3 && N > Pl.n0 - 3 && N < Pl.n1 + 4) treesB.splice(i, 1); }
  }
  {
    // 역사관 남쪽 면 아래 분수 수반(사진 16-history-south-sunken-fountain-jets-ref): 검푸른 물 3단계 + 밝은 잔물결 점, 화강석 테두리(윗면 밝음 · 앞면 어두움),
    // 동쪽 끝에 갈색 화분 상자 + 작은 나무 2그루. 물줄기는 움직이는 스프라이트로 따로 올립니다(mapPropsB.js). 수반은 걸을 수 없는 칸.
    const F = HISTORY_FOUNTAIN_M, Bx = F.planter;
    const cs = [[F.e0, F.n0], [F.e1, F.n0], [F.e1, F.n1], [F.e0, F.n1]].map(toWorld);
    for (let y = Math.floor(Math.min(...cs.map((p) => p[1]))) - 1; y <= Math.ceil(Math.max(...cs.map((p) => p[1]))) + 1; y++) for (let x = Math.floor(Math.min(...cs.map((p) => p[0]))) - 1; x <= Math.ceil(Math.max(...cs.map((p) => p[0]))) + 1; x++) {
      const [E, N] = metersAt(x, y);
      if (E < F.e0 || E >= F.e1 || N < F.n0 || N >= F.n1) continue;
      const dMin = Math.min(E - F.e0, F.e1 - E, N - F.n0, F.n1 - N);
      let c;
      if (dMin < 0.45) c = F.e1 - E < 0.3 || N - F.n0 < 0.3 ? C.graniteDark : C.graniteLight; // 테두리: 윗면 밝음, 화면 아래 · 왼쪽으로 보이는 바깥 면은 어두움
      else if (dMin < 0.7) c = C.fountainDeep;
      else if (E >= Bx.e0 && E < Bx.e1 && N >= Bx.n0 && N < Bx.n1) c = E > Bx.e1 - 0.5 ? C.potDark : Math.min(E - Bx.e0, N - Bx.n0, Bx.n1 - N) < 0.3 ? C.pot : C.soil; // 갈색 화분 상자
      else {
        const r = hash(x, y), w = blob(x * 2 + 40, y * 3 + 90);
        c = r > 0.975 ? C.fountainSpark : (x + y * 3) % 11 === 0 && r > 0.4 ? C.fountainLight : w > 0.62 ? C.fountainMid : w < 0.38 ? C.fountainDeep : C.fountainWater;
      }
      putAt(x, y, c);
    }
    for (const N of [Bx.n0 + 1, Bx.n1 - 1]) {
      // 작은 나무(단정하게): 가는 줄기 + 둥근 수관
      const [tx, ty] = toWorld([(Bx.e0 + Bx.e1) / 2 - 0.2, N]).map(Math.round);
      for (let k = 0; k <= 5; k++) putAt(tx, ty - k, C.benchDark);
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) if (dx * dx + dy * dy <= 17) putAt(tx + dx, ty - 9 + dy, dx + dy > 3 ? C.canopyDark : dx + dy < -3 ? C.canopyLight : C.canopyMid);
    }
    for (let i = treesB.length - 1; i >= 0; i--) { const [E, N] = toMeters(treesB[i].cx, treesB[i].cy); if (E > F.e0 - 2 && E < F.e1 + 2 && N > F.n0 - 2 && N < F.n1 + 2) treesB.splice(i, 1); }
  }
  // 8-3) 사이버관 뒤편(12차, CYBER_BACK_PX). 맵은 건물의 동 · 남쪽 면만 보여 사이버관 뒷면(서쪽 면) 자체는 보이지 않습니다.
  //      보이는 방식으로만 그립니다: 계단 = 디딤판 줄무늬 + 옆 화강석 벽, 낮은 상자 = 짙은 회색 지붕(가로 줄무늬 돌) + 깊게 파인 출입구,
  //      캔틸레버 = 길 쪽으로 튀어나온 지붕 윤곽 + 그 아래 유리 로비 띠, 탑과 상자 사이로 더 올라가는 좁은 계단 + 난간 · 문.
  {
    const CB = CYBER_BACK_PX;
    const px = (x, y, c) => { if (ok(x, y) && inRect[at(x, y)]) set(at(x, y), c); };
    const mul = (c, f) => c.map((v) => Math.round(v * f));
    const box = (r, fn) => { for (let y = r.y0; y < r.y1; y++) for (let x = r.x0; x < r.x1; x++) px(x, y, fn(x, y)); };
    if (inRect[at(CB.stairs.x0, CB.stairs.y0)]) {
      // 상자 앞 띠 · 높은 마당: 화강석 판석(8px마다 줄눈)
      for (const r of [CB.apron, CB.yard]) box(r, (x, y) => ((x - r.x0) % 8 === 7 || (y - r.y0) % 6 === 5 ? C.graniteMid : hash(x >> 3, y >> 2) > 0.8 ? C.graniteLight : C.granite));
      // 계단: 디딤판 2px(밝음) + 모서리 1px(어두움). 화면 아래쪽(사이버관 쪽)으로 올라가므로 챌면은 보이지 않고 디딤판 줄만 보입니다. 가운데는 층계참
      const S = CB.stairs;
      box(S, (x, y) => (y >= S.landing[0] && y < S.landing[1] ? ((x - S.x0) % 8 === 7 ? C.graniteMid : C.granite) : (y - S.y0) % 3 === 2 ? C.graniteDark : (y - S.y0) % 3 === 0 ? C.graniteLight : C.granite));
      // 계단 양옆 낮은 화강석 옆벽(윗면 밝음)
      for (let y = S.y0; y < S.y1; y++) for (const x of [S.x0 - 2, S.x0 - 1, S.x1, S.x1 + 1]) px(x, y, x === S.x0 - 2 || x === S.x1 ? C.curb : C.wallStone);
      // 화단 상자 2개: 화강석 테두리(윗면 밝음 · 아래쪽 면 어두움) + 흙 · 풀. 둥근 관목 둘 / 늘어진 나무 하나(맵 나무색 그대로)
      for (const P of CB.planters) {
        box(P, (x, y) => (y === P.y1 - 1 ? C.graniteDark : x === P.x0 || x === P.x1 - 1 || y === P.y0 ? C.curb : y === P.y1 - 2 ? C.wallStone : C.lawnDark));
        const cx = (P.x0 + P.x1) / 2, cy = P.y0 + 3;
        const bush = (bx, by, r) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r + 1) px(Math.round(bx + dx), Math.round(by + dy), dx + dy > r - 1 ? C.canopyDark : dx + dy < -r + 1 ? C.canopyLight : C.canopyMid); };
        if (P.kind === "shrubs") { bush(cx - 4, cy, 3); bush(cx + 4, cy, 3); }
        else {
          // 늘어진 나무: 납작하게 퍼진 둥근 수관 + 아래로 처진 가지 끝(들쭉날쭉)
          for (let dy = -5; dy <= 4; dy++) for (let dx = -7; dx <= 7; dx++) {
            const inside = (dx * dx) / 49 + (dy * dy) / 20 <= 1;
            const fringe = dy >= 2 && dy <= 4 && Math.abs(dx) <= 7 && (dx + 70) % 3 !== 1 && (dx * dx) / 56 + ((dy - 1) * (dy - 1)) / 12 <= 1;
            if (!inside && !fringe) continue;
            px(Math.round(cx + dx), Math.round(cy - 3 + dy), dy >= 2 ? C.canopyDark : dx + dy < -4 ? C.canopyLight : dx + dy > 5 ? C.canopyDark : C.canopyMid);
          }
        }
      }
      // 쌍등 가로등 기둥(빛 없음): 받침 + 가는 기둥 + 양쪽으로 뻗은 팔과 등갓
      for (const [lx, ly] of CB.lamps) {
        px(lx - 1, ly, C.lampDark); px(lx, ly, C.lampDark); px(lx + 1, ly, C.lampDark);
        for (let k = 1; k <= 9; k++) px(lx, ly - k, k < 9 ? C.lampDark : C.lampPole);
        for (const d of [-3, -2, -1, 1, 2, 3]) px(lx + d, ly - 9, C.lampDark);
        for (const d of [-4, -3, 3, 4]) px(lx + d, ly - 8, C.lampPole);
        if (ok(lx + 1, ly + 1)) darken(at(lx + 1, ly + 1), 0.82);
      }
      // 캔틸레버 아래 유리 로비 띠(위쪽 2px: 유리 + 멀리온 + 가운데 유리문) + 길 쪽으로 튀어나온 위층 지붕 윤곽(아래쪽 2px: 밝은 처마 + 지붕 가장자리). 로비 앞 마당 맨 아래 2px에도 유리가 비쳐 보이게 그림자 줄
      const L = { ...CB.lobby, x0: CB.yard.x0, x1: CB.yard.x1 }, doorX = Math.round((L.x0 + L.x1) / 2) + 14;
      const GL = CB.lobbyGlassPx ?? 2; // 처마 위로 보이는 유리 높이(px)
      box({ ...L, y0: L.y1 - 2 - GL }, (x, y) => {
        const v = y - (L.y1 - 2 - GL);
        if (v >= GL) return v === GL ? C.eave : C.roofEdge;
        if (Math.abs(x - doorX) <= 4) return x === doorX ? C.doorGap : Math.abs(x - doorX) === 4 ? C.plinth : C.doorGlass;
        return (x - L.x0) % 6 === 0 ? C.plinth : v === 1 ? C.topGlass : hash(x >> 1, y) > 0.86 ? C.mainGlassLight : C.podium;
      });
      // 낮은 상자(사이버관 지붕 위 낮은 덩어리): 짙은 회색 돌 지붕 — 가로 줄무늬(3px마다 줄눈) + 밝은 테두리. 본체 지붕과 만나는 아래쪽에 본체 지붕 가장자리 선
      const B = CB.box;
      box(B, (x, y) => (x === B.x0 || y === B.y0 || x === B.x1 - 1 ? C.cySoffitEdge : y >= B.y1 - 2 ? (y === B.y1 - 1 ? C.eave : C.roofEdge) : (y - B.y0) % 3 === 0 ? C.cyStoneDark : hash(x >> 2, y) > 0.9 ? mul(C.cyStone, 1.08) : C.cyStone));
      // 상자의 작은 네모 창 줄(지붕 가장자리 가까이, 그림만) — 저녁 사진의 작은 가로창 4개
      for (let k = 0; k < 4; k++) for (let dx = 0; dx < 4; dx++) for (let dy = 0; dy < 2; dy++) px(B.x0 + 10 + k * 9 + dx, B.y0 + 4 + dy, dy === 0 ? C.recess : C.doorGlass);
      // 깊게 파인 출입구(상자가 마당과 만나는 쪽): 어두운 홈 + 유리문 + 위 처마 선
      const Dr = CB.boxDoor;
      box(Dr, (x, y) => (y === Dr.y0 ? C.cySoffitEdge : x === Dr.x0 || y === Dr.y1 - 1 ? C.cyStoneDark : x >= Dr.x1 - 3 ? (y % 2 ? C.doorGlass : C.topGlass) : C.cySoffit));
      // 탑과 상자 사이로 더 올라가는 좁은 계단 + 위 끝의 검은 난간 · 문(그림만 — 건물 자리라 걸을 수 없음)
      const U = CB.upperStair;
      box(U, (x, y) => (x === U.x0 || x === U.x1 - 1 ? C.wallStone : y >= U.y1 - 2 ? C.rail : y >= U.y1 - 5 ? (x === U.x0 + 4 ? C.doorGap : C.doorGlass) : (y - U.y0) % 3 === 2 ? C.graniteDark : C.graniteLight));
      // 본체 지붕 위 얇은 처마 틀(공식 사진): 탑 지붕 가장자리 안쪽 4px에 밝은 가는 선
      const T = { x0: L.x0 + 14, x1: L.x1 - 4, y0: L.y1 + 4, y1: L.y1 + 40 };
      for (let x = T.x0; x < T.x1; x++) { px(x, T.y0, C.eave); px(x, T.y1, C.roofEdge); }
      for (let y = T.y0; y <= T.y1; y++) { px(T.x0, y, C.eave); px(T.x1 - 1, y, C.roofEdge); }
      // 길 반대편(도서관 쪽) 잔디 가장자리의 낮은 줄 울타리: 8px마다 짧은 말뚝 + 가는 줄(그림만, 걷기는 그대로)
      const Fc = CB.fence;
      for (let x = Fc.x0; x < Fc.x1; x++) { if ((x - Fc.x0) % 8 === 0) { px(x, Fc.y - 2, C.lampDark); px(x, Fc.y - 1, C.lampDark); px(x, Fc.y, C.lampDark); } else if (x % 2 === 0) px(x, Fc.y - 1, C.stoneDark); }
    }
  }
  // 8-4) 도서관 뒤편 교수연구동 쪽 보도(12차 2단계): 가끔 섞인 흰 · 붉은 블록 + 보도 바깥쪽의 낮은 붉은 벽돌 화단 띠 + 다듬은 침엽수 · 둥근 관목(그림만)
  {
    const { F, pt } = facultyWalk;
    const px = (x, y, c) => { if (ok(x, y) && inRect[at(x, y)] && cls[at(x, y)] !== CLS.building && cls[at(x, y)] !== CLS.none) set(at(x, y), c); };
    for (let j = 0; j < n; j++) {
      const x = j % W, y = (j - x) / W;
      if (walkBuf[j] === 1 && cls[j] === CLS.pave && inRect[j]) {
        const r = hash(x >> 2, (y >> 1) * 7 + 3);
        if (r > 0.975) set(j, C.brick); else if (r < 0.04) set(j, C.paveLight);
      } else if (walkBuf[j] === 2 && inRect[j] && cls[j] === CLS.lawn) {
        // 화단: 붉은 벽돌 낮은 벽(테두리) 안에 흙 · 풀
        const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !ok(x + dx, y + dy) || walkBuf[at(x + dx, y + dy)] !== 2);
        set(j, edge ? ((x + y * 2) % 5 === 0 ? C.brickJoint : C.brick) : hash(x, y) > 0.7 ? C.lawnDark : C.soil);
      }
    }
    for (const s of F.shrubs) {
      const [cx, cy] = pt(s.t, F.gap + F.width + 1 + F.bed / 2).map(Math.round);
      if (!ok(cx, cy) || !inRect[at(cx, cy)] || walkBuf[at(cx, cy)] !== 2 || baseCls[at(cx, cy)] !== CLS.lawn) continue; // 화단(잔디 위)에 들어오는 것만
      if (s.kind === "round") { for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (dx * dx + dy * dy <= 10) px(cx + dx, cy - 2 + dy, dx + dy > 2 ? C.canopyDark : dx + dy < -2 ? C.canopyLight : C.canopyMid); }
      else { for (let k = 0; k <= 9; k++) { const half = Math.round((k / 9) * 3.2); for (let dx = -half; dx <= half; dx++) px(cx + dx, cy - 9 + k, dx > 0 ? C.canopyDark : k < 3 || dx < -1 ? C.canopyLight : C.canopyMid); } px(cx, cy + 1, C.benchDark); }
    }
  }
  // 8-5) 본관 앞 잔디 위 물체(12차 3단계, 그림만): 코르텐 화단 상자 + 나무 한 그루, 낮은 화강석 벤치형 단, 원반 머리 흰 가로등
  {
    const MF = MAIN_FRONT_M;
    const px = (x, y, c) => { if (ok(x, y) && inRect[at(x, y)] && cls[at(x, y)] !== CLS.building && cls[at(x, y)] !== CLS.none) set(at(x, y), c); };
    const onLawn = ([E, N]) => { const [x, y] = toWorld([E, N]).map(Math.round); return ok(x, y) && inRect[at(x, y)] && cls[at(x, y)] === CLS.lawn; };
    for (const [pe, pn] of MF.planters) {
      if (!onLawn([pe, pn])) continue;
      const r = { e0: pe - MF.planter.e / 2, e1: pe + MF.planter.e / 2, n0: pn - MF.planter.n / 2, n1: pn + MF.planter.n / 2 };
      eachM(r, (x, y, E, N) => {
        const d = Math.min(E - r.e0, r.e1 - E, N - r.n0, r.n1 - N);
        px(x, y, r.e1 - E < 0.45 ? C.potDark : d < 0.4 ? C.pot : hash(x, y) > 0.6 ? C.lawnDark : C.soil); // 녹슨 철판 테두리(화면 아래쪽 면이 어두움) + 흙 · 풀
      });
      const [tx, ty] = toWorld([pe - 0.2, pn]).map(Math.round);
      for (let k = 0; k <= 6; k++) px(tx, ty - k, C.benchDark);
      for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) if (dx * dx + dy * dy <= 27) px(tx + dx, ty - 11 + dy, dx + dy > 4 ? C.canopyDark : dx + dy < -4 ? C.canopyLight : C.canopyMid);
      for (let i = treesB.length - 1; i >= 0; i--) if (Math.hypot(treesB[i].cx - tx, treesB[i].cy - ty) < 14) treesB.splice(i, 1);
    }
    for (const b of MF.benches) eachM(b, (x, y, E) => px(x, y, b.e1 - E < 0.35 ? C.graniteDark : C.graniteLight));
    for (const [le, ln] of MF.lamps) {
      const [lx, ly] = toWorld([le, ln]).map(Math.round);
      if (!ok(lx, ly) || !inRect[at(lx, ly)] || cls[at(lx, ly)] === CLS.building) continue;
      for (let k = 0; k <= 10; k++) px(lx, ly - k, k === 0 ? C.lampDark : C.basin);
      for (let d = -3; d <= 3; d++) { px(lx + d, ly - 11, C.basin); if (Math.abs(d) <= 2) px(lx + d, ly - 12, C.lampPole); }
      px(lx - 3, ly - 10, C.lampDark); px(lx + 3, ly - 10, C.lampDark);
    }
  }
  // 8-6) Minerva Complex 보완(12차 4단계, 그림만): 인조잔디 채광창 · 난간 끝 갈색 화분 + 원뿔형 침엽수 · 입구 북쪽 흰 옹벽 + 대나무 줄
  {
    const ME = MINERVA_EXTRAS_M, LW = ME.lightwell;
    const px = (x, y, c) => { if (ok(x, y) && inRect[at(x, y)] && cls[at(x, y)] !== CLS.building && cls[at(x, y)] !== CLS.none) set(at(x, y), c); };
    // 높이 경계선의 E(이 구간에서는 거의 남북으로 곧음): 선 위의 두 점을 잇는 직선
    const lineE = (N) => { const P = ELEVATION_LINE_M.points; for (let i = 0; i + 1 < P.length; i++) { const [e0, n0] = P[i], [e1, n1] = P[i + 1]; if ((N - n0) * (N - n1) <= 0 && n0 !== n1) return e0 + ((e1 - e0) * (N - n0)) / (n1 - n0); } return null; };
    eachM({ e0: -8, e1: -1, n0: LW.n0, n1: LW.n1 }, (x, y, E, N) => {
      const e = lineE(N);
      if (e === null) return;
      const d = E - e; // 옹벽(경계선)에서 동쪽으로
      if (d < -0.5 || d >= LW.width) return;
      const end = N - LW.n0 < 0.4 || LW.n1 - N < 0.4;
      px(x, y, d < 0 ? C.graniteLight : end ? C.wallStone : d < 0.35 ? C.wallStone : d < 1.45 ? (hash(x, y) > 0.82 ? C.turfDark : C.turf) : d < 1.75 ? C.stoneLight : d < 2.1 ? (Math.floor(N * 2) % 3 === 0 ? C.mainGlassLight : C.mainGlass) : C.graniteLight);
    });
    for (const p of ME.pots) {
      const [cx, cy] = toWorld(p).map(Math.round);
      for (let dx = -3; dx <= 3; dx++) { px(cx + dx, cy, Math.abs(dx) === 3 ? C.potDark : C.pot); if (Math.abs(dx) <= 2) px(cx + dx, cy + 1, C.potDark); }
      for (let k = 0; k <= 8; k++) { const half = Math.round((k / 8) * 3); for (let dx = -half; dx <= half; dx++) px(cx + dx, cy - 9 + k, dx > 0 ? C.canopyDark : k < 3 || dx < -1 ? C.ginkgoLight : C.ginkgoMid); }
    }
    // 흰 옹벽(대나무 뒤): 대나무 자리들을 잇는 선 바로 위에 밝은 띠
    for (let i = 0; i + 1 < ME.bamboo.length; i++) {
      const [a, b] = [toWorld(ME.bamboo[i]), toWorld(ME.bamboo[i + 1])];
      const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]));
      for (let k = 0; k <= steps; k++) { const x = Math.round(a[0] + ((b[0] - a[0]) * k) / steps), y = Math.round(a[1] + ((b[1] - a[1]) * k) / steps); px(x, y - 1, C.eave); px(x, y, C.wallStone); } // 13차: 흰 옹벽은 낮은 띠만(대나무가 묻히지 않게)
    }
    for (const p of ME.bamboo) {
      const [cx, cy] = toWorld(p).map(Math.round);
      // 13차: 가는 줄기 대신 빽빽한 초록 덤불(대나무 숲) — 세로로 조금 긴 둥근 덩어리 + 밝은 잎 점
      for (let dy = -9; dy <= 1; dy++) for (let dx = -5; dx <= 5; dx++) { if ((dx * dx) / 26 + ((dy + 4) * (dy + 4)) / 30 > 1) continue; px(cx + dx, cy + dy - 1, hash(cx + dx, cy + dy) > 0.78 ? C.ginkgoLight : dx + dy > -1 ? C.bambooDark : C.bamboo); }
    }
  }
  // 8-7) 도서관 ~ 교수연구동 사이 길(14차): 넓힌 보도의 가끔 섞인 흰 · 붉은 블록, 찻길 옆 관목 화단 + 가로수(침엽수 · 활엽수 번갈아), 빵명장
  {
    const LB = LIB_BACK_PX, A = LB.area, B = LB.bread;
    const raw = (x, y, c) => { if (ok(x, y) && inRect[at(x, y)]) set(at(x, y), c); };
    for (let y = Math.max(0, A.y0 - 140); y < Math.min(H, A.y1); y++) for (let x = A.x0; x < A.x1; x++) {
      const j = at(x, y), k = libBack[j];
      if (k === 1 && cls[j] === CLS.pave) { const r = hash(x >> 2, (y >> 1) * 7 + 5); if (r > 0.978) set(j, C.brick); else if (r < 0.035) set(j, C.paveLight); }
      else if (k === 2) set(j, hash(x >> 1, y >> 1) > 0.55 ? C.canopyMid : hash(x, y) > 0.8 ? C.canopyLight : C.canopyDark); // 낮은 관목(빽빽한 초록)
      else if (k === 4) set(j, (x * 2 + y) % 5 === 0 ? C.deckDark : hash(x >> 2, y) > 0.9 ? C.deckLight : C.deck); // 나무 데크
    }
    // 가로수: 화단을 따라 treeEvery px마다(줄마다 화단이 이어진 구간의 가운데). 침엽수 · 활엽수 번갈아
    let tn = 0;
    const tree = (cx, y, conifer) => {
      for (let k = 0; k <= 3; k++) raw(cx, y - k, C.benchDark);
      if (conifer) { for (let k = 0; k <= 11; k++) { const half = Math.round((k / 11) * 4); for (let dx = -half; dx <= half; dx++) raw(cx + dx, y - 14 + k, dx > 1 ? C.canopyDark : k < 4 || dx < -1 ? C.canopyLight : C.canopyMid); } }
      else { for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) if (dx * dx + dy * dy <= 28) raw(cx + dx, y - 8 + dy, dx + dy > 4 ? C.canopyDark : dx + dy < -4 ? C.ginkgoLight : C.ginkgoMid); }
      if (ok(cx + 1, y + 1) && mask[at(cx + 1, y + 1)]) darken(at(cx + 1, y + 1), 0.85);
    };
    for (let y = A.y0 + 6; y < A.y1 - 4; y += LB.treeEvery) {
      for (let x = A.x0; x < A.x1; x++) {
        if (libBack[at(x, y)] !== 2) continue;
        let x1 = x; while (x1 + 1 < A.x1 && libBack[at(x1 + 1, y)] === 2) x1++;
        // 찻길 끝을 마감하는 화단(15차, 폭이 넓은 구간)은 아래에서 따로 심습니다
        if (x1 - x <= 12) tree(Math.round((x + x1) / 2), y, tn++ % 2 === 0);
        x = x1;
      }
    }
    // 찻길 끝 마감 화단의 가로수(15차): 화단 칸 위에 있을 때만
    for (const [s, d, conifer] of LB.plaza.trees) { const [tx, ty] = breadSitePt(s, d).map(Math.round); if (ok(tx, ty) && libBack[at(tx, ty)] === 2) tree(tx, ty, conifer); }
    // 빵명장: 1층 붉은 벽돌 건물 — 짙은 지붕(처마) + 보이는 면(교수연구동 · 보도 쪽)에 붉은 벽돌 아랫벽 · 큰 유리창 · 유리문 · 짙은 처마. 간판 · 로고 · 현수막은 그리지 않음
    const inB = (x, y) => ok(x, y) && libBack[at(x, y)] === 3;
    const [dx0] = breadSitePt(B.site.rect.s1, 0); // 유리문 자리의 화면 x(정문 = 횡단보도 쪽 면 가운데, 15차)
    for (let y = Math.max(0, A.y0 - 140); y < A.y1; y++) for (let x = A.x0; x < A.x1; x++) {
      if (!inB(x, y)) continue;
      let v = 0; while (v < B.wallPx && inB(x, y + v + 1)) v++; // 바닥선에서 위로 몇 px
      if (v >= B.wallPx) {
        const edge = !inB(x - 1, y) || !inB(x + 1, y) || !inB(x, y - 1);
        raw(x, y, edge ? C.cySoffitEdge : !inB(x, y + B.wallPx + 2) ? C.cySoffit : hash(x >> 2, y >> 1) > 0.9 ? C.cyStone : C.cyStoneDark);
        continue;
      }
      const door = Math.abs(x - Math.round(dx0)) <= 3;
      raw(x, y, v >= B.wallPx - 2 ? C.cySoffit : v <= 0 ? C.plinth : v <= 3 && !door ? ((x + v * 2) % 5 === 0 ? C.brickJoint : C.brick) : door ? (x === Math.round(dx0) ? C.doorGap : v === B.wallPx - 3 ? C.topGlass : C.doorGlass) : x % 6 === 0 ? C.plinth : v === B.wallPx - 3 ? C.topGlass : hash(x >> 1, v) > 0.85 ? C.mainGlassLight : C.podium);
    }
    // 정면 앞 붉은 벽돌 둥근 화단 + 큰 나무
    const PL = B.site.planter, [pxc, pyc] = breadSitePt(PL.s, PL.d).map(Math.round);
    for (let dy = -PL.r; dy <= PL.r; dy++) for (let dx = -PL.r; dx <= PL.r; dx++) {
      const d2 = dx * dx + dy * dy, r = PL.r;
      if (d2 > r * r + 1) continue;
      raw(pxc + dx, pyc + dy, d2 >= (r - 1) * (r - 1) ? (dy > 1 ? C.brickJoint : C.brick) : hash(pxc + dx, pyc + dy) > 0.6 ? C.lawnDark : C.soil);
    }
    for (let k = 0; k <= 7; k++) { raw(pxc, pyc - k, C.benchDark); raw(pxc + 1, pyc - k, C.benchDark); }
    for (let dy = -8; dy <= 8; dy++) for (let dx = -9; dx <= 9; dx++) if ((dx * dx) / 81 + (dy * dy) / 64 <= 1) raw(pxc + dx, pyc - 13 + dy, dx + dy > 6 ? C.canopyDark : dx + dy < -6 ? C.canopyLight : C.canopyMid);
  }
  // 데크 계단 아래쪽 가장자리의 화분 몇 개(맨 아랫단 위)
  for (let N = DECK_STEPS_M.n0 + 4; N < DECK_STEPS_M.n1 - DECK_STEPS_M.rampN - 2; N += 6.5) potAt(DECK_STEPS_M.e1 - 0.7, N);

  yield; // ── 여기까지 한 단계(나눠 그릴 때 쉬는 자리)
  // 9) 소품  }

  yield; // ── 여기까지 한 단계(나눠 그릴 때 쉬는 자리)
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
  const SOFT = new Set([CLS.lawn, CLS.grove]);
  for (let i = treesB.length - 1; i >= 0; i--) {
    if (!touchesPath(treesB[i])) continue;
    const moved = settle(treesB[i].cx, treesB[i].cy, treesB[i].R, SOFT);
    if (moved) { treesB[i].cx = moved[0]; treesB[i].cy = moved[1]; } else treesB.splice(i, 1);
  }
  // 잔디광장의 어린 나무(잔디 위에 온전히 설 때만)
  for (const [E, N, r] of YOUNG_TREES) {
    const spot = settle(...toWorld([E, N]), r * PX_PER_M, new Set([CLS.lawn]));
    if (spot) treesB.push({ cx: spot[0], cy: spot[1], R: r * PX_PER_M, kind: "tree" });
  }
  // 나무 사이 산책 숲 · 빽빽한 숲: 6.5m 간격으로 띄운 나무(자리 · 크기는 고정 해시). 빽빽한 숲도 울창하게 채우지 않고
  // 짙은 잔디 바닥 + 조금 큰 나무 + 그림자만 둡니다(예전의 절반 이하). 걷기 판정(막힌 칸)은 그대로입니다.
  // 큰 격자(32px 칸)로 가까운 나무만 비교해 겹침을 피합니다.
  const cell = 32;
  const grid = new Map();
  const gridKey = (cx, cy) => Math.floor(cx / cell) * 4096 + Math.floor(cy / cell);
  const addTree = (t) => { treesB.push(t); const k = gridKey(t.cx, t.cy); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(t); };
  const crowded = (cx, cy, R) => {
    for (let gx = -1; gx <= 1; gx++) for (let gy = -1; gy <= 1; gy++) {
      for (const t of grid.get(gridKey(cx + gx * cell, cy + gy * cell)) ?? []) if (Math.hypot(t.cx - cx, t.cy - cy) < t.R + R + 2) return true;
    }
    return false;
  };
  for (const t of treesB.splice(0)) addTree(t);
  const groveSet = new Set([CLS.grove]), denseSet = new Set([CLS.forest, CLS.grove]);
  const all = ZONES.flatMap((z) => z.polys.flat());
  const gE0 = Math.min(...all.map((p) => p[0])), gE1 = Math.max(...all.map((p) => p[0])), gN0 = Math.min(...all.map((p) => p[1])), gN1 = Math.max(...all.map((p) => p[1]));
  for (let N = Math.ceil(gN1 / 6.5) * 6.5; N > gN0; N -= 6.5) {
    for (let E = Math.floor(gE0 / 6.5) * 6.5; E < gE1; E += 6.5) {
      const gi = Math.round(E * 2), gj = Math.round(N * 2);
      const [px, py] = toWorld([E + 1.5 + hash(gi, gj) * 3.5, N - 1.5 - hash(gi + 7, gj + 3) * 3.5]);
      const base = clsAt(Math.round(px), Math.round(py));
      if (base !== CLS.grove && base !== CLS.forest) continue;
      const dense = base === CLS.forest;
      const R = ((dense ? 2 : 1.5) + hash(gi + 1, gj + 9) * 0.6) * PX_PER_M;
      const spot = settle(px, py, R, dense ? denseSet : groveSet);
      if (!spot || crowded(spot[0], spot[1], R)) continue;
      addTree({ cx: spot[0], cy: spot[1], R, kind: "tree" });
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
  const anyGround = new Set([...OPEN_GROUND]);
  // 정문 진입로 가운데 화분 줄(황토색 화분 + 원뿔 모양 나무)
  if (avenue) {
    for (let t = avenue.len * 0.1; t < avenue.len * 0.84; t += PLANTER_GAP_M) {
      const [fx, fy] = toWorld([avenue.a[0] + avenue.u[0] * t, avenue.a[1] + avenue.u[1] * t]).map(Math.round);
      if (!footOn(fx, fy - 4, 5, new Set([CLS.road]))) continue;
      for (let dx = -2; dx <= 3; dx++) shadow(fx + dx, fy + 1);
      for (let dx = -2; dx <= 2; dx++) { dot(fx + dx, fy - 2, C.potLight); dot(fx + dx, fy - 1, C.pot); if (Math.abs(dx) < 2) dot(fx + dx, fy, C.potDark); }
      [[0, -9], [-1, -8], [0, -8], [1, -8], [-1, -7], [0, -7], [1, -7], [-2, -6], [-1, -6], [0, -6], [1, -6], [2, -6], [-2, -5], [-1, -5], [0, -5], [1, -5], [2, -5], [-2, -4], [-1, -4], [0, -4], [1, -4], [2, -4], [-1, -3], [0, -3], [1, -3]]
        .forEach(([dx, dy]) => dot(fx + dx, fy + dy, dx + dy < -8 || (dx < 0 && dy < -5) ? C.canopyLight : dx > 0 ? C.canopy : C.canopyMid));
    }
  }
  // 지구본 분수: 흰 수조 테두리 + 가운데 파란 받침 · 흰 기둥 · 지구본(물 칸은 원래 걸을 수 없는 자리)
  if (FOUNTAIN_WATER >= 0) {
    const poly = AREAS[FOUNTAIN_WATER][1];
    const [cx, cy] = toWorld([poly.reduce((s, p) => s + p[0], 0) / poly.length, poly.reduce((s, p) => s + p[1], 0) / poly.length]).map(Math.round);
    if (canDraw(cx, cy) && cls[at(cx, cy)] === CLS.water) {
      // 수조 테두리: 물 가장자리 2px를 흰 돌로(아래쪽은 어두운 면)
      const isWater = (x, y) => clsAt(x, y) === CLS.water;
      for (let dy = -24; dy <= 24; dy++) for (let dx = -24; dx <= 24; dx++) {
        const x = cx + dx, y = cy + dy;
        if (!isWater(x, y)) continue;
        const d1 = !isWater(x - 1, y) || !isWater(x + 1, y) || !isWater(x, y - 1) || !isWater(x, y + 1);
        const d2 = !isWater(x - 2, y) || !isWater(x + 2, y) || !isWater(x, y - 2) || !isWater(x, y + 2);
        if (d1) dot(x, y, !isWater(x, y + 1) ? C.basinShade : C.basin);
        else if (d2) dot(x, y, !isWater(x, y + 2) ? C.basin : C.basinShade);
      }
      // 받침(파란 그릇) · 기둥 · 지구본
      for (let dx = -4; dx <= 4; dx++) for (let dy = 3; dy <= 6; dy++) if (Math.abs(dx) <= 4 - Math.max(0, dy - 4)) dot(cx + dx, cy + dy, dy === 3 ? C.waterLight : dx > 1 ? C.waterDark : C.basinCup);
      for (let dy = -6; dy <= 3; dy++) { dot(cx - 1, cy + dy, C.basin); dot(cx, cy + dy, C.basin); dot(cx + 1, cy + dy, C.basinShade); }
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        if (dx * dx + dy * dy > 18) continue;
        const land = [[-2, -1], [-1, -1], [-1, 0], [0, 1], [1, -2], [2, -2], [2, -1], [-2, 2], [1, 2]].some(([lx, ly]) => lx === dx && ly === dy);
        dot(cx + dx, cy - 10 + dy, land ? C.globeLand : dx + dy > 3 ? C.globeShade : C.globe);
      }
    }
  }
  // 대운동장 축구 골대 2개(3/4 시점): 흰 기둥 2개 + 가로대 + 회색 그물 격자(1px 선, 칸 사이로 바닥이 보임) + 바닥 그림자.
  // 위쪽 골대는 정면(경기장 쪽)이 보이고 그물이 뒤(화면 위)로, 아래쪽 골대는 뒤에서 보여 그물이 화면 아래(경기장 바깥)로 내려옵니다.
  for (const [E, N, far] of GOALS_M) {
    const [gx, y0] = toWorld([E, N]).map(Math.round);
    const { width, height: gh, depth: gd } = GOAL_PX;
    const x0 = gx - Math.floor(width / 2), x1 = x0 + width;
    const top = y0 - gh - (far ? gd : 0), bottom = far ? y0 : y0 + gd;
    for (let y = top; y <= bottom; y++) for (let x = x0; x <= x1; x++) {
      const post = x === x0 || x === x1;
      const grid = (x - x0) % 3 === 0 || (y0 - y + 300) % 3 === 0;
      if (y === y0 - gh) dot(x, y, C.fieldLine); // 가로대
      else if (y < y0 - gh) { if (post || y === top) dot(x, y, C.goalNetDark); else if (grid) dot(x, y, C.goalNet); } // 위쪽 골대의 그물 윗면
      else if (y <= y0) { if (post) dot(x, y, C.fieldLine); else if (grid) dot(x, y, far ? C.goalNet : C.goalNetDark); } // 기둥 + 그물
      else if (post || y === bottom) dot(x, y, C.goalNetDark); // 아래쪽 골대의 뒤 그물 테두리
      else if (grid) dot(x, y, C.goalNet);
    }
    for (let x = x0; x <= x1 + 1; x++) if (clsAt(x, bottom + 1) !== CLS.line) shadow(x, bottom + 1, 0.8); // 흰 골라인은 어둡게 하지 않음
  }
  // 농구장: 기존 바깥 경계선 · 가운데 선(재질 line) 위에 센터 서클 · 양쪽 키 · 자유투 반원 · 3점 라인(흰색 1px)과 골대 2개를 더합니다.
  if (COURT >= 0) {
    const px = AREAS[COURT][1].map(toWorld);
    const X0 = Math.round(Math.min(...px.map((p) => p[0]))), X1 = Math.round(Math.max(...px.map((p) => p[0])));
    const Y0 = Math.round(Math.min(...px.map((p) => p[1]))), Y1 = Math.round(Math.max(...px.map((p) => p[1])));
    const H = HOOP_PX;
    const L = X0 + H.inset + 1, Rr = X1 - H.inset - 1; // 끝선 안쪽 첫 칸
    const cx = Math.round((X0 + X1) / 2), cy = Math.round((Y0 + Y1) / 2);
    const onCourt = (x, y) => canDraw(x, y) && (cls[at(x, y)] === CLS.court || cls[at(x, y)] === CLS.line);
    const mark = (x, y) => { x = Math.round(x); y = Math.round(y); if (onCourt(x, y)) set(at(x, y), C.fieldLine); };
    const arc = (ox, oy, r, a0, a1) => { for (let a = a0; a <= a1; a += 0.5 / r) mark(ox + Math.cos(a) * r, oy + Math.sin(a) * r); };
    arc(cx, cy, H.circle, 0, Math.PI * 2); // 센터 서클
    for (const s of [1, -1]) {
      const base = s === 1 ? L : Rr; // 끝선 안쪽
      const rimX = base + s * H.rim;
      // 키(직사각형) + 자유투 반원(코트 가운데 쪽)
      for (let k = 0; k <= H.key; k++) { mark(base + s * k, cy - H.keyHalf); mark(base + s * k, cy + H.keyHalf); }
      for (let dy = -H.keyHalf; dy <= H.keyHalf; dy++) mark(base + s * H.key, cy + dy);
      arc(base + s * H.key, cy, H.circle, s === 1 ? -Math.PI / 2 : Math.PI / 2, s === 1 ? Math.PI / 2 : (Math.PI * 3) / 2);
      // 3점 라인: 링을 중심으로 한 호 + 끝선까지 곧은 선
      const A = 1.36; // 약 78도
      arc(rimX, cy, H.three, s === 1 ? -A : Math.PI - A, s === 1 ? A : Math.PI + A);
      const sy = Math.round(Math.sin(A) * H.three), ex = Math.round(Math.cos(A) * H.three);
      for (let k = 0; k <= H.rim + ex; k++) { mark(base + s * k, cy - sy); mark(base + s * k, cy + sy); }
      // 골대(3/4 시점, 옆에서 본 모양): 끝선 밖 기둥 → 코트 안쪽으로 뻗은 팔 → 백보드(끝선 안 1.2m) → 주황 링 + 짧은 그물
      const poleX = base - s * 3, boardX = base + s * H.board;
      for (let x = Math.min(poleX, base + s * (H.rim + 4)); x <= Math.max(poleX, base + s * (H.rim + 4)); x++) shadow(x, cy + 1, 0.8);
      for (let dy = 0; dy <= 11; dy++) dot(poleX, cy - dy, C.hoopPole);
      for (let k = 0; Math.abs(k) <= Math.abs(boardX - poleX); k += s) dot(poleX + k, cy - 11, C.hoopPole);
      for (let dy = 8; dy <= 14; dy++) { dot(boardX, cy - dy, C.backboard); dot(boardX - s, cy - dy, C.backboardShade); }
      for (let k = 1; k <= 4; k++) dot(boardX + s * k, cy - 10, C.hoopRim);
      dot(boardX + s * 2, cy - 9, C.goalNet); dot(boardX + s * 3, cy - 9, C.goalNet); dot(boardX + s * 2, cy - 8, C.goalNet); dot(boardX + s * 3, cy - 8, C.goalNetDark);
    }
  }
  // 긴 의자(나무 좌판 + 다리 그림자)
  for (const p of BENCHES) {
    const spot = settle(...toWorld(p).map(Math.round).map((v, k) => v - k * 2), 5, anyGround);
    if (!spot) continue;
    const [fx, fy] = [spot[0], spot[1] + 2];
    for (let dx = -4; dx <= 4; dx++) { shadow(fx + dx, fy + 1); dot(fx + dx, fy - 3, C.benchLight); dot(fx + dx, fy - 2, C.bench); dot(fx + dx, fy - 1, dx % 2 ? C.benchDark : C.bench); }
    dot(fx - 4, fy, C.lampDark); dot(fx + 4, fy, C.lampDark);
  }
  // 가로등
  for (const p of LAMPS) {
    const spot = settle(...toWorld(p).map(Math.round).map((v, k) => v - k * 4), 5, anyGround);
    if (!spot) continue;
    const [fx, fy] = [spot[0], spot[1] + 4];
    for (let dx = -1; dx <= 3; dx++) shadow(fx + dx, fy + 1);
    shadow(fx + 1, fy + 2);
    for (let k = 0; k <= 9; k++) { dot(fx, fy - k, C.lampPole); dot(fx + 1, fy - k, C.graniteDark); }
    for (let dx = -2; dx <= 3; dx++) { dot(fx + dx, fy - 11, C.lampPole); dot(fx + dx, fy - 10, C.lampDark); }
  }
  // "HUFS♥" 글자 조형물: 스탠드 모서리 한가운데에 가로로 반듯하게(12/1 종헌: 계단 정중앙, "잔디광장" 이름표는 그 왼쪽 옆)
  {
    const glyphs = [...["H", "U", "F", "S"].map((ch) => ({ rows: FONT[ch], c: C.letter })), { rows: HEART, c: C.heart }];
    const total = glyphs.reduce((s, g) => s + g.rows[0].length + 2, -2);
    const [cx0, cy0] = toWorld(LETTERS_AT).map(Math.round);
    const lx = cx0 - Math.floor(total / 2), ly = cy0 + LETTERS_DOWN_PX;
    let gx = lx;
    if (canDraw(cx0, ly) && cls[at(cx0, ly)] === CLS.seating) glyphs.forEach((g) => {
      const gy = ly; // 가로로 반듯하게(스탠드 모서리 한가운데)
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
  // 나무: 둥근 수관(왼쪽 위가 밝은 3단계 초록 + 오른쪽 아래 어두운 가장자리). 진입로 은행나무는 노란빛 초록
  for (const { cx, cy, R, kind } of treesB) {
    const tone = kind === "ginkgo" ? [C.ginkgoDark, C.ginkgoLight, C.ginkgoMid, C.ginkgo] : [C.canopyDark, C.canopyLight, C.canopyMid, C.canopy];
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const d = Math.hypot(dx, dy);
      if (d > R) continue;
      const x = Math.round(cx + dx), y = Math.round(cy + dy);
      const lit = (dx + dy) / R + (hash(x, y) - 0.5) * 0.5;
      const rim = d > R - 1.2;
      dot(x, y, rim && lit > -0.2 ? tone[0] : lit < -0.6 ? tone[1] : lit < 0.15 ? tone[2] : tone[3]);
    }
  }

  return { x0: 0, y0: 0, w: W, h: H, W, H, rgba, mask, ledge, trees: treesB.length, overlays };
}
let building = null; // 나눠 그리는 중인 작업(없으면 null)
// 덧칠 그림을 한 번에 끝까지 만듭니다. 나눠 그리던 중이면 남은 단계만 이어서 합니다.
export function sampleLayer() {
  if (layer) return layer;
  building ??= buildLayer();
  let r = building.next();
  while (!r.done) r = building.next();
  layer = r.value;
  building = null;
  return layer;
}
// 덧칠 그림을 한 단계만 만듭니다(타이틀 화면에서 조금씩 미리 그릴 때). 다 됐으면 true.
// 단계를 나누는 자리만 다르고 계산은 sampleLayer와 같은 코드라 결과 그림은 같습니다(tests/campusElevation.test.js).
export function stepLayer() {
  if (layer) return true;
  building ??= buildLayer();
  const r = building.next();
  if (!r.done) return false;
  layer = r.value;
  building = null;
  return true;
}
// 맵 텍스처를 다 만든 뒤 덧칠 그림(맵 전체 크기)을 메모리에서 내려놓습니다.
export function releaseLayer() {
  layer = null;
  building = null;
}

// 월드 픽셀 사각형(x0, y0, w, h)을 RGBA로: 기존 그림 위에 새 그림체 구역만 덮습니다.
export function paintRegionB(x0, y0, w, h) {
  const out = paintRegion(x0, y0, w, h);
  const L = sampleLayer();
  const ax = Math.max(x0, 0), ay = Math.max(y0, 0), bx = Math.min(x0 + w, L.W), by = Math.min(y0 + h, L.H);
  for (let y = ay; y < by; y++) {
    for (let x = ax; x < bx; x++) {
      const j = y * L.W + x;
      if (!L.mask[j]) continue;
      const o = ((y - y0) * w + (x - x0)) * 4;
      out[o] = L.rgba[j * 4]; out[o + 1] = L.rgba[j * 4 + 1]; out[o + 2] = L.rgba[j * 4 + 2];
    }
  }
  return out;
}

// 주소 문자열(location.search)로 색칠 함수를 고릅니다. ?mapStyle=b 가 아니면 기존 함수 그 자체를 돌려줍니다.
export const pickPaintRegion = (search = "") => (readMapStyle(search) === "b" ? paintRegionB : paintRegion);
