// "시설 안내문" 팻말(13곳)과 스탬프 랠리 부스(4곳) 자리 · 크기(src/data/stampRallySpots.js)를 확인합니다. 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  BUILDINGS,
  BUILDING_BASE,
  CELL_PX,
  GRID_W,
  MAT,
  PASSAGES,
  QUIZ_LABEL_CLEAR,
  SPAWN,
  WORLD_H,
  WORLD_W,
  doorArtRect,
  doorFrontOf,
  doorOf,
  fits,
  gateRects,
  isReachable,
  matAt,
  moveFeet,
  quizBoxRect,
  quizSpots,
  reachable,
} from "../src/data/campusV2.js";
import { WORLD } from "../src/data/world.js";
import { MAP_VARIANT, minervaPitM, toMetersM } from "../src/data/campusV2.js";
import {
  BOOTH_BASE,
  BOOTH_FULL,
  BOOTH_MOVED_BY_HAND,
  BOOTH_PINNED,
  BOOTH_SCALE,
  BOOTH_SIGN_DISTANCE_RATIO,
  BOOTH_SIGN_DISTANCE_TOLERANCE,
  BOOTH_TALK,
  DOOR_ART_CLEAR,
  RALLY_SPOTS_BEFORE,
  SIGN_ALONG,
  SIGN_FOOT,
  SIGN_FULL,
  SIGN_SCALE,
  WALL_GAP,
  boothArtRect,
  boothDistanceExceptions,
  boothRect,
  boothTalkPoint,
  boothUsable,
  distanceBefore,
  feetHitBooth,
  feetHitSign,
  rallySpotsOf,
  rallyStops,
  signArtRect,
  signBlockRect,
  signSpotOf,
  signTalkPoint,
  signWallDistance,
} from "../src/data/stampRallySpots.js";
import { buildingTagRect, estimateLabelSize } from "../src/data/buildingLabels.js";
import { GUIDE_RANGE, nearestOfficePlace, officeSpot } from "../src/ui/officeView.js";
import { STAMP_RALLY_IDS } from "../shared/stampRally.js";
import { BOOTH_COLORS, BOOTH_SIZE, boothPixels } from "../src/gfx/rallyTextures.js";

const stops = rallyStops();
const signed = WORLD.buildings.filter((b) => b.sign);
const byId = (id) => BUILDINGS.find((b) => b.id === id);
const NOT_TARGETS = ["cyber", "gatehouse", "flc"];
const hit = (a, b, pad = 0) => a.x0 < b.x1 + pad && b.x0 - pad < a.x1 && a.y0 < b.y1 + pad && b.y0 - pad < a.y1;
const blockedByAll = (x, y) => signed.some((b) => feetHitSign(x, y, b.sign) || (b.booth && feetHitBooth(x, y, b.booth)));
// 1.5배를 못 맞춘 건물(가장 가까운 자리로 둠, PR에 보고): 인문과학관 — 문 왼쪽 아래가 수풀 · 차도로 막혀 109px(목표 121.5px)
// 12/2 19차: 새 그림체에서는 union 부스를 손으로 잔디광장 쪽(팻말 옆)으로 옮겨 1.5배 규칙 밖입니다(BOOTH_MOVED_BY_HAND). classic은 그대로.
const DISTANCE_EXCEPTIONS = [...BOOTH_MOVED_BY_HAND, "humanities"];

test("부스는 스탬프 랠리 4곳에만, 팻말은 시설 소개가 있는 13곳에(사이버관 · 외국어연수평가원은 팻말만, 정문안내실 · 열린 공간에는 없음)", () => {
  assert.deepEqual(WORLD.buildings.filter((b) => b.booth).map((b) => b.id).sort(), [...STAMP_RALLY_IDS].sort());
  assert.equal(signed.length, 13);
  for (const id of ["cyber", "flc"]) {
    const b = WORLD.buildings.find((x) => x.id === id);
    assert.equal(b.booth, null, id);
    assert.ok(b.sign, `${id}: 팻말`);
    assert.equal(rallySpotsOf(byId(id)), null, id);
  }
  const gatehouse = WORLD.buildings.find((x) => x.id === "gatehouse");
  assert.deepEqual([gatehouse.sign, gatehouse.booth, signSpotOf(byId("gatehouse"))], [null, null, null]);
  assert.ok(WORLD.openSpaces.every((s) => !s.booth && !s.sign), "정문 & 진입광장 등 열린 공간");
  assert.ok(NOT_TARGETS.every((id) => !STAMP_RALLY_IDS.includes(id)));
});

