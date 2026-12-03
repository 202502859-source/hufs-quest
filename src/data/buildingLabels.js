import { BUILDINGS, BUILDING_BASE, doorOf, matAt, pointInPolygon } from "./campusV2.js";

/*
 * 맵 v2에서 건물 이름표를 놓을 자리를 정합니다(브라우저 API 없음 → 테스트 가능).
 * - 이름표 사각형(가로 w × 세로 h, 월드 px)이 통째로 그 건물 지붕 안에 들어가는 자리 가운데, 입구에 가장 가까운 곳.
 *   화면 아래쪽 벽(창문 줄)은 가리지 않도록 이름표 아래로 벽 높이만큼 더 지붕이어야 합니다.
 * - 안 들어가면 글자를 줄이고(0.8배) → 두 줄로 → 그래도 안 되면 지붕 가운데(가장 큰 사각형 중심).
 * - 맵이 돌아가 있어도 글자는 늘 수평입니다(사각형도 화면 축 기준).
 * - avoid(사각형 목록, 예: 건물 소개 안내원 아래 글자 칸 — src/data/guides.js)와 겹치는 자리는 쓰지 않습니다.
 * 맵 다각형 · 충돌 판정은 바꾸지 않고 읽기만 합니다.
 */
const WALL_PX = { none: 0, low: 6, mid: 10, high: 14 };
const STEP = 4; // 후보 자리 간격(px)
const SAMPLE = 4; // 사각형 안 검사 간격(px)

const isOwn = (b, x, y) => matAt(Math.floor(x), Math.floor(y)) === BUILDING_BASE + b.index;

// 이름표 사각형이 지붕 안에 있는지(가장자리 · 안쪽을 SAMPLE 간격으로 확인)
function fitsRoof(b, cx, cy, w, h) {
  const x0 = cx - w / 2;
  const y0 = cy - h / 2;
  const below = WALL_PX[b.height] ?? 10;
  for (let y = y0; y <= y0 + h; y += Math.min(SAMPLE, h)) {
    for (let x = x0; x <= x0 + w; x += Math.min(SAMPLE, w)) if (!isOwn(b, x, y)) return false;
    if (!isOwn(b, x0 + w, y)) return false;
  }
  // 아래쪽 벽(창문 줄)을 가리지 않게: 이름표 바닥 아래 벽 높이만큼도 같은 건물(지붕)이어야 함
  for (let x = x0; x <= x0 + w; x += SAMPLE) if (!isOwn(b, x, y0 + h + below)) return false;
  return isOwn(b, x0 + w, y0 + h) && isOwn(b, x0 + w, y0 + h + below);
}

const hitsAny = (avoid, cx, cy, w, h) =>
  avoid.some((r) => cx - w / 2 < r.x1 && r.x0 < cx + w / 2 && cy - h / 2 < r.y1 && r.y0 < cy + h / 2);

// 입구 바로 위(벽 위 지붕)에서 가까운 순서로 후보를 시험합니다.
function nearestFit(b, w, h, avoid) {
  const door = doorOf(b) ?? { x: (b.box.x0 + b.box.x1) / 2, y: b.box.y1 };
  const anchor = { x: door.x, y: door.y - (WALL_PX[b.height] ?? 10) - h / 2 - 2 };
  const candidates = [];
  for (let y = Math.ceil(b.box.y0); y <= b.box.y1; y += STEP) {
    for (let x = Math.ceil(b.box.x0); x <= b.box.x1; x += STEP) {
      if (isOwn(b, x, y)) candidates.push({ x, y, d: Math.hypot(x - anchor.x, y - anchor.y) });
    }
  }
  candidates.sort((p, q) => p.d - q.d);
  return candidates.find((c) => fitsRoof(b, c.x, c.y, w, h) && !hitsAny(avoid, c.x, c.y, w, h)) ?? null;
}

