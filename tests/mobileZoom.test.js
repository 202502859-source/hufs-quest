// 12/3 베타 피드백("모바일에서 버튼이 너무 작다"): 터치 기기 가로 화면만 게임 크기 ×0.9 → 화면에 약 1.11배.
// 카메라 배율 · 그림 배율은 그대로(보이는 지도만 가로 · 세로 10% 줄어듦), PC는 그대로인지 확인합니다. 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { MIN_HIT_CSS, TOUCH_GAME_SCALE, touchHitRect } from "../src/ui/hudLayout.js";
import { campusView, campusZoom, firstCamera } from "../src/ui/firstScreen.js";
import { tutorialDialogRect } from "../src/ui/tutorialLayout.js";

globalThis.window ??= { matchMedia: () => ({ matches: false }), addEventListener: () => {}, devicePixelRatio: 1 };
const { pcViewportSize, touchViewportSize } = await import("../src/viewport.js");

// 12/3 전 터치 기기 게임 크기(화면 비율 맞춤, 짧은 쪽 540)
const before = ({ width, height }) => {
  const aspect = Math.min(width / height, 21 / 9);
  return aspect >= 960 / 540 ? { width: Math.round(540 * aspect), height: 540 } : { width: 960, height: Math.round(960 / aspect) };
};
const PHONES = [
  { width: 844, height: 390 },
  { width: 790, height: 372 },
  { width: 780, height: 360 },
  { width: 667, height: 375 },
  { width: 670, height: 280 },
];

test("터치 기기 가로: 게임 크기 = 예전 × 0.9 → 화면에 1.11배(1.1배 이상)로 그려짐", () => {
  assert.equal(TOUCH_GAME_SCALE, 0.9);
  assert.deepEqual(touchViewportSize({ width: 844, height: 390 }), { width: 1052, height: 486 });
  for (const size of PHONES) {
    const old = before(size);
    const now = touchViewportSize(size);
    assert.ok(Math.abs(now.width - old.width * 0.9) <= 0.5 && Math.abs(now.height - old.height * 0.9) <= 0.5, `${size.width}×${size.height}`);
    // 같은 화면에 그리므로 화면 배율(css / 게임)은 예전보다 1 ÷ 0.9배
    assert.ok(old.width / now.width >= 1.1, `${size.width}×${size.height}: 배율 ${old.width / now.width}`);
  }
});

test("카메라: 터치 기기는 예전과 같은 배율 · 글자 보정 · 그림 배율, 보이는 지도는 가로 · 세로 90%", () => {
  for (const size of PHONES) {
    const old = before(size);
    const now = touchViewportSize(size);
    const was = campusView(old.width, old.height);
    const is = campusView(now.width, now.height, { touch: true });
    assert.ok(Math.abs(is.zoom - was.zoom) < 0.01, `${size.width}×${size.height}: 배율 ${was.zoom} → ${is.zoom}`);
    // 그림 배율(캐릭터 · 부스) · 글자 보정 k는 배율에서만 나오므로 거의 같음(게임 크기 반올림 차이만)
    assert.ok(Math.abs(is.sprite - was.sprite) < 0.01 && Math.abs(is.k - was.k) < 0.02, `${size.width}×${size.height}: 그림 배율`);
    const camWas = firstCamera({ W: old.width, H: old.height });
    const camIs = firstCamera({ W: now.width, H: now.height, touch: true });
    assert.ok(Math.abs(camIs.w / camWas.w - 0.9) < 0.01 && Math.abs(camIs.h / camWas.h - 0.9) < 0.01, `${size.width}×${size.height}: 보이는 지도 ${camIs.w / camWas.w}`);
  }
});

test("PC는 그대로: 게임 크기 · 카메라 배율이 터치 설정과 무관", () => {
  for (const [W, H] of [[960, 540], [1366, 768], [1440, 900], [1920, 1027]]) {
    assert.equal(campusView(W, H).zoom, campusZoom(W, H), `${W}×${H}`);
    assert.equal(campusView(W, H, { touch: false }).zoom, campusZoom(W, H));
  }
  assert.deepEqual(pcViewportSize({ width: 1440, height: 900 }, 1), { width: 1440, height: 900 });
});

test("카메라가 맵 밖을 비추지 않음: 휴대폰 화면에서 보이는 범위가 맵보다 작음(카메라 경계 = 맵 전체)", async () => {
  const { WORLD_W, WORLD_H } = await import("../src/data/campusV2.js");
  for (const size of PHONES) {
    const now = touchViewportSize(size);
    const cam = firstCamera({ W: now.width, H: now.height, touch: true });
    assert.ok(cam.w < WORLD_W && cam.h < WORLD_H, `${size.width}×${size.height}`);
    assert.ok(cam.x >= 0 && cam.y >= 0 && cam.x + cam.w <= WORLD_W && cam.y + cam.h <= WORLD_H, `${size.width}×${size.height}: 첫 화면이 맵 밖`);
  }
});

test("터치 누르는 칸: 최소 크기로 넓히고, 붙은 버튼(KO/EN)은 경계를 넘지 않고 반대쪽으로 넓힘", () => {
  const min = Math.ceil(MIN_HIT_CSS / (844 / 1052)); // 휴대폰 844×390에서 44 css px = 55 게임 px
  assert.equal(min, 55);
  const r = touchHitRect({ x: 100, y: 12, w: 44, h: 32 }, min);
  assert.deepEqual([r.w, r.h], [55, 55]);
  assert.ok(Math.abs(r.x + r.w / 2 - 122) < 1e-9 && Math.abs(r.y + r.h / 2 - 28) < 1e-9, "가운데 기준");
  // KO(오른쪽 경계) · EN(왼쪽 경계)
  const rightX = 1040;
  const split = rightX - 44 - 2;
  const ko = touchHitRect({ x: rightX - 92, y: 12, w: 44, h: 32 }, min, { x1: split });
  const en = touchHitRect({ x: rightX - 44, y: 12, w: 44, h: 32 }, min, { x0: split });
  assert.equal(ko.x + ko.w, split);
  assert.equal(en.x, split);
  assert.ok(ko.w >= min && en.w >= min, "둘 다 최소 크기");
  assert.ok(ko.x <= rightX - 92 && ko.x + ko.w >= rightX - 48 && en.x <= rightX - 44 && en.x + en.w >= rightX, "보이는 버튼을 다 덮음");
  // 이미 큰 버튼은 그대로
  assert.deepEqual(touchHitRect({ x: 0, y: 0, w: 132, h: 96 }, min), { x: 0, y: 0, w: 132, h: 96 });
});

test("튜토리얼 대화창: 위 · 아래 모두 가리는 자리(낮아진 휴대폰 화면의 미니맵)는 아래 자리에서 옆으로 비킴", () => {
  const target = { x: 830, y: 70, w: 210, h: 240 };
  const box = tutorialDialogRect({ W: 1052, H: 486 }, target);
  assert.equal(box.top, false);
  assert.ok(box.x + box.w <= target.x, "밝은 자리 왼쪽까지만");
  assert.ok(box.w > 600, `폭 ${box.w}`);
  // PC 기본 화면은 예전과 같음(아래 · 전체 폭)
  assert.deepEqual(tutorialDialogRect({ W: 960, H: 540 }, null), { x: 24, y: 540 - 24 - 144, w: 912, h: 144, top: false });
});
