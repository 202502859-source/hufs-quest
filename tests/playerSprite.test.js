// 주인공 그림을 바꿔도 걷기 판정(발 상자 10×7)이 그대로인지, 시트 json에 필요한 프레임이 다 있는지 확인합니다.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FEET } from "../src/data/campusV2.js";
import { PLAYER_DIRS, V2_DEFAULT_SCALE, WALK_FRAMES, bodyWorldRect, playerLayout, readPlayerOptions } from "../src/gfx/playerSprite.js";

const near = (a, b) => Math.abs(a - b) < 1e-9;

test("발 상자는 옛 그림 · 2/3 배율 · 32px 그대로 모두 FEET(10×7)와 같다", () => {
  for (const layout of [playerLayout("v1"), playerLayout("v2", V2_DEFAULT_SCALE), playerLayout("v2", 1)]) {
    const rect = bodyWorldRect(layout);
    for (const side of ["left", "right", "top", "bottom"]) {
      assert.ok(near(rect[side], FEET[side]), `${layout.version} x${layout.scale} ${side}: ${rect[side]}`);
    }
  }
});

test("옛 그림 몸통 값은 예전 코드와 같다(setSize(10, 7).setOffset(3, 9))", () => {
  assert.deepEqual(playerLayout("v1").body, { w: 10, h: 7, ox: 3, oy: 9 });
});

test("새 그림의 발바닥(위에서 30px)이 발 상자 아래 끝에 온다", () => {
  for (const scale of [V2_DEFAULT_SCALE, 1]) {
    const { originY, size } = playerLayout("v2", scale);
    assert.ok(near((30 - originY * size) * scale, FEET.bottom));
  }
});

test("2/3 배율은 그림 왼쪽 위 모서리가 화면 정수 픽셀(카메라 3배)에 놓인다", () => {
  const { originX, originY, size, scale } = playerLayout("v2", V2_DEFAULT_SCALE);
  for (const origin of [originX, originY]) {
    const screen = origin * size * scale * 3;
    assert.ok(near(screen, Math.round(screen)), `${screen}`);
  }
});

test("주소 옵션: 기본은 새 그림 2/3 배율, ?char=v1 · ?charScale=1", () => {
  assert.deepEqual(readPlayerOptions(""), { version: "v2", scale: V2_DEFAULT_SCALE });
  assert.equal(readPlayerOptions("?char=v1").version, "v1");
  assert.equal(readPlayerOptions("?charScale=1").scale, 1);
  assert.equal(readPlayerOptions("?charScale=3").scale, V2_DEFAULT_SCALE);
});

test("시트 json에 4방향 서 있기 1장 + 걷기 6장이 32×32로 들어 있다", () => {
  const { frames, meta } = JSON.parse(readFileSync(new URL("../public/sprites/player/player.json", import.meta.url), "utf8"));
  assert.equal(meta.image, "player.png");
  for (const dir of PLAYER_DIRS) {
    const names = [`${dir}-idle`, ...Array.from({ length: WALK_FRAMES }, (_, i) => `${dir}-walk-${i}`)];
    for (const name of names) {
      assert.ok(frames[name], name);
      assert.deepEqual([frames[name].frame.w, frames[name].frame.h], [32, 32]);
    }
  }
  assert.equal(Object.keys(frames).length, PLAYER_DIRS.length * (WALK_FRAMES + 1));
});
