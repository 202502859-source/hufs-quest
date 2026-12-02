// 지형 높이 데이터(campusV2Data.js ELEVATION_LINE_M · STAIR_ZONES_M)와 새 그림체(B방식, ?mapStyle=b) 표본 구역을 확인합니다.
// 핵심: 높이 데이터 · 새 그림체는 그림만 바꾸고 걷기 판정 · 문 · 시작 위치는 그대로, 파라미터가 없으면 기존 그림 그대로. 기준: docs/GRAPHICS.md 14장. 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BUILDINGS, BUILDING_BASE, GRID_H, GRID_W, MAT, SPAWN, WORLD_H, WORLD_W, doorOf, matAt, pointInPolygon, rasterOf, rasterize, toWorld, walkGrid, walkGridOf } from "../src/data/campusV2.js";
import { ELEVATION_LINE_M, MAP_B_ZONES_M, STAIR_ZONES_M } from "../src/data/campusV2Data.js";
import { paintRegion } from "../src/gfx/campusV2Paint.js";
import { B_BUILDING_IDS, B_PALETTE, GOALS_M, GOAL_PX, HOOP_PX, LEDGE_PX, WALL_MAX_RATIO, inZones, paintRegionB, pickPaintRegion, readMapStyle, releaseLayer, sampleLayer, stepLayer, toMeters, wallHeightOf } from "../src/gfx/campusV2PaintB.js";
import { B_BUILDINGS } from "../src/gfx/campusV2BuildingsB.js";

