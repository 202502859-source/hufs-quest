// 미리 구운 새 그림체 맵(scripts/map/bake-campus-b.mjs → public/maps/campus-b.png)이 브라우저에서 그리는 그림과 픽셀 하나 다르지 않은지 확인합니다.
// 기준: docs/GRAPHICS.md 14-6. 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { WORLD_H, WORLD_W } from "../src/data/campusV2.js";
import { overlayPlacementsB, paintRegionB, releaseLayer, sampleLayer } from "../src/gfx/campusV2PaintB.js";
import { bakeCampusB, BAKED_PATH } from "../scripts/map/bake-campus-b.mjs";
import { decodePng } from "../scripts/map/png.mjs";

const fnv = (a) => {
  let h = 2166136261;
  for (let i = 0; i < a.length; i++) { h ^= a[i]; h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
};

test("구운 맵 PNG를 풀면 색칠 함수(paintRegionB)가 그린 맵 전체와 픽셀이 같다", () => {
  const { png, w, h, overlays } = bakeCampusB();
  assert.deepEqual([w, h], [WORLD_W, WORLD_H]);
  assert.ok(png.length < 700 * 1024, "PNG 크기 " + Math.round(png.length / 1024) + "KB");
  const decoded = decodePng(png);
  assert.deepEqual([decoded.w, decoded.h], [WORLD_W, WORLD_H]);
  const live = paintRegionB(0, 0, WORLD_W, WORLD_H);
  // 바닥과 따로 올리는 그림(본관 탑)도 구운 것과 그린 것이 같고, 자리 계산(그리지 않고 구함)과 크기가 맞음
  const places = overlayPlacementsB();
  assert.deepEqual(overlays.map((o) => o.key), places.map((p) => p.key));
  assert.ok(overlays.length >= 1, "탑 그림");
  sampleLayer().overlays.forEach((ov, k) => {
    const d = decodePng(overlays[k].png);
    assert.deepEqual([d.w, d.h], [places[k].w, places[k].h], "탑 그림 크기 = 자리 계산");
    assert.deepEqual([ov.x, ov.y, ov.baseY], [places[k].x, places[k].y, places[k].baseY]);
    assert.equal(fnv(d.rgba), fnv(ov.rgba), "구운 탑 그림과 그린 탑 그림이 다름");
    let solid = 0;
    for (let i = 3; i < d.rgba.length; i += 4) if (d.rgba[i] === 255) solid += 1; else assert.equal(d.rgba[i], 0, "반투명 픽셀 없음");
    assert.ok(solid > 3000, "탑 픽셀 수 " + solid);
  });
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
  // 배포(Vercel)에는 굽기에 필요한 두 파일만 올라감: scripts는 빼고 두 파일만 다시 포함
  const ignore = readFileSync(".vercelignore", "utf8").split(/\r?\n/).filter((l) => l && !l.startsWith("#"));
  const order = ["/scripts/*", "!/scripts/map/", "/scripts/map/*", "!/scripts/map/bake-campus-b.mjs", "!/scripts/map/png.mjs"].map((l) => ignore.indexOf(l));
  assert.ok(order.every((k) => k >= 0), ".vercelignore에 굽기 파일 규칙이 있어야 함");
  assert.deepEqual(order, [...order].sort((a, b) => a - b), ".vercelignore 규칙 순서");
  assert.ok(!ignore.includes("/scripts"), "/scripts 통째로 빼면 안쪽 파일을 다시 넣을 수 없음");
  assert.ok(ignore.includes("/data"));
  assert.match(pkg.scripts["bake:map"], /bake-campus-b\.mjs/);
  assert.ok(readFileSync(".gitignore", "utf8").split(/\r?\n/).includes(BAKED_PATH), ".gitignore에 " + BAKED_PATH);
  assert.ok(readFileSync(".gitignore", "utf8").split(/\r?\n/).includes("public/maps/campus-b-*.png"), ".gitignore에 탑 그림");
});

// prebuild 명령을 그대로 가져와, 굽기 모듈 자리만 바꿔 실행해 봅니다(셸은 npm과 같게).
const runPrebuild = (modulePath) => {
  const cmd = JSON.parse(readFileSync("package.json", "utf8")).scripts.prebuild.replace("./scripts/map/bake-campus-b.mjs", modulePath);
  assert.ok(cmd.includes(modulePath), "prebuild 명령에서 굽기 모듈 자리를 찾지 못함");
  return spawnSync(cmd, { shell: true, encoding: "utf8" });
};

test("prebuild: 굽기 스크립트가 없으면 경고 한 줄만 내고 종료 코드 0(배포를 막지 않음)", () => {
  const r = runPrebuild("./scripts/map/no-such-bake.mjs");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /\[bake\] skipped/);
  assert.equal(r.stderr.trim().split(/\r?\n/).length, 1, "경고는 한 줄");
});

test("prebuild: 굽다가 오류가 나도 경고 한 줄만 내고 종료 코드 0", () => {
  const dir = mkdtempSync(join(tmpdir(), "hufs-bake-"));
  try {
    const mod = join(dir, "throwing-bake.mjs");
    writeFileSync(mod, "export function writeBake() { throw new Error('boom'); }\n");
    const r = runPrebuild(pathToFileURL(mod).href);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stderr, /\[bake\] skipped.*boom/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// 굽기는 주소 없이 Node에서 돌므로, 그림이 "주소에 따라 달라지는 값"(예: 새 그림체 전용 문 자리)을 읽으면 구운 그림만 옛 자리로 그려집니다.
// 그림은 항상 새 그림체 기준 값을 써야 합니다(12/1: 역사기념관 문이 구운 그림에서만 옛 자리에 그려졌던 문제).
test("구운 그림의 역사기념관 문은 새 그림체 문 자리(남쪽 면, 분수 수반 옆)에 그려진다", async () => {
  const { BUILDINGS, doorOf, doorOfB } = await import("../src/data/campusV2.js");
  const { B_PALETTE } = await import("../src/gfx/campusV2PaintB.js");
  const history = BUILDINGS.find((b) => b.id === "history");
  // 12/2 기본 전환: 주소가 없으면 doorOf도 새 그림체 문 자리입니다. 예전 그림의 문 자리(동쪽 면 가운데쯤)는 고정값으로 둡니다(tests/mapClassic.test.js와 같은 값)
  const now = doorOfB(history), old = { x: 1162, y: 638 };
  assert.deepEqual([doorOf(history).x, doorOf(history).y], [now.x, now.y]);
  assert.notDeepEqual([now.x, now.y], [old.x, old.y]);
  const { rgba, w } = bakeCampusB();
  const hexAt = (x, y) => "#" + [0, 1, 2].map((k) => rgba[(y * w + x) * 4 + k].toString(16).padStart(2, "0")).join("");
  const doorColors = new Set([B_PALETTE.doorGlass, B_PALETTE.doorGap, B_PALETTE.topGlass, B_PALETTE.plinth]);
  const isDoor = (d) => [[-2, -3], [2, -3], [-2, -5], [2, -5]].filter(([ax, ay]) => doorColors.has(hexAt(d.x + ax, d.y + ay))).length >= 3;
  assert.ok(isDoor(now), "새 문 자리에 문 그림이 없음");
  assert.ok(!isDoor(old), "옛 문 자리에 문 그림이 남아 있음");
});
