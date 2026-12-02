// 12/2 18차 확인: 국제관 · 대학원 각도(대운동장 긴 변과 나란히), 출판부 → 신관(새 그림체만). 실행: npm test
// 예전 그림(?mapStyle=classic)이 한 칸도 바뀌지 않았는지는 tests/mapClassic.test.js와 아래 "예전 그림" 테스트가 봅니다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BUILDINGS, BUILDING_BASE, CELL_PX, MAP_VARIANT, WORLD_H, WORLD_W, cellWalkable, doorFrontOf, doorOf, fits, isReachable, matAt, rasterOf, toWorld } from "../src/data/campusV2.js";
import { BUILDINGS_M, NEWHALL_FRONT_PX } from "../src/data/campusV2Data.js";
import { BUILDING_INFO, PENDING } from "../src/data/buildingInfo.js";
import { MAIN, NEWHALL } from "../src/gfx/campusV2BuildingsB.js";
import { overlayPlacementsB } from "../src/gfx/campusV2PaintB.js";
import { WORLD } from "../src/data/world.js";
import { hasOfficeInfo } from "../src/ui/officeView.js";
import { placeBuildingLabel, estimateLabelSize } from "../src/data/buildingLabels.js";

const byId = (id) => BUILDINGS.find((b) => b.id === id);
// 화면에서 세로(= 대운동장 긴 변 방향)와 이루는 각도(도). 0이면 나란함
const offVertical = ([x0, y0], [x1, y1]) => { const a = Math.abs((Math.atan2(x1 - x0, y1 - y0) * 180) / Math.PI); return Math.min(a, 180 - a); };
const longEdges = (poly) => poly.map((p, i) => [p, poly[(i + 1) % poly.length]]).sort((e, f) => Math.hypot(f[0][0] - f[1][0], f[0][1] - f[1][1]) - Math.hypot(e[0][0] - e[1][0], e[0][1] - e[1][1])).slice(0, 2);

test("기본 화면은 새 그림체: 건물 17곳 그대로, 출판부 칸은 신관(이름 '신관', 시설 안내 · 팻말 없음)", () => {
  assert.equal(MAP_VARIANT, "b");
  assert.equal(BUILDINGS.length, 17);
  assert.equal(byId("press"), undefined, "새 그림체에 출판부가 남아 있음");
  const nh = byId("newhall");
  assert.equal(nh.index, BUILDINGS_M.findIndex((b) => b.id === "press"), "신관은 출판부 칸(순서 그대로)을 씀");
  assert.deepEqual([nh.name, nh.nameEn], ["신관", "New Building"]);
  assert.equal(BUILDING_INFO.press, undefined);
  assert.equal(hasOfficeInfo("newhall"), false);
  const placed = WORLD.buildings.find((b) => b.id === "newhall");
  assert.ok(placed && !placed.sign && !placed.booth, "신관에는 팻말 · 부스가 없음");
  assert.ok(!JSON.stringify(PENDING ?? "").includes("출판부"), "확인 대기 목록에 출판부가 남아 있음");
});

test("예전 그림의 맵 데이터는 그대로: 출판부 칸의 원래 모양 · 이름, 국제관 · 대학원의 원래 윤곽", () => {
  const press = BUILDINGS_M.find((b) => b.id === "press");
  assert.deepEqual([press.name, press.nameEn], ["출판부", "Univ. Press"]);
  // 예전 그림의 재질 격자에서 세 건물 자리는 원래 다각형 가운데가 그 건물
  const old = rasterOf("default").mat;
  for (const id of ["intl", "grad", "press"]) {
    const raw = BUILDINGS_M.find((b) => b.id === id), index = BUILDINGS_M.indexOf(raw);
    for (const poly of raw.polys) {
      const px = poly.map(toWorld), cx = Math.floor(px.reduce((s, p) => s + p[0], 0) / px.length), cy = Math.floor(px.reduce((s, p) => s + p[1], 0) / px.length);
      assert.equal(old[cy * WORLD_W + cx], BUILDING_BASE + index, `${id}: 예전 그림의 건물 자리가 바뀜`);
    }
  }
});