test("[Enter] 시설 소개는 모든 건물에서 팻말에서 열림(예전 안내원과 같은 거리 GUIDE_RANGE), 정문안내실은 안 열림", () => {
  for (const b of signed) {
    assert.equal(b.guide, null, `${b.id}: 안내원 NPC 없음`);
    assert.deepEqual(officeSpot(b), b.sign);
    const talk = signTalkPoint(b.sign);
    assert.equal(nearestOfficePlace(WORLD.buildings, talk.x, talk.y)?.id, b.id, `${b.id}: 팻말 앞에서 열림`);
    assert.equal(nearestOfficePlace([b], b.sign.x + GUIDE_RANGE + 4, b.sign.y), null);
  }
  const front = doorFrontOf(byId("gatehouse"));
  assert.notEqual(nearestOfficePlace(WORLD.buildings, front.x, front.y)?.id, "gatehouse");
});

// 12/2 19차: 부스만 80% → 72%로 10% 더 줄였습니다(종헌 요청). 아래 기대값의 부스 쪽 0.8을 BOOTH_SCALE(0.72)로 바꿨고, 팻말(0.8)은 그대로입니다.
// 부스 그림은 50×50으로 다시 그려 BOOTH_SCALE × BOOTH_SIZE.scale = 2/3(주인공 시트와 같은 화소 크기)로 놓습니다.
test("팻말 그림은 예전의 80%, 부스는 72%: 그림 칸 · 충돌 칸도 같은 배율, 화면에도 SIGN_SCALE · BOOTH_SCALE로 그림", () => {
  assert.deepEqual([SIGN_SCALE, BOOTH_SCALE], [0.8, 0.72]);
  const at = { x: 100, y: 100 };
  const round = (v) => Math.round(v * 100) / 100;
  const size = (r) => [r.x1 - r.x0, r.y1 - r.y0].map(round);
  // 80%로 줄이기 전: 부스 바닥 40×13, 부스 그림 칸 68×60, 팻말 그림 칸 56×32, 팻말 충돌 칸 10×7
  assert.deepEqual(size(boothRect(at)), [40 * 0.72, 13 * 0.72].map(round));
  assert.deepEqual(size(boothArtRect(at)), [68 * 0.72, 60 * 0.72].map(round));
  assert.deepEqual(size(signArtRect(at)), [56 * 0.8, 32 * 0.8].map(round));
  assert.deepEqual(size(signBlockRect(at)), [10 * 0.8, 7 * 0.8].map(round));
  assert.deepEqual(Object.fromEntries(Object.entries(BOOTH_BASE).map(([k, v]) => [k, round(v)])), { left: -14.4, right: 14.4, top: -5.76, bottom: 3.6 });
  assert.deepEqual([BOOTH_FULL.base.left, BOOTH_FULL.artHalfW, SIGN_FULL.halfW, SIGN_FULL.foot], [-20, 34, 28, 8]);
  assert.equal(SIGN_FOOT, 8 * 0.8);
  assert.equal(BOOTH_TALK.dy, Math.round(14 * 0.72));
  const scene = readFileSync(new URL("../src/scenes/CampusScene.js", import.meta.url), "utf8");
  // 12/3: 넓게 보는 화면에서는 팻말을 글자 보정 비율(k)만큼, 부스 그림을 그림 배율(sprite)만큼 더 키움(PC 전체 화면은 둘 다 1)
  assert.match(scene, /\.setScale\(texture\.scale \* SIGN_SCALE \* k\)/, "팻말 그림 배율");
  assert.match(scene, /const boothScale = BOOTH_SCALE \* BOOTH_SIZE\.scale \* sprite;\s*boothImage\.setScale\(boothScale\)/, "부스 그림 배율");
  // 화면 배율 2/3 = 주인공(32×32 시트를 2/3로 놓음)과 화소 크기가 같음. 그림(지붕 끝 ~ 발)이 그림 칸 · 충돌 칸 안에 들어옴
  const shown = BOOTH_SCALE * BOOTH_SIZE.scale;
  assert.ok(Math.abs(shown - 2 / 3) < 1e-9, `부스 화면 배율 ${shown}`);
  const art = boothArtRect(at);
  assert.ok(at.x - BOOTH_SIZE.originX * shown >= art.x0 && at.x + (BOOTH_SIZE.w - BOOTH_SIZE.originX) * shown <= art.x1, "부스 그림 가로가 그림 칸 밖");
  assert.ok(at.y - BOOTH_SIZE.originY * shown >= art.y0 && at.y + (BOOTH_SIZE.h - BOOTH_SIZE.originY) * shown <= art.y1, "부스 그림 세로가 그림 칸 밖");
  // 보이는 폭(지붕 48화소): 예전 44화소 × 0.8 = 35.2px → 32px(약 91%)
  assert.ok(Math.abs((48 * shown) / (44 * 0.8) - 0.9) < 0.02);
});