const fnv = (a) => {
  let h = 2166136261;
  for (let i = 0; i < a.length; i++) { h ^= a[i]; h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
};
const inMap = ([E, N]) => {
  const [x, y] = toWorld([E, N]);
  return x >= 0 && y >= 0 && x < WORLD_W && y < WORLD_H && matAt(x, y) !== MAT.outside && matAt(x, y) !== MAT.outerRoad;
};
const segDist = ([px, py], [ax, ay], [bx, by]) => {
  const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
  return Math.hypot(px - (ax + t * (bx - ax)), py - (ay + t * (by - ay)));
};
const LINE = ELEVATION_LINE_M.points;

test("높이 경계선 · 계단 구역은 모두 맵(캠퍼스) 범위 안", () => {
  assert.ok(LINE.length >= 2);
  for (const p of LINE) assert.ok(inMap(p), `경계선 점 ${p}가 캠퍼스 밖`);
  assert.equal(STAIR_ZONES_M.length, 8); // 12/1: ⑧ 본관 앞 데크 계단 추가
  assert.deepEqual(STAIR_ZONES_M.map((z) => z.no), [1, 2, 3, 4, 5, 6, 7, 8]);
  for (const z of STAIR_ZONES_M) {
    assert.ok(z.poly.length >= 3, `구역 ${z.no} 다각형`);
    for (const p of z.poly) assert.ok(inMap(p), `구역 ${z.no} 꼭짓점 ${p}가 캠퍼스 밖`);
  }
});

test("구역 종류(12/1 종헌 확인): ① ② ⑦ 완만한 경사로, ③ 미네르바 입구로 내려가는 계단(sunken), ④ ⑧ 계단, ⑤ ⑥ 계단식 스탠드", () => {
  assert.deepEqual(STAIR_ZONES_M.map((z) => z.kind), ["ramp", "ramp", "sunken", "stairs", "seating", "seating", "ramp", "stairs"]);
  for (const z of STAIR_ZONES_M) {
    if (z.kind === "seating") assert.ok(z.top.length >= 2, `구역 ${z.no} 윗단 선`);
    else if (z.kind === "sunken") assert.ok(Math.abs(Math.hypot(...z.down) - 1) < 0.01 && z.down[0] < 0, `구역 ${z.no}: 땅 아래로 내려가는 계단은 서쪽(마당 쪽)으로 내려감`);
    else assert.ok(Math.abs(Math.hypot(...z.down) - 1) < 0.01 && z.down[0] > 0, `구역 ${z.no}: 내려가는 방향은 동쪽(낮은 땅) 쪽 단위 벡터`);
  }
  // ④는 구역 전체가 아니라 짧은 계단 한 덩어리(flight)만 계단이고, 그 덩어리는 높이 경계선이 지나는 자리에 있음
  const stairs = STAIR_ZONES_M.find((z) => z.no === 4);
  const ts = stairs.poly.map(([E, N]) => E * stairs.down[0] + N * stairs.down[1]);
  const [from, to] = stairs.flight;
  assert.ok(from > 0 && to > from && to < Math.max(...ts) - Math.min(...ts), `계단 덩어리 ${stairs.flight}`);
  assert.ok(to - from <= 10, "계단 덩어리는 10m 이하(짧은 계단)");
  let crossings = 0;
  for (let i = 0; i + 1 < LINE.length; i++) {
    for (let s = 0; s <= 100; s++) {
      const p = [LINE[i][0] + ((LINE[i + 1][0] - LINE[i][0]) * s) / 100, LINE[i][1] + ((LINE[i + 1][1] - LINE[i][1]) * s) / 100];
      if (!pointInPolygon(p, stairs.poly)) continue;
      crossings += 1;
      const t = p[0] * stairs.down[0] + p[1] * stairs.down[1] - Math.min(...ts);
      assert.ok(t >= from && t < to, `경계선이 계단 덩어리 밖을 지남(t ${t.toFixed(1)}m)`);
    }
  }
  assert.ok(crossings > 0, "경계선이 ④ 구역을 지나지 않음");
});

test("계단 구역마다 높이 경계선과 만나거나 3m 안", () => {
  for (const z of STAIR_ZONES_M) {
    let best = Infinity;
    for (let i = 0; i + 1 < LINE.length; i++) {
      // 선분을 0.5m 간격으로 훑어 구역 안에 들어가면 0, 아니면 구역 변까지의 거리
      const n = Math.ceil(Math.hypot(LINE[i + 1][0] - LINE[i][0], LINE[i + 1][1] - LINE[i][1]) * 2);
      for (let s = 0; s <= n; s++) {
        const p = [LINE[i][0] + ((LINE[i + 1][0] - LINE[i][0]) * s) / n, LINE[i][1] + ((LINE[i + 1][1] - LINE[i][1]) * s) / n];
        if (pointInPolygon(p, z.poly)) best = 0;
        else z.poly.forEach((a, k) => { best = Math.min(best, segDist(p, a, z.poly[(k + 1) % z.poly.length])); });
      }
    }
    assert.ok(best <= 3, `구역 ${z.no}: 경계선까지 ${best.toFixed(1)}m`);
  }
});

test("역사관을 지나는 구간은 턱을 그리지 않는 구간으로 표시됨(건물이 기울어진 것이 아님)", () => {
  const history = BUILDINGS.find((b) => b.id === "history");
  const skipped = (i) => ELEVATION_LINE_M.noLedge.some((s) => i >= s.from && i < s.to);
  assert.ok(ELEVATION_LINE_M.noLedge.some((s) => s.building === "history"));
  for (let i = 0; i + 1 < LINE.length; i++) {
    for (let s = 0; s <= 20; s++) {
      const p = [LINE[i][0] + ((LINE[i + 1][0] - LINE[i][0]) * s) / 20, LINE[i][1] + ((LINE[i + 1][1] - LINE[i][1]) * s) / 20];
      if (pointInPolygon(p, history.polys[0])) assert.ok(skipped(i), `역사관 안을 지나는 구간 ${i}에 턱 금지 표시가 없음`);
    }
  }
});

test("높이 데이터는 걷기 판정에 연결되지 않음: 예전 판정 격자 · 재질 격자 · 시작 위치 · 도서관 문이 작업 전(main)과 같고, 기본 화면은 새 그림체 판정(12/2 기본 전환)", () => {
  // 작업 전 main(4aaed6a)에서 같은 식으로 잰 값. 맵 좌표 · 건물 · 길을 일부러 바꾼 PR이 아니면 이 값은 바뀌면 안 됩니다.
  assert.equal(GRID_W * GRID_H, 410 * 383);
  assert.equal(fnv(walkGridOf("default")), "67cdc6ba");
  assert.equal(walkGridOf("default").reduce((s, v) => s + v, 0), 61383);
  // 12/2 기본 전환: 주소에 아무것도 없으면 새 그림체 판정(데크 계단 열림 · 미네르바 입구 유리벽과 옆벽 · 화단 막힘 — docs/GRAPHICS.md 14-8 예외 목록). 예전 값은 ?mapStyle=classic(tests/mapClassic.test.js)
  // 12/1 12차: 사이버관 뒤편의 유리 로비 띠 · 화단 상자 39칸이 더 막혀 879157a0 · 61,657칸 → c666cb3 · 61,618칸
  // 12/1 14차: 사이버관 뒤 화단 통과(+16) · 도서관 뒤편 맵 바깥 틈을 보도로 엶(+203) · 가로수 화단 · 빵명장 둥근 화단 막음(−93) → 9c600525 · 61,744칸
  // 12/1 15차: 빵명장을 찻길 자리로 옮기고 둘레 찻길을 보도로(찻길 +76 · 맵 바깥 +35 · 화단 칸 93 → 72) → e67936bd · 61,876칸
  // 12/1 16차: 옛 빵명장 자리를 보도로 메움(+154) · 빵명장 남쪽 ~ 횡단보도 찻길을 보도로(+116) → 865ecd77 · 62,146칸
  // 12/2 18차: 국제관 · 대학원을 운동장과 나란하게 돌리고 출판부 자리에 신관을 세움(새 그림체만) — 옛 건물 자리 855칸 열림 · 새 건물 자리 946칸 막힘 → f6dbf5f0 · 62,055칸
  assert.equal(fnv(walkGrid()), "f6dbf5f0");
  assert.equal(walkGrid().reduce((s, v) => s + v, 0), 62055);
  // 재질 격자는 18차부터 그림체마다 하나씩: 예전 그림은 작업 전과 같고(3907ad10), 새 그림체는 건물 윤곽 3곳 + 새 보도가 다름
  assert.equal(fnv(rasterOf("default").mat), "3907ad10");
  assert.equal(fnv(rasterize().mat), "48365686");
  assert.deepEqual(SPAWN, { x: 998, y: 1378 });
  const door = doorOf(BUILDINGS.find((b) => b.id === "library"));
  assert.deepEqual([door.x, door.y, door.face], [618, 1002, "right"]);
  // 걷기 · 재질을 계산하는 파일은 높이 데이터를 아예 가져오지 않습니다.
  const src = readFileSync(new URL("../src/data/campusV2.js", import.meta.url), "utf8");
  for (const name of ["ELEVATION_LINE_M", "STAIR_ZONES_M", "MAP_B_SAMPLE_M", "MAP_B_ZONES_M", "campusV2PaintB", "campusV2BuildingsB"]) assert.ok(!src.includes(name), `campusV2.js가 ${name}을 씀`);
});

test("새 그림체를 칠해도 판정 격자 · 재질 격자는 그대로(그림만 바꿈)", () => {
  const walk = fnv(walkGrid());
  const mat = fnv(rasterize().mat);
  sampleLayer();
  paintRegionB(0, 0, 64, 64);
  assert.equal(fnv(walkGrid()), walk);
  assert.equal(fnv(rasterize().mat), mat);
});

test("?mapStyle=classic 일 때만 기존 색칠 함수, 그 밖(없음 · b · 다른 값)은 새 그림체(12/2 기본 전환)", () => {
  for (const search of ["?mapStyle=classic", "?map=v2&mapStyle=classic", "?mapStyle=classic&char=v1"]) {
    assert.equal(readMapStyle(search), null, search);
    assert.equal(pickPaintRegion(search), paintRegion, `${search}: 기존 함수가 아님`);
  }
  for (const search of ["", "?map=v2", "?mapStyle=", "?mapStyle=a", "?mapStyle=B", "?mapStyle=Classic", "?char=v1&charScale=1"]) {
    assert.equal(readMapStyle(search), "b", search);
    assert.equal(pickPaintRegion(search), paintRegionB, `${search}: 새 그림체가 아님`);
  }
  assert.equal(pickPaintRegion(), paintRegionB);
  assert.equal(readMapStyle("?mapStyle=b"), "b");
  assert.equal(pickPaintRegion("?mapStyle=b"), paintRegionB);
  assert.equal(pickPaintRegion("?map=v2&mapStyle=b&char=v1"), paintRegionB);
  // 기존 함수의 결과 자체도 그대로(같은 자리 두 번 칠해 같은 값 — 새 그림체를 먼저 불러도 영향 없음)
  paintRegionB(0, 0, WORLD_W, 8);
  assert.deepEqual(paintRegion(600, 700, 96, 96), pickPaintRegion("?mapStyle=classic")(600, 700, 96, 96));
});

test("?mapStyle=b: 새 그림체 구역 밖과 외관을 정하지 않은 건물은 기존 그림과 픽셀 하나 다르지 않고, 구역 안은 바뀜", () => {
  const { mat, W } = rasterize();
  const before = paintRegion(0, 0, WORLD_W, WORLD_H);
  const after = paintRegionB(0, 0, WORLD_W, WORLD_H);
  const bIds = new Set(B_BUILDING_IDS.map((id) => BUILDING_BASE + BUILDINGS.find((q) => q.id === id).index));
  // 구역 경계 픽셀은 가운데 점 계산이 1px 어긋날 수 있어, 자신 또는 이웃 픽셀 가운데가 구역 안이면 "안"으로 봅니다.
  const near = (x, y) => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => inZones(...toMeters(x + dx + 0.5, y + dy + 0.5)));
  let outsideDiff = 0, otherBuildingDiff = 0, insideDiff = 0, insideAll = 0, styledDiff = 0, styledAll = 0;
  for (let y = 0; y < WORLD_H; y++) {
    for (let x = 0; x < WORLD_W; x++) {
      const o = (y * WORLD_W + x) * 4;
      const diff = before[o] !== after[o] || before[o + 1] !== after[o + 1] || before[o + 2] !== after[o + 2];
      const m = mat[y * W + x];
      if (m >= BUILDING_BASE && !bIds.has(m) && diff) otherBuildingDiff += 1;
      if (bIds.has(m)) { styledAll += 1; if (diff) styledDiff += 1; }
      if (!inZones(...toMeters(x + 0.5, y + 0.5))) { if (diff && !near(x, y)) outsideDiff += 1; continue; }
      insideAll += 1;
      if (diff) insideDiff += 1;
    }
  }
  assert.equal(outsideDiff, 0, `구역 밖에서 바뀐 픽셀 ${outsideDiff}`);
  assert.equal(otherBuildingDiff, 0, `외관을 정하지 않은 건물에서 바뀐 픽셀 ${otherBuildingDiff}`);
  assert.ok(insideDiff / insideAll > 0.6, `구역 안에서 바뀐 픽셀 ${insideDiff}/${insideAll}`);
  assert.ok(styledDiff / styledAll > 0.9, `새 그림체 건물에서 바뀐 픽셀 ${styledDiff}/${styledAll}`);
  assert.equal(after[3], 255);
});