test("국제관 막대 · 대학원 · 신관의 긴 변이 대운동장 긴 변(화면 세로)과 나란함(1° 안), 모두 맵 안", () => {
  const intlBar = byId("intl").polysPx[1], grad = byId("grad").polysPx[0], nh = byId("newhall").polysPx[0];
  for (const [name, poly] of [["국제관 막대", intlBar], ["대학원", grad]]) for (const [p, q] of longEdges(poly)) assert.ok(offVertical(p, q) < 1, `${name} 긴 변이 ${offVertical(p, q).toFixed(2)}° 어긋남`);
  // 신관은 대학원과 나란한 직사각형(앞면 = 왼쪽 변이 세로)
  for (const [p, q] of nh.map((p, i) => [p, nh[(i + 1) % nh.length]])) assert.ok(offVertical(p, q) < 1 || Math.abs(offVertical(p, q) - 90) < 1, "신관 변이 운동장과 나란하지 않음");
  for (const id of ["intl", "grad", "newhall"]) for (const poly of byId(id).polysPx) for (const [x, y] of poly) assert.ok(x >= 0 && y >= 0 && x <= WORLD_W && y <= WORLD_H, `${id}: 맵 밖 (${x.toFixed(0)}, ${y.toFixed(0)})`);
  // 세 건물은 서로 겹치지 않음(재질 격자에서 각자 자기 칸을 가짐)
  for (const id of ["intl", "grad", "newhall"]) { const b = byId(id), [cx, cy] = [Math.floor((b.box.x0 + b.box.x1) / 2), Math.floor((b.box.y0 + b.box.y1) / 2)]; if (id !== "intl") assert.equal(matAt(cx, cy), BUILDING_BASE + b.index, `${id} 가운데`); }
});

test("정문: 국제관 · 대학원은 운동장 쪽(왼쪽 면), 신관은 진입광장 쪽(왼쪽 면). 문 앞까지 걸어서 닿음", () => {
  for (const id of ["intl", "grad", "newhall"]) {
    const b = byId(id), door = doorOf(b), front = doorFrontOf(b);
    assert.equal(door.face, "left", id);
    assert.ok(front.x < door.x, `${id}: 문 앞이 건물 왼쪽이 아님`);
    assert.ok(fits(front.x, front.y) && isReachable(front.x, front.y), `${id}: 문 앞에 못 감`);
  }
  // 시설 안내 팻말(국제관 · 대학원)은 새 정문 가까이 — 다른 건물의 팻말과 같은 범위(가장 먼 본관이 50px)
  for (const id of ["intl", "grad"]) {
    const b = WORLD.buildings.find((x) => x.id === id), door = doorOf(byId(id));
    assert.ok(b.sign, `${id}: 팻말 없음`);
    assert.ok(Math.hypot(b.sign.x - door.x, b.sign.y - door.y) <= 52, `${id}: 팻말이 정문에서 ${Math.hypot(b.sign.x - door.x, b.sign.y - door.y).toFixed(0)}px`);
  }
});

test("신관: 건물 자리는 전부 막히고, 앞마당(판석 · 붉은 벽돌 단)은 걸을 수 있음. 높이 132px(본관 탑보다 높음), 벽은 따로 올리는 이미지", () => {
  const nh = byId("newhall");
  let inside = 0;
  for (let j = Math.ceil(nh.box.y0 / CELL_PX); j < Math.floor(nh.box.y1 / CELL_PX); j++) for (let i = Math.ceil(nh.box.x0 / CELL_PX); i < Math.floor(nh.box.x1 / CELL_PX); i++) { assert.equal(cellWalkable(i, j), false, `신관 안 (${i}, ${j})이 열림`); inside += 1; }
  assert.ok(inside > 150, `신관 칸 ${inside}`);
  const { slab, brick } = NEWHALL_FRONT_PX;
  for (const r of [slab, brick]) for (let y = r.y0 + 2; y < r.y1; y += CELL_PX) for (let x = r.x0 + 2; x < Math.min(r.x1, nh.box.x0 - CELL_PX); x += CELL_PX) assert.equal(cellWalkable(Math.floor(x / CELL_PX), Math.floor(y / CELL_PX)), true, `앞마당 (${x}, ${y})이 막힘`);
  assert.equal(NEWHALL.top, 132);
  assert.ok(NEWHALL.top > MAIN.towerTop, "신관이 본관 탑보다 낮음");
  // 벽은 바닥 그림과 따로 올리는 이미지(깊이 = 밑변 y)라 건물 뒤로 간 캐릭터가 가려짐: 이미지 밑변이 건물 자리 아래 끝, 높이는 132px 이상
  const ov = overlayPlacementsB().find((o) => o.key === "newhall");
  assert.ok(ov, "신관 벽 이미지 자리가 없음");
  assert.ok(ov.h >= NEWHALL.top && Math.abs(ov.baseY - nh.box.y1) <= 2, `벽 이미지 높이 ${ov.h} · 밑변 ${ov.baseY}`);
  assert.ok(ov.y >= 0, "벽 이미지가 맵 위로 잘림");
});