test("부스 그림(12/2 19차): 50×50, 바깥 1px 어두운 윤곽선, 파랑 · 하양 3단 명암, 디자인 요소(캐노피 · 다리 4개 · 남색 테이블 · 사람 · 그림자)가 그대로", () => {
  const { w, h, rgba } = boothPixels();
  assert.deepEqual([w, h, BOOTH_SIZE.w, BOOTH_SIZE.h], [50, 50, 50, 50]);
  const hex = (x, y) => "#" + [0, 1, 2].map((c) => rgba[(y * w + x) * 4 + c].toString(16).padStart(2, "0")).join("");
  const alpha = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : rgba[(y * w + x) * 4 + 3]);
  const count = {};
  let bare = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (alpha(x, y) !== 255) continue;
    count[hex(x, y)] = (count[hex(x, y)] ?? 0) + 1;
    // 윤곽선이 아닌 불투명 화소는 투명 · 그림자 화소와 바로 맞닿지 않음(= 바깥 둘레가 모두 윤곽선). 그림 끝(가장자리)에 닿은 화소는 없음
    if (hex(x, y) === BOOTH_COLORS.outline) continue;
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => alpha(x + dx, y + dy) !== 255)) bare += 1;
  }
  assert.equal(bare, 0, `윤곽선 없이 바깥에 닿은 화소 ${bare}개`);
  const C = BOOTH_COLORS;
  for (const key of ["blueLight", "blue", "blueDark", "whiteLight", "white", "whiteDark", "poleLight", "poleDark", "clothLight", "cloth", "clothDark", "tableEdge", "hair", "skin", "eye", "vest"]) assert.ok(count[C[key]] > 0, `${key} 색이 그림에 없음`);
  // 예전과 같은 색 계열: 지붕 파랑 · 남색 테이블 천
  assert.equal(C.blue, "#2f6fd0");
  // 캐노피 6줄: 지붕 가운데 높이에서 파랑 → 하양이 번갈아 6번
  const tones = [];
  for (let x = 0; x < w; x++) { const c = hex(x, 10); const tone = [C.blue, C.blueLight, C.blueDark, C.blueFold].includes(c) ? "b" : [C.white, C.whiteLight, C.whiteDark, C.whiteFold].includes(c) ? "w" : null; if (tone && tones[tones.length - 1] !== tone) tones.push(tone); }
  assert.equal(tones.join(""), "bwbwbw");
  // 바닥 그림자: 반투명 화소가 발 아래에 있음
  let shadow = 0;
  for (let y = 38; y < h; y++) for (let x = 0; x < w; x++) if (alpha(x, y) > 0 && alpha(x, y) < 255) shadow += 1;
  assert.ok(shadow > 100, `그림자 화소 ${shadow}`);
});

