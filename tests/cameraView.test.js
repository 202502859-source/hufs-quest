// 12/3 캠퍼스 시야 맞추기(PM 결정: 이종헌): 화면 크기마다 카메라 배율을 정해 지도가 PC 전체 화면만큼(640 × 342 월드 px) 보이게 하고,
// 지도 위 글자는 k = 3 ÷ 배율만큼 키워 화면에서 지금 크기로, 캐릭터 · 부스 그림은 SPRITE_GROW만큼 키웁니다(src/ui/firstScreen.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CAMERA_VIEW,
  CAMERA_ZOOM,
  CAMERA_ZOOM_MIN,
  CAMERA_ZOOM_STEP,
  NAME_TAG_GROW,
  SPRITE_GROW,
  campusView,
  campusZoom,
  firstCamera,
  gateThings,
  readViewOptions,
  signThings,
  spriteScaleOf,
  textScaleOf,
  toScreen,
} from "../src/ui/firstScreen.js";
import { gateRects } from "../src/data/campusV2.js";
import { FEET } from "../src/data/campusV2.js";
import { SIGN_FOOT } from "../src/data/stampRallySpots.js";
import { V2_DEFAULT_SCALE, bodyWorldRect, playerLayout } from "../src/gfx/playerSprite.js";

const near = (a, b, eps = 1e-3) => Math.abs(a - b) < eps;

// 확인한 화면: 게임 크기는 src/viewport.js가 정하는 값(PC는 pcViewportSize — tests/viewport.test.js, 휴대폰 가로는 높이 540)
const SCREENS = [
  { name: "PC 1440×770(배율 200%, 종헌 전체 화면)", game: { width: 1920, height: 1027 }, zoom: 3 },
  { name: "PC 1920×1080(100%)", game: { width: 1920, height: 1080 }, zoom: 3 },
  { name: "PC 1366×768(100%)", game: { width: 1366, height: 768 }, zoom: 1366 / 640 },
  { name: "PC 반쪽 720×770(200%)", game: { width: 960, height: 720 }, zoom: 1.5 },
  { name: "휴대폰 가로 844×390", game: { width: Math.round(540 * (844 / 390)), height: 540 }, zoom: 540 / 342 },
  { name: "휴대폰 가로 748×300(21:9로 잘림)", game: { width: Math.round(540 * (21 / 9)), height: 540 }, zoom: 540 / 342 },
];

test("카메라 배율 = min(게임 높이 ÷ 342, 게임 폭 ÷ 640)을 1.5~3 사이로: PC 전체 화면은 3 그대로, 휴대폰 가로는 약 1.58", () => {
  assert.deepEqual(CAMERA_VIEW, { w: 640, h: 342 });
  assert.equal(CAMERA_ZOOM, 3);
  assert.equal(CAMERA_ZOOM_MIN, 1.5);
  assert.equal(CAMERA_ZOOM_STEP, 0, "기본은 내림 없음(?zoomStep으로 비교)");
  for (const sc of SCREENS) {
    const { width: W, height: H } = sc.game;
    const zoom = campusZoom(W, H);
    assert.ok(near(zoom, sc.zoom), `${sc.name}: 게임 ${W}×${H} 배율 ${zoom}(기대 ${sc.zoom})`);
    // 1.5~3 안이면 보이는 지도는 640×342 이상(한쪽은 딱 맞음)
    if (zoom > CAMERA_ZOOM_MIN && zoom < CAMERA_ZOOM) {
      assert.ok(W / zoom >= CAMERA_VIEW.w - 1e-6 && H / zoom >= CAMERA_VIEW.h - 1e-6, `${sc.name}: 보이는 지도 ${W / zoom}×${H / zoom}`);
      assert.ok(near(W / zoom, CAMERA_VIEW.w) || near(H / zoom, CAMERA_VIEW.h), `${sc.name}: 한쪽이 640 또는 342에 맞지 않음`);
    }
  }
  assert.equal(campusZoom(3840, 2160), 3, "아주 큰 화면도 3보다 크게 하지 않음");
  assert.equal(campusZoom(700, 300), 1.5, "아주 작은 화면도 1.5보다 작게 하지 않음");
  assert.equal(campusZoom(1169, 540, 0.25), 1.5, "?zoomStep=0.25면 0.25 단위로 내림");
});

test("보정 비율 k = 3 ÷ 배율: PC 전체 화면은 글자 · 그림 · 이름표 모두 1(지금 모습 그대로), 휴대폰은 약 1.9", () => {
  const full = campusView(1920, 1027);
  assert.deepEqual(full, { zoom: 3, k: 1, sprite: 1, tag: 1 });
  const phone = campusView(1169, 540);
  assert.ok(near(phone.k, 1.9), `휴대폰 k ${phone.k}`);
  assert.ok(near(textScaleOf(phone.zoom) * phone.zoom, CAMERA_ZOOM), "글자 k배 × 배율 = 3(화면에서 지금 크기)");
  // 그림 배율 세 가지(비교용): 0 = 그대로, 0.5 = 절반만, 1 = k
  assert.deepEqual([0, 0.5, 1].map((g) => Math.round(spriteScaleOf(phone.zoom, g) * 100) / 100), [1, 1.45, 1.9]);
  assert.ok(near(phone.sprite, spriteScaleOf(phone.zoom, SPRITE_GROW)));
  assert.ok(near(phone.tag, spriteScaleOf(phone.zoom, NAME_TAG_GROW)));
  assert.ok(SPRITE_GROW >= 0 && SPRITE_GROW <= 1 && NAME_TAG_GROW >= 0 && NAME_TAG_GROW <= 1);
});