// 가장 큰 사각형(다각형)의 가운데 — 마지막 대안. 전체 지도용 mapLabel(이웃과 겹치지 않게 비켜 둔 값)은 쓰지 않습니다.
// 꺾인 모양이라 가운데 점이 건물 밖이면 그 점에서 가장 가까운 건물 안 점을 씁니다(이름표 중심은 반드시 건물 안).
function roofCenter(b) {
  const area = (pts) => Math.abs(pts.reduce((s, [x, y], i) => s + x * pts[(i + 1) % pts.length][1] - pts[(i + 1) % pts.length][0] * y, 0)) / 2;
  const largest = b.polysPx.reduce((p, q) => (area(q) > area(p) ? q : p));
  const c = { x: largest.reduce((s, q) => s + q[0], 0) / largest.length, y: largest.reduce((s, q) => s + q[1], 0) / largest.length };
  if (isOwn(b, c.x, c.y)) return c;
  let best = null;
  for (let y = Math.ceil(b.box.y0); y <= b.box.y1; y += 1) {
    for (let x = Math.ceil(b.box.x0); x <= b.box.x1; x += 1) {
      const d = Math.hypot(x + 0.5 - c.x, y + 0.5 - c.y);
      if (isOwn(b, x + 0.5, y + 0.5) && (!best || d < best.d)) best = { x: x + 0.5, y: y + 0.5, d };
    }
  }
  return best ?? c;
}

/*
 * 이름표 자리를 돌려줍니다. measure(scale, lines)는 그 글자 크기 · 줄 수일 때 이름표 크기 { w, h }(월드 px)입니다.
 * 결과: { x, y, scale, lines, fit } — fit이 "roof"면 지붕 안에 통째로 들어감, "center"면 대안(지붕 가운데).
 */
export function placeBuildingLabel(b, measure, avoid = []) {
  // 자리를 정해 둔 건물(새 그림체의 Minerva Complex: 역사관 밑 입구 앞 마당 — campusV2.js labelAt)
  if (b.labelAt) {
    // 자리는 그대로, 이름이 길어 정해 둔 폭(maxW)을 넘으면 글자 크기만 한 단계씩 줄입니다(이름은 바꾸지 않음)
    const base = b.labelAt.scale ?? 1;
    const scale = [1, 0.9, 0.8, 0.7].map((k) => base * k).find((s) => !b.labelAt.maxW || measure(s, 1).w <= b.labelAt.maxW) ?? base * 0.7;
    measure(scale, 1);
    return { x: b.labelAt.x, y: b.labelAt.y, scale, lines: 1, fit: "fixed" };
  }
  for (const [scale, lines] of [[1, 1], [0.8, 1], [1, 2], [0.8, 2]]) {
    const { w, h } = measure(scale, lines);
    const spot = nearestFit(b, w, h, avoid);
    if (spot) return { x: spot.x, y: spot.y, scale, lines, fit: "roof" };
  }
  const c = roofCenter(b);
  return { x: c.x, y: c.y, scale: 0.8, lines: 2, fit: "center" };
}

// 12/3 PM 결정(이종헌): 이 건물들은 새 그림체에서 이름표 바닥을 벽(창문 줄) 위 끝 = 지붕 앞 끝에 딱 붙입니다(벽을 가리지 않게).
// 가로 자리는 placeBuildingLabel 그대로, 세로만 옮깁니다. 사이버관: 넓게 보는 화면에서 "사이버관" 이름표가 정문 쪽 벽을 가렸음.
export const ROOF_EDGE_TAGS = new Set(["cyber"]);
// 이름표(가운데 x · 크기 w, h)의 바닥을 덮는 세로줄들의 벽 위 끝(wallTop(x) → y, 건물 밖이면 null) 가운데 가장 위에 맞춘 가운데 y.
// 덮는 줄에 벽이 하나도 없으면 null(그대로 둠).
export function sitOnWallTop(x, w, h, wallTop) {
  let top = Infinity;
  for (let px = Math.ceil(x - w / 2); px < x + w / 2; px++) {
    const t = wallTop(px);
    if (t !== null && t !== undefined) top = Math.min(top, t);
  }
  return Number.isFinite(top) ? top - h / 2 : null;
}

