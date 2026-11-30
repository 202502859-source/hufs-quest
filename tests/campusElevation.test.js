// 지형 높이 데이터(campusV2Data.js ELEVATION_LINE_M · STAIR_ZONES_M)와 새 그림체(B방식, ?mapStyle=b) 표본 구역을 확인합니다.
// 핵심: 높이 데이터 · 새 그림체는 그림만 바꾸고 걷기 판정 · 문 · 시작 위치는 그대로, 파라미터가 없으면 기존 그림 그대로. 기준: docs/GRAPHICS.md 14장. 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BUILDINGS, BUILDING_BASE, GRID_H, GRID_W, MAT, SPAWN, WORLD_H, WORLD_W, doorOf, matAt, pointInPolygon, rasterize, toWorld, walkGrid } from "../src/data/campusV2.js";
import { ELEVATION_LINE_M, MAP_B_SAMPLE_M, STAIR_ZONES_M } from "../src/data/campusV2Data.js";
import { paintRegion } from "../src/gfx/campusV2Paint.js";
import { B_PALETTE, LEDGE_PX, WALL_B_PX, inSample, paintRegionB, pickPaintRegion, readMapStyle, sampleLayer, toMeters } from "../src/gfx/campusV2PaintB.js";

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
  assert.equal(STAIR_ZONES_M.length, 7);
  assert.deepEqual(STAIR_ZONES_M.map((z) => z.no), [1, 2, 3, 4, 5, 6, 7]);
  for (const z of STAIR_ZONES_M) {
    assert.ok(z.poly.length >= 3, `구역 ${z.no} 다각형`);
    for (const p of z.poly) assert.ok(inMap(p), `구역 ${z.no} 꼭짓점 ${p}가 캠퍼스 밖`);
  }
});