test("팻말은 문과 같은 외벽에 바짝 붙음(기둥 밑동이 외벽에서 4px 안), 문과 같은 방향, 문에서 16~48px 옆. Minerva Complex만 예외 자리", () => {
  const fronts = BUILDINGS.map(doorFrontOf).filter(Boolean);
  assert.deepEqual(signed.filter((b) => !b.sign.attached).map((b) => b.id), ["minerva"]);
  assert.equal(WALL_GAP, 2, "기둥 밑동과 외벽 사이");
  for (const b of signed.filter((x) => x.sign.attached)) {
    const raw = byId(b.id);
    const { sign } = b;
    const front = doorFrontOf(raw);
    assert.equal(sign.face, doorOf(raw).face, `${b.id}: 팻말 방향 = 문 방향`);
    const wall = signWallDistance(raw, sign);
    assert.ok(wall >= 1 && wall <= WALL_GAP + 2, `${b.id}: 기둥 밑동이 외벽에서 ${wall}px`);
    const vertical = sign.face === "left" || sign.face === "right";
    const along = Math.abs(vertical ? sign.y - (front.y - SIGN_FOOT / 2 + 0) : sign.x - front.x);
    assert.ok(SIGN_ALONG.includes(sign.along) && sign.along >= 16 && sign.along <= 48, `${b.id}: 문에서 ${sign.along}px 옆`);
    assert.ok(Math.abs(along - sign.along) <= 8, `${b.id}: 문 앞 줄에서 ${along}px`);
    // 그림(판)이 건물과 일부 겹침 = 외벽에 붙었다는 뜻
    const art = signArtRect(sign);
    let onBuilding = 0;
    for (let y = art.y0; y < art.y1; y += 2) for (let x = art.x0; x < art.x1; x += 2) if (matAt(Math.floor(x), Math.floor(y)) === BUILDING_BASE + raw.index) onBuilding += 1;
    // 위쪽 면 문(교수회관)은 팻말이 건물 위 끝 바로 앞에 서므로 그림이 건물과 겹치지 않음(기둥 밑동 거리로만 확인)
    if (sign.face !== "up") assert.ok(onBuilding > 0, `${b.id}: 팻말 그림이 건물에서 떨어져 있음`);
    // 팻말 앞에 말을 걸 칸이 있고, 문 앞 칸을 막지 않음
    const talk = signTalkPoint(sign);
    assert.ok(talk && fits(talk.x, talk.y) && isReachable(talk.x, talk.y) && !feetHitSign(talk.x, talk.y, sign), `${b.id}: 팻말 앞에 설 칸이 없음`);
    for (const f of fronts) assert.ok(!feetHitSign(f.x, f.y, sign), `${b.id}: 팻말이 문 앞 칸을 막음`);
  }
});

test("부스 자리 고정(12/2 19차): 4곳 모두 BOOTH_PINNED 자리 그대로(배율을 바꿔도 안 움직임), union만 새 그림체에서 잔디광장 쪽", () => {
  const key = MAP_VARIANT === "b" ? "b" : "default";
  assert.deepEqual(Object.keys(BOOTH_PINNED).sort(), [...STAMP_RALLY_IDS].sort());
  for (const { id, sign, booth } of stops) {
    assert.deepEqual([booth.x, booth.y], BOOTH_PINNED[id][key], `${id}: 고정 자리가 아님(조건에 안 맞아 탐색으로 돌아감)`);
    assert.ok(boothUsable({ x: booth.x, y: booth.y }, sign), `${id}: 고정 자리가 부스 조건에 안 맞음`);
  }
  // 다른 3곳은 두 그림체 모두 80% 때 자리 그대로, union은 classic만 그대로
  assert.deepEqual([BOOTH_PINNED.library.b, BOOTH_PINNED.humanities.b, BOOTH_PINNED.main.b, BOOTH_PINNED.union.default], [[682, 1050], [1170, 302], [1018, 606], [550, 654]]);
  assert.deepEqual(BOOTH_MOVED_BY_HAND, MAP_VARIANT === "b" ? ["union"] : []);
  if (MAP_VARIANT !== "b") return;
  // union 부스: 사회과학관 문보다 자기 문(국제학사 및 학생회관)에 가깝고, 예전 자리보다 잔디광장(lawn) 가운데에 가까움
  const union = stops.find((s) => s.id === "union").booth;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const own = doorFrontOf(byId("union")), social = doorFrontOf(byId("social"));
  assert.ok(dist(union, own) < dist(union, social), "union 부스가 사회과학관 문에 더 가까움");
  const before = { x: BOOTH_PINNED.union.default[0], y: BOOTH_PINNED.union.default[1] };
  assert.ok(dist(before, social) < dist(before, own) + 40, "예전 자리 설명이 맞지 않음");
  const lawn = WORLD.openSpaces.find((o) => o.id === "lawn");
  const ring = lawn.areaPolys[0];
  const lawnCenter = { x: ring.reduce((t, q) => t + q[0], 0) / ring.length, y: ring.reduce((t, q) => t + q[1], 0) / ring.length };
  assert.ok(dist(union, lawnCenter) < dist(before, lawnCenter), "잔디광장 쪽으로 가지 않음");
});