test("구역 목록: 표본 구역(잔디광장 + 도서관)이 첫 구역이고, 구역의 건물은 맵에 있는 건물", () => {
  assert.equal(MAP_B_ZONES_M[0].id, "sample");
  assert.ok(MAP_B_ZONES_M[0].buildings.includes("library"));
  assert.equal(new Set(MAP_B_ZONES_M.map((z) => z.id)).size, MAP_B_ZONES_M.length, "구역 id가 겹치지 않음");
  for (const z of MAP_B_ZONES_M) {
    assert.ok(z.polys.length > 0 && z.polys.every((p) => p.length >= 3), `${z.id}: 다각형`);
    for (const id of z.buildings ?? []) assert.ok(BUILDINGS.some((q) => q.id === id), `${z.id}: 없는 건물 ${id}`);
  }
  for (const id of B_BUILDING_IDS) assert.ok(B_BUILDINGS[id], `${id}: 외관 없음`);
  assert.ok(inZones(-5, -118) && inZones(20, -180), "잔디광장 · 도서관 자리는 새 그림체 구역");
});

test("높이 표현 크기: 턱은 8px(13차 — 종헌 지시로 5px의 1.5배 안팎, 그림만), 새 그림체 건물의 벽은 덩어리 화면 높이의 45% 이하", () => {
  // 13차(12/1 종헌): 경사로 · 계단 · 옹벽의 높이감을 1.5배 안팎으로 키움. 예전 기준(6px 이하)을 7~8px로 바꿉니다. 걷기 판정 · 경계선 위치는 그대로
  assert.ok(LEDGE_PX >= 7 && LEDGE_PX <= 8);
  const { ledge } = sampleLayer();
  assert.ok(ledge.length > 0, "턱이 한 군데도 없음");
  for (const [x, top, bottom] of ledge) assert.ok(bottom - top + 1 <= 8, `x ${x}: 턱 높이 ${bottom - top + 1}px`);
  assert.equal(WALL_MAX_RATIO, 0.45);
  for (const id of B_BUILDING_IDS) {
    const building = BUILDINGS.find((q) => q.id === id);
    if (building.underground) continue;
    building.polysPx.forEach((poly, part) => {
      const ys = poly.map((p) => p[1]);
      const screenH = Math.max(...ys) - Math.min(...ys);
      const h = wallHeightOf(building, part);
      assert.ok(h >= 4 && h <= screenH * WALL_MAX_RATIO + 1e-9, `${id} 덩어리 ${part}: 벽 ${h}px / 화면 높이 ${Math.round(screenH)}px`);
    });
  }
  assert.equal(wallHeightOf(BUILDINGS.find((q) => q.id === "library"), 0), 51, "도서관 벽 51px(6층)");
});

