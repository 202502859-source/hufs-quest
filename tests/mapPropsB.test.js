// 새 그림체(?mapStyle=b) 맵 물체(PNG): 스위치 · 파일 · 자리. 그림만 더하는 기능이라 걷기 판정은 tests/campusElevation.test.js가 그대로 지킵니다.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import { ANIMATED, BENCH_SETS_PX, FLAG_AT_M, STATIC, fountainCenter, mapPropsOn } from "../src/gfx/mapPropsB.js";
import { MAT, WORLD_H, WORLD_W, rasterize, toWorld } from "../src/data/campusV2.js";

test("맵 물체는 ?mapStyle=b 일 때만 켜지고 ?mapProps=0 으로 끌 수 있다", () => {
  assert.equal(mapPropsOn(""), false);
  assert.equal(mapPropsOn("?mapStyle=a"), false);
  assert.equal(mapPropsOn("?mapProps=1"), false);
  assert.equal(mapPropsOn("?mapStyle=b"), true);
  assert.equal(mapPropsOn("?mapStyle=b&mapProps=0"), false);
});

test("맵 물체 PNG가 저장소에 있고 합계가 300KB를 넘지 않는다", () => {
  const files = [...Object.values(ANIMATED), ...Object.values(STATIC)].map((p) => `public/${p.file}`);
  for (const f of files) assert.ok(existsSync(f), `${f} 없음`);
  const total = files.reduce((s, f) => s + statSync(f).size, 0);
  assert.ok(total < 300 * 1024, `합계 ${total}바이트`);
});

test("분수는 물 칸 위에, 깃발 · 의자 묶음은 맵 안의 건물이 아닌 자리에 선다", () => {
  const { mat, W } = rasterize();
  const at = ([x, y]) => mat[Math.round(y) * W + Math.round(x)];
  assert.equal(at(fountainCenter()), MAT.water);
  for (const p of [toWorld(FLAG_AT_M), ...BENCH_SETS_PX]) {
    assert.ok(p[0] > 0 && p[1] > 0 && p[0] < WORLD_W && p[1] < WORLD_H);
    assert.equal(at(p), MAT.pave, "포장 위");
  }
});
