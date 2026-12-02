// 새 그림체(?mapStyle=b) 맵 물체(PNG): 스위치 · 파일 · 자리. 그림만 더하는 기능이라 걷기 판정은 tests/campusElevation.test.js가 그대로 지킵니다.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import { ANIMATED, BENCH_SETS_PX, STATIC, fountainCenter, mapPropsOn } from "../src/gfx/mapPropsB.js";
import { CELL_PX, FEET, GRID_W, MAT, WORLD_H, WORLD_W, fits, quizSpots, rasterize, walkGrid } from "../src/data/campusV2.js";

test("맵 물체는 새 그림체(기본 · ?mapStyle=b)에서 켜지고 ?mapStyle=classic 에서는 꺼지며 ?mapProps=0 으로 끌 수 있다", () => {
  // 12/2 기본 전환: 주소에 아무것도 없으면 새 그림체라 맵 물체도 켜집니다
  assert.equal(mapPropsOn(""), true);
  assert.equal(mapPropsOn("?mapStyle=a"), true);
  assert.equal(mapPropsOn("?mapProps=1"), true);
  assert.equal(mapPropsOn("?mapStyle=b"), true);
  assert.equal(mapPropsOn("?mapStyle=b&mapProps=0"), false);
  assert.equal(mapPropsOn("?mapProps=0"), false);
  assert.equal(mapPropsOn("?mapStyle=classic"), false);
  assert.equal(mapPropsOn("?mapStyle=classic&mapProps=1"), false);
});

test("맵 물체 PNG가 저장소에 있고 합계가 300KB를 넘지 않는다", () => {
  const files = [...Object.values(ANIMATED), ...Object.values(STATIC)].map((p) => `public/${p.file}`);
  for (const f of files) assert.ok(existsSync(f), `${f} 없음`);
  const total = files.reduce((s, f) => s + statSync(f).size, 0);
  assert.ok(total < 300 * 1024, `합계 ${total}바이트`);
});

test("의자 묶음은 맵 안의 포장 위에 놓인다", () => {
  const { mat, W } = rasterize();
  for (const p of BENCH_SETS_PX) {
    assert.ok(p[0] > 0 && p[1] > 0 && p[0] < WORLD_W && p[1] < WORLD_H);
    assert.equal(mat[Math.round(p[1]) * W + Math.round(p[0])], MAT.pave, "포장 위");
  }
});

// 분수 수반(물)은 판정 격자에서 원래 막혀 있습니다(재질 water). 12/1에 "캐릭터가 물 위에 선다"는 지적이 있었지만 캡처용 순간 이동 때문이었고,
// 판정 격자는 고치지 않았습니다(전체 격자가 main과 같은지는 tests/campusElevation.test.js가 해시로 확인).
test("지구본 분수: 수반(물) 칸은 걸을 수 없고, 붉은 벽돌 바닥은 걸을 수 있고, 퀴즈 상자는 수반 안에 생기지 않는다", () => {
  const { mat, W } = rasterize();
  const grid = walkGrid();
  const [cx, cy] = fountainCenter();
  assert.equal(mat[cy * W + cx], MAT.water);
  let water = 0;
  for (let k = 0; k < grid.length; k++) {
    const i = k % GRID_W, j = Math.floor(k / GRID_W);
    if (mat[(j * CELL_PX + 2) * W + i * CELL_PX + 2] !== MAT.water) continue;
    water += 1;
    assert.equal(grid[k], 0, `물 칸 (${i}, ${j})이 열려 있음`);
  }
  assert.ok(water >= 60 && water <= 80, "수반 칸 수(반지름 약 4.7m): " + water);
  // 발 상자가 물에 조금이라도 걸치면 설 수 없음: 가운데에서 여덟 방향으로 반지름 3m(12px)까지
  for (let a = 0; a < 8; a++) for (const r of [0, 6, 12]) {
    const x = cx + Math.cos((a * Math.PI) / 4) * r, y = cy - (FEET.top + FEET.bottom) / 2 + Math.sin((a * Math.PI) / 4) * r;
    assert.equal(fits(x, y), false, `수반 안 (${Math.round(x)}, ${Math.round(y)})에 설 수 있음`);
  }
  // 수반 바깥의 벽돌 바닥(가운데에서 7.5m)은 걸을 수 있음
  for (const [dx, dy] of [[30, 0], [-30, 0], [0, 30], [0, -34]]) assert.equal(fits(cx + dx, cy + dy), true, `벽돌 바닥 (${dx}, ${dy})에 설 수 없음`);
  // 스프라이트 깊이 기준(수반 앞 가장자리 = 가운데 + 14px): 수반 아래쪽에 설 수 있는 가장 가까운 자리의 캐릭터 y가 그보다 커서 캐릭터가 앞에 그려짐
  let nearestBelow = null;
  for (let y = cy; y < cy + 40 && nearestBelow === null; y++) if (fits(cx, y)) nearestBelow = y;
  assert.ok(nearestBelow > cy + 14, "수반 바로 아래에 선 캐릭터 y = " + nearestBelow);
  for (const s of quizSpots()) assert.notEqual(mat[Math.round(s.y) * W + Math.round(s.x)], MAT.water, "퀴즈 상자 자리가 물 위");
});