// 12/2 19차: 손으로 옮긴 부스(BOOTH_MOVED_BY_HAND = 새 그림체의 union)는 "문 반대쪽" 규칙의 예외입니다 — 잔디광장 쪽이 팻말과 같은 쪽이라서.
test("부스: 문을 사이에 두고 팻말 반대쪽(손으로 옮긴 부스 제외), 바닥 전체가 걸을 수 있는 칸이고 차도 · 건널목 · 주차장이 아님, 문 앞 · 팻말을 덮지 않고 앞에 설 자리가 있음", () => {
  const fronts = BUILDINGS.map(doorFrontOf).filter(Boolean);
  for (const { id, building, sign, booth } of stops) {
    const front = doorFrontOf(building);
    const vertical = sign.face === "left" || sign.face === "right";
    const side = (p) => Math.sign(vertical ? p.y - front.y : p.x - front.x);
    const expectedSide = BOOTH_MOVED_BY_HAND.includes(id) ? sign.side : -sign.side;
    assert.equal(side(booth), expectedSide, `${id}: 팻말 · 부스의 문 기준 쪽`);
    assert.equal(booth.side, expectedSide);
    const r = boothRect(booth);
    for (let y = r.y0; y <= r.y1; y += 2) {
      for (let x = r.x0; x <= r.x1; x += 2) {
        const m = matAt(x, y);
        assert.ok(m < BUILDING_BASE && ![MAT.road, MAT.crosswalk, MAT.parking, MAT.outerRoad, MAT.outside, MAT.forest, MAT.water].includes(m), `${id}: 부스 바닥 (${x}, ${y}) 재질 ${m}`);
      }
    }
    for (const f of fronts) assert.ok(!feetHitBooth(f.x, f.y, booth), `${id}: 부스가 문 앞 칸을 덮음`);
    assert.ok(!hit(boothArtRect(booth), signArtRect(sign)), `${id}: 부스 그림이 팻말 그림과 겹침`);
    const talk = boothTalkPoint(booth);
    assert.ok(fits(talk.x, talk.y) && isReachable(talk.x, talk.y) && !blockedByAll(talk.x, talk.y), `${id}: 부스 앞에 설 자리가 없음`);
  }
});

test("부스 ↔ 팻말 거리: 예전(RALLY_SPOTS_BEFORE)의 1.5배(±4px). 예외 건물은 목록에 있고 예전보다는 멀어짐", () => {
  assert.equal(BOOTH_SIGN_DISTANCE_RATIO, 1.5);
  assert.deepEqual(Object.keys(RALLY_SPOTS_BEFORE).sort(), [...STAMP_RALLY_IDS].sort());
  assert.deepEqual(boothDistanceExceptions(), DISTANCE_EXCEPTIONS);
  for (const { id, sign, booth } of stops) {
    const before = distanceBefore(id);
    const now = Math.hypot(sign.x - booth.x, sign.y - booth.y);
    assert.ok(Math.abs(now - booth.distance) < 0.01);
    if (BOOTH_MOVED_BY_HAND.includes(id)) {
      // 손으로 옮긴 부스(union): 팻말 옆에 둬도 된다는 요청이라 1.5배보다 짧음. 그림이 팻말과 겹치지 않는지만 확인(위 테스트) + 너무 붙지 않게 40px 이상
      assert.ok(now >= 40 && now < before * 1.5, `${id}(손으로 옮김): ${now.toFixed(1)}px`);
    } else if (DISTANCE_EXCEPTIONS.includes(id)) {
      assert.ok(now > before * 1.2 && now < before * 1.5, `${id}(예외): ${before.toFixed(1)} → ${now.toFixed(1)}px`);
    } else {
      assert.ok(Math.abs(now - before * 1.5) <= BOOTH_SIGN_DISTANCE_TOLERANCE, `${id}: ${before.toFixed(1)} → ${now.toFixed(1)}px (목표 ${(before * 1.5).toFixed(1)})`);
    }
  }
});