// 이름표(가운데 x, y · 크기 w, h)가 rects(땅보다 위에 서 있는 그림, 예: 정문 기둥 · 현수막)와 겹치면
// 겹치지 않을 때까지 위로만 올린 y를 돌려줍니다. 이름표는 땅 높이라 그런 그림에 가려지기 때문입니다(정문안내실, 11/27).
export function liftClear(x, y, w, h, rects, maxLift = 64) {
  for (let lift = 0; lift <= maxLift; lift++) if (!hitsAny(rects, x, y - lift, w, h)) return y - lift;
  return y;
}

// 화면에 그리는 건물 이름표 칸의 어림(글자 크기는 estimateLabelSize). CampusScene.layoutNameTag와 같은 순서:
// 지붕 안 자리(avoid 피함) → liftRects(정문 그림)에 가리면 위로. lang: "ko" | "en". 반환 { x0, y0, x1, y1 }
// k: 이름표 배율(12/3 캠퍼스 시야 — src/ui/firstScreen.js campusView().tag, PC 전체 화면은 1)
export function buildingTagRect(b, lang, avoid = [], liftRects = [], k = 1) {
  const name = (lang === "en" ? b.nameEn : null) ?? b.name;
  const two = lang === "en" ? name : b.mapName ?? name;
  const measure = (scale, lines) => {
    const m = estimateLabelSize(lines === 2 ? two : name, scale, lines);
    return { w: m.w * k, h: m.h * k };
  };
  const spot = placeBuildingLabel(b, measure, avoid);
  const { w, h } = measure(spot.scale, spot.lines);
  const y = liftClear(spot.x, spot.y, w, h, liftRects);
  return { x0: spot.x - w / 2, x1: spot.x + w / 2, y0: y - h / 2, y1: y + h / 2 };
}

/*
 * 열린 공간(정문 & 진입광장 · 잔디광장 등) 이름표 자리(12/3). 넓게 보는 화면(휴대폰 · 작은 창)에서는 팻말 · 이름표가 커져
 * '정문 & 진입광장'이 사이버관 팻말에 가리고 건물 이름표와 붙었습니다. 기본 자리(base, 가운데)가 피할 칸(avoid, { x0, y0, x1, y1 })과
 * gap 이상 떨어져 있으면 그대로, 아니면 1px 단위로 가장 가까운 빈자리(위아래 · 좌우 reach까지)로 옮깁니다.
 * 칸마다 r.gap이 있으면 그 칸은 그 거리로(팻말 · 부스 그림 칸은 이미 넉넉한 어림이라 0).
 * inside(다각형 목록)가 있으면 이름표 가운데가 그 공간 안인 자리만 씁니다.
 * 빈자리가 없으면 fallback(따로 정해 둔 두 번째 자리, 예: 정문 아래 진입로)이 있으면 그 근처(FALLBACK_REACH, 공간 안이 아니어도 됨)의 빈자리, 없으면 기본 자리.
 * 반환 { x, y }(가운데)
 */
