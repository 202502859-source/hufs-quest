// 예전 그림 되돌리기 스위치(?mapStyle=classic) 확인(12/2 기본 전환 준비). 실행: npm test
// 이 파일은 주소에 ?mapStyle=classic 이 있는 것처럼 꾸며 놓고 모듈을 불러옵니다(테스트 파일마다 따로 실행됨).
// 아래 고정값은 기본 전환 전 main(18ddefe, 12/1)의 "주소에 아무것도 없는 화면"에서 같은 식으로 잰 값입니다.
// → ?mapStyle=classic 은 전환 전 기본 화면과 그림(전체 픽셀) · 걷기 판정 · 문 · 팻말 · 부스 · 퀴즈 상자 후보 · 미니맵 이름표 자리까지 같아야 합니다.
// 맵 좌표 · 건물 · 길을 일부러 바꾼 PR이 아니면 이 값은 바뀌면 안 됩니다.
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.location = { search: "?mapStyle=classic" };
const v2 = await import("../src/data/campusV2.js");
const { WORLD } = await import("../src/data/world.js");
const { paintRegion } = await import("../src/gfx/campusV2Paint.js");
const { paintRegionB, pickPaintRegion, readMapStyle } = await import("../src/gfx/campusV2PaintB.js");
const { mapPropsOn } = await import("../src/gfx/mapPropsB.js");
const { placeBuildingLabel, estimateLabelSize } = await import("../src/data/buildingLabels.js");
const { guideSpotOf } = await import("../src/data/guides.js");

const fnv = (a) => {
  let h = 2166136261;
  for (let i = 0; i < a.length; i++) { h ^= a[i]; h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
};
const fnvText = (s) => fnv(Buffer.from(s));
const round = (v) => (typeof v === "number" ? Math.round(v) : v);

test("?mapStyle=classic 이면 예전 그림(판정 이름 \"default\"), 그림 · 맵 물체 스위치도 함께 예전 것", () => {
  assert.equal(v2.mapVariantOf("?mapStyle=classic"), "default");
  assert.equal(v2.MAP_VARIANT, "default");
  assert.equal(readMapStyle("?mapStyle=classic"), null);
  assert.equal(pickPaintRegion("?mapStyle=classic"), paintRegion);
  assert.notEqual(pickPaintRegion(""), paintRegion);
  assert.equal(pickPaintRegion(""), paintRegionB);
  assert.equal(mapPropsOn("?mapStyle=classic"), false);
  // ?map=v1(옛 맵 전체 되돌리기)과는 다른 스위치: classic 이어도 맵은 v2
  assert.equal(WORLD.version, "v2");
});

test("classic 걷기 판정 = 전환 전 main 기본 화면: 판정 격자 · 재질 격자 · 걷기 칸 수 · 닿는 격자점 수 · 시작 위치", () => {
  assert.equal(v2.GRID_W * v2.GRID_H, 410 * 383);
  assert.equal(fnv(v2.walkGrid()), "67cdc6ba");
  assert.equal(v2.walkGrid().reduce((s, v) => s + v, 0), 61383);
  assert.equal(fnv(v2.rasterize().mat), "3907ad10");
  assert.equal(v2.reachable().list.length, 54823);
  assert.deepEqual(v2.SPAWN, { x: 998, y: 1378 });
  // 새 그림체 지형(데크 계단 · 미네르바 입구)이 걷기 판정에 끼어들지 않음: 기본으로 쓰는 격자가 예전 격자 그 자체
  assert.equal(fnv(v2.walkGrid()), fnv(v2.walkGridOf("default")));
  assert.notEqual(fnv(v2.walkGrid()), fnv(v2.walkGridOf("b")));
});

test("classic 문 자리 = 전환 전 main 기본 화면(17개 건물, 면 포함). 역사기념관 문은 자동 계산 자리(동쪽 면)", () => {
  const doors = v2.BUILDINGS.map((b) => [b.id, v2.doorOf(b)?.x, v2.doorOf(b)?.y, v2.doorOf(b)?.face].join(":")).join(" ");
  assert.equal(doors, "main:1046:532:down humanities:1222:251:down tlc:1386:342:left flc:1483:562:left history:1162:638:down minerva:934:807:down law:674:527:down union:570:588:down social:510:670:right library:618:1002:right intl:1465:846:left grad:1380:1170:left press:1406:1415:down cyber:894:1379:down club:614:1216:up faculty:430:1198:right gatehouse:1070:1408:down");
  assert.equal(Boolean(v2.doorOf(v2.BUILDINGS.find((b) => b.id === "history")).fixed), false);
});

test("classic 퀴즈 상자 후보 = 전환 전 main 기본 화면(2,443곳, 자리까지 같음)", () => {
  const spots = v2.quizSpots();
  assert.equal(spots.length, 2443);
  assert.equal(fnv(Uint32Array.from(spots.flatMap((p) => [p.x, p.y]))), "bea3fd65");
});

test("classic 팻말 · 스탬프 랠리 부스 · 안내 자리 · 미니맵 이름표 자리 · 문 = 전환 전 main 기본 화면", () => {
  const rows = WORLD.buildings.map((b) => [b.id, b.sign && [round(b.sign.x), round(b.sign.y), b.sign.attached], b.booth && [round(b.booth.x), round(b.booth.y)], b.guide && [round(b.guide.x), round(b.guide.y)], b.mapLabel.map(round), b.door && [b.door.x, b.door.y]]);
  assert.equal(fnvText(JSON.stringify(rows)), "a22a2747");
  const labels = v2.BUILDINGS.map((b) => [b.id, Math.round(b.mapLabel[0]), Math.round(b.mapLabel[1]), b.guideAt ? "g" : ""].join(":")).join(" ");
  assert.equal(fnvText(labels), "17c83536");
});

test("classic 이름표: 고정 자리를 쓰지 않음 — Minerva Complex는 광장의 유리 천창(자기 건물) 위, 팻말은 이름표 옆 48px 안", () => {
  const own = (b, x, y) => v2.matAt(Math.floor(x), Math.floor(y)) === v2.BUILDING_BASE + b.index;
  for (const b of v2.BUILDINGS) {
    assert.equal(b.labelAt, undefined, `${b.id}: 새 그림체 전용 고정 이름표 자리가 예전 그림에 끼어듦`);
    const spot = placeBuildingLabel(b, (scale, lines) => estimateLabelSize(b.name, scale, lines), []);
    assert.ok(own(b, spot.x, spot.y), `${b.id}: 이름표가 건물 밖`);
  }
  const minerva = v2.BUILDINGS.find((b) => b.id === "minerva");
  const spot = placeBuildingLabel(minerva, (scale, lines) => estimateLabelSize(minerva.name, scale, lines), []);
  const { w, h } = estimateLabelSize(minerva.name, spot.scale, spot.lines);
  const g = guideSpotOf(minerva);
  const dx = Math.max(spot.x - w / 2 - g.x, 0, g.x - (spot.x + w / 2));
  const dy = Math.max(spot.y - h / 2 - g.y, 0, g.y - (spot.y + h / 2));
  assert.ok(Math.hypot(dx, dy) <= 48, `이름표에서 ${Math.round(Math.hypot(dx, dy))}px`);
});

test("classic 그림 = 전환 전 main 기본 화면과 맵 전체(1640×1532) 픽셀 하나 다르지 않음", () => {
  const px = pickPaintRegion("?mapStyle=classic")(0, 0, v2.WORLD_W, v2.WORLD_H);
  assert.equal(px.length, 1640 * 1532 * 4);
  assert.equal(fnv(px), "a00fbe19");
});
