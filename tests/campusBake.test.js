// 미리 구운 새 그림체 맵(scripts/map/bake-campus-b.mjs → public/maps/campus-b.png)이 브라우저에서 그리는 그림과 픽셀 하나 다르지 않은지 확인합니다.
// 기준: docs/GRAPHICS.md 14-6. 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WORLD_H, WORLD_W } from "../src/data/campusV2.js";
import { paintRegionB, releaseLayer } from "../src/gfx/campusV2PaintB.js";
import { bakeCampusB, BAKED_PATH } from "../scripts/map/bake-campus-b.mjs";
import { decodePng } from "../scripts/map/png.mjs";

const fnv = (a) => {
  let h = 2166136261;
  for (let i = 0; i < a.length; i++) { h ^= a[i]; h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
};

test("구운 맵 PNG를 풀면 색칠 함수(paintRegionB)가 그린 맵 전체와 픽셀이 같다", () => {
  const { png, w, h } = bakeCampusB();
  assert.deepEqual([w, h], [WORLD_W, WORLD_H]);
  assert.ok(png.length < 700 * 1024, "PNG 크기 " + Math.round(png.length / 1024) + "KB");
  const decoded = decodePng(png);
  assert.deepEqual([decoded.w, decoded.h], [WORLD_W, WORLD_H]);
  const live = paintRegionB(0, 0, WORLD_W, WORLD_H);
  releaseLayer();
  assert.equal(decoded.rgba.length, live.length);
  assert.equal(fnv(decoded.rgba), fnv(live), "구운 그림과 그린 그림의 해시가 다름");
  // 브라우저가 조각으로 자르는 자리(2×2)도 같은지: 조각 하나를 따로 그려 구운 그림의 같은 자리와 비교
  const cw = Math.ceil(WORLD_W / 2), ch = Math.ceil(WORLD_H / 2);
  const part = paintRegionB(cw, ch, WORLD_W - cw, WORLD_H - ch);
  releaseLayer();
  for (let y = 0; y < WORLD_H - ch; y += 7) for (let x = 0; x < WORLD_W - cw; x += 5) {
    const a = (y * (WORLD_W - cw) + x) * 4, b = ((y + ch) * WORLD_W + x + cw) * 4;
    if (part[a] !== decoded.rgba[b] || part[a + 1] !== decoded.rgba[b + 1] || part[a + 2] !== decoded.rgba[b + 2]) assert.fail(`조각 픽셀 (${x}, ${y})이 다름`);
  }
});

test("빌드 때 자동으로 굽고(prebuild), 구운 파일은 커밋하지 않는다(.gitignore)", () => {
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  assert.match(pkg.scripts.prebuild, /bake-campus-b\.mjs/);
  assert.match(pkg.scripts["bake:map"], /bake-campus-b\.mjs/);
  assert.ok(readFileSync(".gitignore", "utf8").split(/\r?\n/).includes(BAKED_PATH), ".gitignore에 " + BAKED_PATH);
});