test("구역 종류(12/1 종헌 확인): ① ② ③ ⑦ 완만한 경사로, ④ 계단, ⑤ ⑥ 계단식 스탠드", () => {
  assert.deepEqual(STAIR_ZONES_M.map((z) => z.kind), ["ramp", "ramp", "ramp", "stairs", "seating", "seating", "ramp"]);
  for (const z of STAIR_ZONES_M) {
    if (z.kind === "seating") assert.ok(z.top.length >= 2, `구역 ${z.no} 윗단 선`);
    else assert.ok(Math.abs(Math.hypot(...z.down) - 1) < 0.01 && z.down[0] > 0, `구역 ${z.no}: 내려가는 방향은 동쪽(낮은 땅) 쪽 단위 벡터`);
  }
  // ④는 구역 전체가 아니라 짧은 계단 한 덩어리(flight)만 계단이고, 그 덩어리는 높이 경계선이 지나는 자리에 있음
  const stairs = STAIR_ZONES_M.find((z) => z.kind === "stairs");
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

test("높이 데이터는 걷기 판정에 연결되지 않음: 판정 격자 · 재질 격자 · 시작 위치 · 도서관 문이 작업 전(main)과 같음", () => {
  // 작업 전 main(4aaed6a)에서 같은 식으로 잰 값. 맵 좌표 · 건물 · 길을 일부러 바꾼 PR이 아니면 이 값은 바뀌면 안 됩니다.
  assert.equal(GRID_W * GRID_H, 410 * 383);
  assert.equal(fnv(walkGrid()), "67cdc6ba");
  assert.equal(walkGrid().reduce((s, v) => s + v, 0), 61383);
  assert.equal(fnv(rasterize().mat), "3907ad10");
  assert.deepEqual(SPAWN, { x: 998, y: 1378 });
  const door = doorOf(BUILDINGS.find((b) => b.id === "library"));
  assert.deepEqual([door.x, door.y, door.face], [618, 1002, "right"]);
  // 걷기 · 재질을 계산하는 파일은 높이 데이터를 아예 가져오지 않습니다.
  const src = readFileSync(new URL("../src/data/campusV2.js", import.meta.url), "utf8");
  for (const name of ["ELEVATION_LINE_M", "STAIR_ZONES_M", "MAP_B_SAMPLE_M", "campusV2PaintB"]) assert.ok(!src.includes(name), `campusV2.js가 ${name}을 씀`);
});

test("새 그림체를 칠해도 판정 격자 · 재질 격자는 그대로(그림만 바꿈)", () => {
  const walk = fnv(walkGrid());
  const mat = fnv(rasterize().mat);
  sampleLayer();
  paintRegionB(0, 0, 64, 64);
  assert.equal(fnv(walkGrid()), walk);
  assert.equal(fnv(rasterize().mat), mat);
});

test("?mapStyle 이 없으면 기존 색칠 함수 그대로, ?mapStyle=b 일 때만 새 그림체", () => {
  for (const search of ["", "?map=v2", "?mapStyle=", "?mapStyle=a", "?mapStyle=B", "?char=v1&charScale=1"]) {
    assert.equal(readMapStyle(search), null, search);
    assert.equal(pickPaintRegion(search), paintRegion, `${search}: 기존 함수가 아님`);
  }
  assert.equal(pickPaintRegion(), paintRegion);
  assert.equal(readMapStyle("?mapStyle=b"), "b");
  assert.equal(pickPaintRegion("?mapStyle=b"), paintRegionB);
  assert.equal(pickPaintRegion("?map=v2&mapStyle=b&char=v1"), paintRegionB);
  // 기존 함수의 결과 자체도 그대로(같은 자리 두 번 칠해 같은 값 — 새 그림체를 먼저 불러도 영향 없음)
  paintRegionB(0, 0, WORLD_W, 8);
  assert.deepEqual(paintRegion(600, 700, 96, 96), pickPaintRegion("")(600, 700, 96, 96));
});

test("?mapStyle=b: 표본 구역 사각형 밖과 다른 건물은 기존 그림과 픽셀 하나 다르지 않고, 안쪽은 바뀜", () => {
  const { mat, W } = rasterize();
  const before = paintRegion(0, 0, WORLD_W, WORLD_H);
  const after = paintRegionB(0, 0, WORLD_W, WORLD_H);
  const sampleIds = new Set(MAP_B_SAMPLE_M.buildings.map((id) => BUILDING_BASE + BUILDINGS.find((b) => b.id === id).index));
  let outsideDiff = 0, otherBuildingDiff = 0, insideDiff = 0, insideAll = 0, libraryDiff = 0, libraryAll = 0;
  for (let y = 0; y < WORLD_H; y++) {
    for (let x = 0; x < WORLD_W; x++) {
      const o = (y * WORLD_W + x) * 4;
      const diff = before[o] !== after[o] || before[o + 1] !== after[o + 1] || before[o + 2] !== after[o + 2];
      const m = mat[y * W + x];
      const inside = inSample(...toMeters(x + 0.5, y + 0.5));
      if (!inside) { if (diff) outsideDiff += 1; continue; }
      insideAll += 1;
      if (diff) insideDiff += 1;
      if (m >= BUILDING_BASE && !sampleIds.has(m) && diff) otherBuildingDiff += 1;
      if (sampleIds.has(m)) { libraryAll += 1; if (diff) libraryDiff += 1; }
    }
  }
  assert.equal(outsideDiff, 0, `사각형 밖에서 바뀐 픽셀 ${outsideDiff}`);
  assert.equal(otherBuildingDiff, 0, `도서관이 아닌 건물에서 바뀐 픽셀 ${otherBuildingDiff}`);
  assert.ok(insideDiff / insideAll > 0.6, `사각형 안에서 바뀐 픽셀 ${insideDiff}/${insideAll}`);
  assert.ok(libraryDiff / libraryAll > 0.9, `도서관에서 바뀐 픽셀 ${libraryDiff}/${libraryAll}`);
  assert.equal(after[3], 255);
});

test("높이 표현 크기: 턱은 6px 이하(2m의 완만한 단차), 도서관 벽은 건물 화면 높이의 45% 이하", () => {
  assert.ok(LEDGE_PX >= 4 && LEDGE_PX <= 6);
  const { ledge } = sampleLayer();
  assert.ok(ledge.length > 0, "표본 구역에 턱이 한 군데도 없음");
  for (const [x, top, bottom] of ledge) assert.ok(bottom - top + 1 <= 6, `x ${x}: 턱 높이 ${bottom - top + 1}px`);
  const library = BUILDINGS.find((b) => b.id === "library");
  assert.ok(WALL_B_PX / (library.box.y1 - library.box.y0) <= 0.45, `벽 ${WALL_B_PX}px / 건물 ${Math.round(library.box.y1 - library.box.y0)}px`);
});

test("미터 ↔ 월드 픽셀 변환이 서로 역함수, 새 그림체 색은 모두 #rrggbb", () => {
  for (const p of [[0, 0], [-75, -64], [58, -198], [144.9, -107.3]]) {
    const back = toMeters(...toWorld(p));
    assert.ok(Math.abs(back[0] - p[0]) < 1e-6 && Math.abs(back[1] - p[1]) < 1e-6, `${p} → ${back}`);
  }
  for (const [name, value] of Object.entries(B_PALETTE)) assert.match(value, /^#[0-9a-f]{6}$/, name);
});