test("주소로 비교: ?spriteGrow · ?tagGrow · ?zoomStep은 0~1로 자르고, 없거나 숫자가 아니면 상수", () => {
  assert.deepEqual(readViewOptions(""), { grow: SPRITE_GROW, step: CAMERA_ZOOM_STEP, tagGrow: NAME_TAG_GROW });
  assert.deepEqual(readViewOptions("?spriteGrow=0.5&tagGrow=0&zoomStep=0.25"), { grow: 0.5, step: 0.25, tagGrow: 0 });
  assert.deepEqual(readViewOptions("?spriteGrow=7&tagGrow=-1"), { grow: 1, step: CAMERA_ZOOM_STEP, tagGrow: 0 });
  assert.deepEqual(readViewOptions("?spriteGrow=abc&tagGrow="), { grow: SPRITE_GROW, step: CAMERA_ZOOM_STEP, tagGrow: NAME_TAG_GROW });
});

test("캐릭터 그림을 키워도 발 상자(월드 10×7)는 그대로: 물리 몸통 · 충돌 · 이동은 바뀌지 않음", () => {
  for (const grow of [1, 1.45, 1.9, 2]) {
    const r = bodyWorldRect(playerLayout("v2", V2_DEFAULT_SCALE * grow));
    for (const key of ["left", "right", "top", "bottom"]) assert.ok(near(r[key], FEET[key]), `그림 ${grow}배: 발 상자 ${key} ${r[key]}`);
  }
});

test("첫 화면 계산도 같은 배율: toScreen은 카메라 배율로, 정문 그림은 그대로 · 이름표만 커지고, 팻말은 기둥 밑동 기준으로 커짐", () => {
  const cam = firstCamera({ W: 1169, H: 540 });
  assert.ok(near(cam.zoom, 540 / 342) && near(cam.w, 1169 / cam.zoom) && near(cam.h, 540 / cam.zoom));
  const r = { x: cam.x + 10, y: cam.y + 20, w: 4, h: 5 };
  const s = toScreen(r, cam);
  assert.ok(near(s.x, 10 * cam.zoom) && near(s.y, 20 * cam.zoom) && near(s.w, 4 * cam.zoom) && near(s.h, 5 * cam.zoom));
  const [one, two] = [gateThings(1), gateThings(2)];
  const gates = gateRects().length;
  assert.deepEqual(two.slice(0, gates), one.slice(0, gates), "정문 기둥 · 현수막 그림은 그대로");
  for (let i = gates; i < one.length; i++) {
    assert.ok(near(two[i].w, one[i].w * 2) && near(two[i].h, one[i].h * 2), `${one[i].name}: 이름표 2배`);
  }
  const [a, b] = [signThings(1), signThings(1.9)];
  assert.ok(near(a.art.y + a.art.h, a.spot.y + SIGN_FOOT) && near(b.art.y + b.art.h, b.spot.y + SIGN_FOOT), "팻말 아래 끝(기둥 밑동)은 그대로");
  assert.ok(near(b.art.h, a.art.h * 1.9) && near(b.art.w, a.art.w * 1.9), "팻말 그림 칸 1.9배");
});

test("CampusScene: 배율 3 고정 대신 지금 배율(applyView), 창 크기가 바뀌면 다시 계산, 지도 위 글자 resolution은 3 이상", () => {
  const scene = readFileSync(new URL("../src/scenes/CampusScene.js", import.meta.url), "utf8");
  assert.doesNotMatch(scene, /setZoom\(CAMERA_ZOOM\)/);
  assert.doesNotMatch(scene, /offset \/ CAMERA_ZOOM/);
  assert.match(scene, /camera\.setZoom\(next\.zoom\)/);
  assert.match(scene, /setFollowOffset\(-offset \/ next\.zoom, 0\)/);
  assert.match(scene, /this\.scale\.on\("resize", reapply\)/);
  assert.match(scene, /const reapply = \(\) => this\.applyView\(\)/);
  for (const m of scene.matchAll(/resolution: (\w+)/g)) assert.equal(m[1], "CAMERA_ZOOM", "지도 위 글자 resolution");
  assert.match(scene, /new GuidePrompt\(this, CAMERA_ZOOM\)\.setScale\(this\.view\.k\)/);
  const tutorial = readFileSync(new URL("../src/scenes/TutorialScene.js", import.meta.url), "utf8");
  assert.match(tutorial, /campus\.view\?\.sprite \?\? 1\) \* cam\.zoom\) \/ CAMERA_ZOOM/, "튜토리얼 캐릭터 강조 칸도 그림 배율 · 카메라 배율에 맞춤");
});