test("팻말 · 부스를 막아도 캠퍼스에서 끊기는 곳이 없음(모든 문 앞 · 요구된 통로가 그대로 이어짐)", () => {
  const key = (x, y) => ((y - 2) / CELL_PX) * GRID_W + (x - 2) / CELL_PX;
  const seen = new Uint8Array(GRID_W * (WORLD_H / CELL_PX));
  const queue = [[SPAWN.x, SPAWN.y]];
  seen[key(SPAWN.x, SPAWN.y)] = 1;
  for (let q = 0; q < queue.length; q++) {
    const [x, y] = queue[q];
    for (const [dx, dy] of [[CELL_PX, 0], [-CELL_PX, 0], [0, CELL_PX], [0, -CELL_PX]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= WORLD_W || ny >= WORLD_H || seen[key(nx, ny)] || !fits(nx, ny) || blockedByAll(nx, ny)) continue;
      seen[key(nx, ny)] = 1;
      queue.push([nx, ny]);
    }
  }
  const lostAll = reachable().list.filter(({ x, y }) => !seen[key(x, y)] && !blockedByAll(x, y));
  // 12/2 기본 전환(알려 둔 것): 새 그림체에서는 Minerva Complex 팻말이 꺼진 마당 바닥 유리문 앞에 서서, 팻말과 유리벽 사이의 격자점 2개가 팻말에 막혀 고립됩니다.
  // 지나갈 길이 아니라 팻말 뒤 틈이라 동선은 끊기지 않습니다. 이 2점(마당 안, 정확히 이 자리)만 예외로 두고 그 밖의 끊긴 칸은 0이어야 합니다. 예전 그림은 예외 없이 0(tests/mapClassic.test.js)
  const POCKET = ["1206,626", "1210,626"];
  const lost = lostAll.filter(({ x, y }) => !(MAP_VARIANT === "b" && POCKET.includes(`${x},${y}`) && minervaPitM(...toMetersM(x, y))));
  assert.ok(lostAll.length - lost.length <= POCKET.length);
  assert.equal(lost.length, 0, `끊긴 칸 ${lost.length}개, 예: ${JSON.stringify(lost.slice(0, 3))}`);
  for (const b of BUILDINGS) {
    const f = doorFrontOf(b);
    if (f) assert.ok(seen[key(f.x, f.y)], `${b.id}: 문 앞에 못 감`);
  }
  const snap = (v) => Math.floor(v / CELL_PX) * CELL_PX + CELL_PX / 2;
  for (const { name, segPx } of PASSAGES) {
    const [[x0, y0], [x1, y1]] = segPx;
    for (let i = 0; i <= 20; i++) {
      const x = snap(x0 + ((x1 - x0) * i) / 20);
      const y = snap(y0 + ((y1 - y0) * i) / 20);
      assert.ok(!stops.some((s) => feetHitBooth(x, y, s.booth)), `${name}: (${x}, ${y})가 부스에 막힘`);
    }
  }
});

test("팻말 · 부스는 통과할 수 없음(이동 판정)", () => {
  for (const { id, booth } of stops) {
    const r = boothRect(booth);
    let p = boothTalkPoint(booth);
    for (let i = 0; i < 30; i++) p = moveFeet(p.x, p.y, 0, -2, blockedByAll);
    assert.ok(!feetHitBooth(p.x, p.y, booth) && p.y > r.y1 - 8, `${id}: 부스를 뚫고 지나감 (${p.x}, ${p.y})`);
  }
  for (const b of signed) {
    const out = { down: [0, 1], up: [0, -1], right: [1, 0], left: [-1, 0] }[b.sign.face];
    let q = signTalkPoint(b.sign);
    for (let i = 0; i < 20; i++) q = moveFeet(q.x, q.y, -out[0] * 2, -out[1] * 2, blockedByAll);
    assert.ok(!feetHitSign(q.x, q.y, b.sign), `${b.id}: 팻말을 뚫고 지나감`);
  }
});

test("정문 기둥 · 현수막(#114)과 겹치지 않음: 팻말 · 부스 그림이 정문 그림에서 떨어져 있음", () => {
  const gate = gateRects().map((r) => ({ x0: r.x, y0: r.y, x1: r.x + r.w, y1: r.y + r.h }));
  for (const b of signed) {
    for (const r of gate) {
      assert.ok(!hit(signArtRect(b.sign), r), `${b.id}: 팻말이 정문 그림과 겹침`);
      if (b.booth) assert.ok(!hit(boothArtRect(b.booth), r), `${b.id}: 부스가 정문 그림과 겹침`);
    }
  }
});