test("신관 이름표: 벽 그림 위(건물 자리 안, 앞면 벽) 고정 자리 — 한 · 영 모두 벽 폭 안", () => {
  const nh = byId("newhall");
  for (const name of [nh.name, nh.nameEn]) {
    const spot = placeBuildingLabel(nh, (scale, lines) => estimateLabelSize(name, scale, lines), []);
    assert.equal(spot.fit, "fixed");
    const { w } = estimateLabelSize(name, spot.scale, 1);
    assert.ok(spot.x - w / 2 >= nh.box.x0 && spot.x + w / 2 <= nh.box.x1, `"${name}" 이름표(폭 ${w.toFixed(0)})가 벽 밖으로 나감`);
    assert.ok(nh.labelAt.depth > nh.box.y1, "이름표가 벽 그림 밑에 깔림");
  }
});

// 12/2 18차 손질(그림만): 일반대학원 지붕 틀 · 방수 바닥, 신관 그림자가 대학원 지붕에, 국제관 잔디 틈 메움
test("그림: 대학원 지붕은 화강석 틀 + 잔디와 다른 짙은 녹색 바닥, 신관 그림자가 대학원 지붕 위에, 국제관 덩어리 사이 잔디 틈은 메워짐", async () => {
  const { paintRegionB, B_PALETTE } = await import("../src/gfx/campusV2PaintB.js");
  const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)].join(",");
  const at = (x, y) => { const p = paintRegionB(x, y, 1, 1); return `${p[0]},${p[1]},${p[2]}`; };
  const grad = byId("grad"), x0 = Math.ceil(grad.box.x0), y0 = Math.ceil(grad.box.y0);
  // 틀(가장자리 윤곽에서 2px 안쪽) · 방수 바닥(그림자 밖 왼쪽 위)
  assert.equal(at(x0 + 1, y0 + 60), hex(B_PALETTE.gdFrame), "대학원 지붕 왼쪽 틀"); // 가장자리 윤곽 1px · 밝은 윗면 1px 다음
  const membrane = new Set([B_PALETTE.gdMembrane, B_PALETTE.gdMembraneLight, B_PALETTE.gdMembraneLine].map(hex));
  assert.ok(membrane.has(at(x0 + 15, y0 + 42)), "대학원 지붕 바닥이 방수 바닥 색이 아님");
  const lawn = new Set([B_PALETTE.lawn, B_PALETTE.lawnDark, B_PALETTE.lawnLight, B_PALETTE.lawnPatch].map(hex));
  assert.ok(!lawn.has(at(x0 + 15, y0 + 42)));
  // 그림자: 신관 바로 위 대학원 지붕 오른쪽은 같은 줄의 그림자 밖(왼쪽 끝 바닥)보다 어두움
  const lum = (s) => s.split(",").map(Number).reduce((a, b) => a + b, 0);
  const sy = y0 + 140;
  assert.ok(lum(at(x0 + 55, sy)) < lum(at(x0 + 15, y0 + 42)) * 0.85, "신관 그림자가 대학원 지붕에 없음");
  // 국제관: 원통 · 막대 · 연결부 사이에 갇힌 칸(재질은 잔디 그대로)이 잔디 색으로 남지 않음
  const intl = byId("intl"), id = BUILDING_BASE + intl.index;
  let pocket = 0;
  for (let y = 846; y < 856; y++) for (let x = 1460; x < 1482; x++) if (matAt(x, y) !== id) { pocket += 1; assert.ok(!lawn.has(at(x, y)), `국제관 틈 (${x}, ${y})이 잔디 색`); }
  assert.ok(pocket > 20, `틈 칸 ${pocket}`);
});