// 12/3 PM 결정(이종헌): 넓게 보는 화면의 영어 'Main Gate'는 광장 위쪽에 자리가 없어 광장 안을 넓게(104px) 찾아 현수막 아래에 놓던 것을,
// 정문 아래 진입로(campusV2Data.js gate tagFallbackM)로 옮깁니다. 그래서 찾는 범위는 처음 값 48로 되돌립니다(다른 열린 공간 이름표 자리 그대로).
export const OPEN_LABEL_REACH = 48;
export const FALLBACK_REACH = 16;
const offsetCache = new Map();
function offsetsWithin(reach) {
  if (offsetCache.has(reach)) return offsetCache.get(reach);
  const list = [];
  for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) if (dx || dy) list.push([dx, dy]);
  // 가까운 순서, 같은 거리면 세로로 덜 움직이는 쪽(이름표가 공간 가운데 줄에 남게) → 위쪽 → 왼쪽
  list.sort((p, q) => p[0] * p[0] + p[1] * p[1] - (q[0] * q[0] + q[1] * q[1]) || Math.abs(p[1]) - Math.abs(q[1]) || p[1] - q[1] || p[0] - q[0]);
  offsetCache.set(reach, list);
  return list;
}
export function placeOpenLabel(base, size, avoid, { gap = 0, reach = OPEN_LABEL_REACH, inside = null, fallback = null } = {}) {
  const hw = size.w / 2;
  const hh = size.h / 2;
  const g = (r) => r.gap ?? gap;
  const near = avoid.filter((r) => r.x1 + g(r) > base.x - reach - hw && r.x0 - g(r) < base.x + reach + hw && r.y1 + g(r) > base.y - reach - hh && r.y0 - g(r) < base.y + reach + hh);
  const free = (x, y) => !near.some((r) => x - hw < r.x1 + g(r) && r.x0 - g(r) < x + hw && y - hh < r.y1 + g(r) && r.y0 - g(r) < y + hh);
  if (free(base.x, base.y)) return { x: base.x, y: base.y };
  const within = (x, y) => !inside?.length || inside.some((poly) => pointInPolygon([x, y], poly));
  for (const [dx, dy] of offsetsWithin(reach)) {
    const x = base.x + dx;
    const y = base.y + dy;
    if (free(x, y) && within(x, y)) return { x, y };
  }
  if (fallback) return placeOpenLabel(fallback, size, avoid, { gap, reach: FALLBACK_REACH });
  return { x: base.x, y: base.y };
}

// 이름을 두 줄로 나눕니다. buildingInfo.js mapName처럼 이미 줄바꿈("\n")이 있으면 그 자리에서,
// 없으면 가운데에 가까운 띄어쓰기(영어), 그것도 없으면 글자 수 절반.
// 전체 지도(M)에서 두 이름표를 한 점(anchor) 위 · 아래로 나란히 쌓습니다. upper · lower = { w, h }(이름표 크기), 반환은 각 이름표의 가운데 자리.
// 새 그림체에서 "Minerva Complex" 지도 이름표가 역사기념관 앞 입구 자리로 옮겨져 "역사기념관" 글자를 가리던 것을,
// 게임 화면과 같은 관계(역사기념관 위, Minerva Complex 바로 아래)로 놓는 데 씁니다(src/scenes/MapScene.js). gap: 두 이름표 사이 px
export function stackMapLabels(anchor, upper, lower, gap = 1) {
  return {
    upper: { x: anchor.x, y: anchor.y - gap / 2 - upper.h / 2 },
    lower: { x: anchor.x, y: anchor.y + gap / 2 + lower.h / 2 },
  };
}

export function splitTwoLines(name) {
  if (name.includes("\n")) return name;
  const text = name;
  const spaces = [...text.matchAll(/ /g)].map((m) => m.index);
  if (spaces.length) {
    const mid = text.length / 2;
    const at = spaces.reduce((p, q) => (Math.abs(q - mid) < Math.abs(p - mid) ? q : p));
    return `${text.slice(0, at)}\n${text.slice(at + 1)}`;
  }
  const half = Math.ceil(text.length / 2);
  return `${text.slice(0, half)}\n${text.slice(half)}`;
}

// 테스트용 크기 어림(게임에서는 실제 글자 크기를 잽니다): 한글 10px, 그 밖 6px, 좌우 여백 8px, 한 줄 16px
export function estimateLabelSize(name, scale, lines) {
  const text = lines === 2 ? splitTwoLines(name) : name.replace(/\n/g, " ");
  const longest = Math.max(...text.split("\n").map((line) => [...line].reduce((s, ch) => s + (/[가-힣]/.test(ch) ? 10 : 6), 0)));
  return { w: longest * scale + 8, h: (lines === 2 ? 28 : 16) * scale };
}

export { BUILDINGS };