test("문 그림을 팻말 · 부스가 덮지 않음(2px 여유)", () => {
  assert.equal(DOOR_ART_CLEAR, 2);
  const doors = BUILDINGS.map((b) => ({ id: b.id, rect: doorArtRect(b) })).filter((d) => d.rect);
  assert.ok(doors.length >= 13);
  for (const b of signed) {
    for (const d of doors) {
      assert.ok(!hit(signArtRect(b.sign), d.rect, DOOR_ART_CLEAR), `${b.id} 팻말이 ${d.id} 문 그림을 덮음`);
      if (b.booth) assert.ok(!hit(boothArtRect(b.booth), d.rect, DOOR_ART_CLEAR), `${b.id} 부스가 ${d.id} 문 그림을 덮음`);
    }
  }
});

test("퀴즈 상자 후보: 상자 16×16 + 흔들림 2px + 여유 4px가 건물 · 열린 공간 이름표, 팻말, 부스 칸과 안 겹침(정문 제외도 함께)", () => {
  const gate = gateRects().map((r) => ({ x0: r.x, y0: r.y, x1: r.x + r.w, y1: r.y + r.h }));
  // 화면(CampusScene.layoutNameTag)과 같은 피하기 목록으로 이름표 자리를 따로 다시 계산
  const avoid = [...gate, ...signed.map((b) => signArtRect(b.sign)), ...signed.filter((b) => b.booth).map((b) => boothArtRect(b.booth))];
  const blocks = [
    ...WORLD.buildings.flatMap((b) => ["ko", "en"].map((lang) => ({ name: `${b.id} 이름표(${lang})`, ...buildingTagRect(b, lang, avoid, gate) }))),
    ...WORLD.openSpaces.flatMap((s) =>
      ["ko", "en"].map((lang) => {
        const { w, h } = estimateLabelSize((lang === "en" ? s.nameEn : null) ?? s.name, 1, 1);
        return { name: `${s.id} 이름표(${lang})`, x0: s.tag.x - w / 2, x1: s.tag.x + w / 2, y0: s.tag.y - h / 2, y1: s.tag.y + h / 2 };
      }),
    ),
    ...signed.map((b) => ({ name: `${b.id} 팻말`, ...signArtRect(b.sign) })),
    ...signed.filter((b) => b.booth).map((b) => ({ name: `${b.id} 부스`, ...boothRect(b.booth) })),
  ];
  assert.equal(QUIZ_LABEL_CLEAR, 4);
  assert.deepEqual(quizBoxRect(0, 0, QUIZ_LABEL_CLEAR), { x0: -12, x1: 12, y0: -14, y1: 12 });
  const spots = WORLD.quizSpots();
  const v2Spots = new Set(quizSpots().map((p) => `${p.x},${p.y}`));
  assert.ok(spots.length > 100);
  for (const s of spots) {
    assert.ok(v2Spots.has(`${s.x},${s.y}`), `(${s.x}, ${s.y})는 정문 제외 목록에 없는 후보`);
    const q = quizBoxRect(s.x, s.y, QUIZ_LABEL_CLEAR);
    for (const r of blocks) assert.ok(q.x1 <= r.x0 || r.x1 <= q.x0 || q.y1 <= r.y0 || r.y1 <= q.y0, `(${s.x}, ${s.y}) 퀴즈 상자가 ${r.name}과(와) 겹침`);
  }
  const before = WORLD.quizSpots({ skipLabels: true }).length;
  assert.ok(before - spots.length > 0 && before - spots.length < 200, `빠진 후보 ${before - spots.length}개 (${before} → ${spots.length})`);
});

test("건물 이름표(한/영)가 팻말 · 부스 그림과 겹치지 않음(이름표가 팻말 칸을 피해 자리를 잡음)", () => {
  const gate = gateRects().map((r) => ({ x0: r.x, y0: r.y, x1: r.x + r.w, y1: r.y + r.h }));
  const arts = [...signed.map((b) => ({ id: `${b.id} 팻말`, ...signArtRect(b.sign) })), ...signed.filter((b) => b.booth).map((b) => ({ id: `${b.id} 부스`, ...boothArtRect(b.booth) }))];
  for (const b of WORLD.buildings) {
    for (const lang of ["ko", "en"]) {
      const tag = buildingTagRect(b, lang, [...gate, ...arts], gate);
      for (const a of arts) assert.ok(!hit(tag, a), `${b.id} 이름표(${lang})가 ${a.id}과(와) 겹침`);
    }
  }
});