// 기본 전환 스위치: 그림(readMapStyle) · 맵 물체(mapPropsOn)와 걷기 판정 · 이름표 자리(mapVariantOf)가 같은 주소에서 항상 같은 값이어야 합니다.
// 지금은 readMapStyle이 mapVariantOf를 그대로 쓰므로 스위치는 한 곳(src/data/campusV2.js mapVariantOf)입니다. 새 그림체를 기본으로 바꿀 때 이 테스트로 확인합니다.
test("기본 전환 스위치: 그림 쪽과 판정 쪽이 같은 주소에서 항상 같은 값(?mapStyle=b / classic / 없음 / 이상한 값)", async () => {
  const { mapVariantOf } = await import("../src/data/campusV2.js");
  const { readMapStyle, pickPaintRegion, paintRegionB } = await import("../src/gfx/campusV2PaintB.js");
  for (const search of ["?mapStyle=b", "", "?mapStyle=zzz", "?mapStyle=B", "?mapStyle=", "?other=1&mapStyle=b", "?mapStyle=b&mapProps=0", "?mapStyle=classic", "?other=1&mapStyle=classic", "?mapStyle=classic&mapProps=1", "?mapStyle=Classic"]) {
    const variantB = mapVariantOf(search) === "b";
    assert.equal(readMapStyle(search) === "b", variantB, `그림 스위치와 판정 스위치가 다름: "${search}"`);
    assert.equal(pickPaintRegion(search) === paintRegionB, variantB, `색칠 함수: "${search}"`);
    if (!variantB) assert.equal(mapPropsOn(search), false, `새 그림체가 아닌데 맵 물체가 켜짐: "${search}"`);
  }
  assert.equal(mapVariantOf("?mapStyle=b"), "b");
  // 12/2 기본 전환: 없음 · 모르는 값은 새 그림체, classic 만 예전 그림("default"는 코드 안에서 예전 그림을 가리키는 이름)
  assert.equal(mapVariantOf(""), "b");
  assert.equal(mapVariantOf("?mapStyle=zzz"), "b");
  assert.equal(mapVariantOf("?mapStyle=classic"), "default");
  // 스위치가 한 곳인지: 그림 쪽 파일이 주소를 직접 읽지 않고 mapVariantOf를 씀
  const { readFileSync } = await import("node:fs");
  const paintSrc = readFileSync("src/gfx/campusV2PaintB.js", "utf8");
  assert.match(paintSrc, /export const readMapStyle = \(search = ""\) => \(mapVariantOf\(search\) === "b"/);
});

test("역사관 남쪽 분수 물줄기: 4프레임, 8~12개가 한 줄로, 모두 수반(막힌 칸) 안", async () => {
  const { jetFrames, jetPositions, JET_FRAME_MS } = await import("../src/gfx/mapPropsB.js");
  const { HISTORY_FOUNTAIN_M } = await import("../src/data/campusV2Data.js");
  const { toMetersM, walkGridOf, GRID_W } = await import("../src/data/campusV2.js");
  const pos = jetPositions();
  assert.ok(pos.length >= 8 && pos.length <= 12);
  const b = walkGridOf("b"), F = HISTORY_FOUNTAIN_M;
  for (const [x, y] of pos) {
    const [E, N] = toMetersM(x, y);
    assert.ok(E > F.e0 + 0.7 && E < F.e1 - 0.7 && N > F.n0 + 0.7 && N < F.n1 - 0.7, "물줄기가 수반 물 안");
    assert.equal(b[(y >> 2) * GRID_W + (x >> 2)], 0, "물줄기 자리는 걸을 수 없는 칸");
  }
  const j = jetFrames();
  assert.equal(j.frames.length, 4);
  assert.ok(JET_FRAME_MS >= 120 && JET_FRAME_MS <= 160);
  const sig = j.frames.map((f) => f.reduce((s, v, i) => (s + v * (i % 251 + 1)) % 1000003, 0));
  assert.equal(new Set(sig).size, 4, "프레임 4장이 모두 다름");
  for (const f of j.frames) { let solid = 0; for (let i = 3; i < f.length; i += 4) if (f[i]) solid += 1; assert.ok(solid > pos.length * 14, "물줄기 픽셀 수 " + solid); }
});