test("미터 ↔ 월드 픽셀 변환이 서로 역함수, 새 그림체 색은 모두 #rrggbb", () => {
  for (const p of [[0, 0], [-75, -64], [58, -198], [144.9, -107.3]]) {
    const back = toMeters(...toWorld(p));
    assert.ok(Math.abs(back[0] - p[0]) < 1e-6 && Math.abs(back[1] - p[1]) < 1e-6, `${p} → ${back}`);
  }
  for (const [name, value] of Object.entries(B_PALETTE)) assert.match(value, /^#[0-9a-f]{6}$/, name);
});

test("새 그림체: 타이틀 화면에서 나눠 그려도(stepLayer) 한 번에 그린 그림과 픽셀 하나 다르지 않다", () => {
  releaseLayer();
  const whole = sampleLayer();
  const rgba = whole.rgba.slice(), mask = whole.mask.slice();
  // 끝까지 한 단계씩
  releaseLayer();
  let steps = 1;
  while (!stepLayer()) steps += 1;
  assert.ok(steps > 10, "여러 단계로 나뉨: " + steps);
  const a = sampleLayer();
  assert.ok(fnv(a.rgba) === fnv(rgba) && fnv(a.mask) === fnv(mask), "나눠 그린 그림이 다름");
  // 몇 단계만 하다가 시작을 누른 경우(남은 단계를 한 번에)
  releaseLayer();
  for (let k = 0; k < 7; k++) stepLayer();
  const b = sampleLayer();
  assert.ok(fnv(b.rgba) === fnv(rgba) && fnv(b.mask) === fnv(mask), "중간에 이어 그린 그림이 다름");
  releaseLayer();
});

test("새 그림체: 운동장 축구 골대 2개와 농구장 라인 · 골대는 그림만 더한다(걷기 판정 그대로)", () => {
  const { W } = rasterize();
  const full = paintRegionB(0, 0, WORLD_W, WORLD_H);
  const colorAt = (x, y) => "#" + [0, 1, 2].map((k) => full[(y * W + x) * 4 + k].toString(16).padStart(2, "0")).join("");
  // 축구 골대: 폭은 실제 7.32m(= 29px, 1m = 4px), 골라인 가운데 위에 흰 가로대 + 양쪽 흰 기둥
  assert.equal(GOAL_PX.width, Math.round(7.32 * 4));
  assert.equal(GOALS_M.length, 2);
  for (const [E, N] of GOALS_M) {
    const [gx, gy] = toWorld([E, N]).map(Math.round);
    assert.equal(matAt(gx, gy), MAT.line, "골대는 골라인 위");
    const x0 = gx - Math.floor(GOAL_PX.width / 2);
    for (let x = x0; x <= x0 + GOAL_PX.width; x++) assert.equal(colorAt(x, gy - GOAL_PX.height), B_PALETTE.fieldLine, "가로대");
    for (const x of [x0, x0 + GOAL_PX.width]) assert.equal(colorAt(x, gy - 3), B_PALETTE.fieldLine, "기둥");
    // 골대가 트랙 바깥(잔디 · 길)까지 나가지 않음
    for (const dy of [-GOAL_PX.height - GOAL_PX.depth, GOAL_PX.depth]) assert.ok([MAT.field, MAT.track, MAT.line].includes(matAt(gx, gy + dy)), "트랙 안쪽");
  }
  // 농구장: 코트 재질 위에 흰 선(센터 서클)과 주황 링 2개
  const court = [];
  for (let y = 0; y < WORLD_H; y++) for (let x = 0; x < W; x++) if (matAt(x, y) === MAT.court) court.push([x, y]);
  assert.ok(court.length > 5000, "코트 칸");
  const xs = court.map((p) => p[0]), ys = court.map((p) => p[1]);
  const cx = Math.round((Math.min(...xs) + Math.max(...xs)) / 2), cy = Math.round((Math.min(...ys) + Math.max(...ys)) / 2);
  assert.equal(colorAt(cx + HOOP_PX.circle, cy + 3) === B_PALETTE.fieldLine || colorAt(cx + HOOP_PX.circle, cy + 2) === B_PALETTE.fieldLine || colorAt(cx + HOOP_PX.circle - 1, cy + 3) === B_PALETTE.fieldLine, true, "센터 서클");
  let rims = 0, drawn = 0;
  for (const [x, y] of court) { const c = colorAt(x, y); if (c === B_PALETTE.hoopRim) rims += 1; if (c === B_PALETTE.fieldLine) drawn += 1; }
  assert.equal(rims, 8, "링 2개(4px씩)");
  assert.ok(drawn > 400, "코트 위 흰 선 픽셀: " + drawn);
  // 바닥색은 그대로(참고 사진에서 코트 바닥이 확인되지 않아 바꾸지 않음)
  assert.equal(colorAt(cx + 30, cy + 30), B_PALETTE.court);
  releaseLayer();
});
