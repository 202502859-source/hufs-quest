// 화면 크기 맞추기(src/viewport.js): 창 크기가 바뀌면 부모 크기를 먼저 다시 읽은 뒤(getParentBounds) 크기를 맞춥니다(refresh). 실행: npm test
// 12/2 화면 맞춤: PC 배율 상한(pcViewportSize), 위 · 아래 안전 영역(safeArea).
// 12/2 버그: refresh()가 먼저 불려 "바로 전 창 크기"에 맞춰지던 문제(가장자리가 비거나 창보다 커져 잘림).
import { test } from "node:test";
import assert from "node:assert/strict";

// 브라우저 없이 돌리기 위한 최소한의 가짜 window · document (src/device.js가 불러올 때 window를 씁니다)
const listeners = { window: {}, document: {} };
globalThis.window = {
  innerWidth: 1280,
  innerHeight: 720,
  matchMedia: () => ({ matches: false }),
  addEventListener: (type, fn) => (listeners.window[type] = fn),
  screen: {},
};
const elements = { "rotate-notice": { hidden: false }, "rotate-text": { textContent: "" } };
globalThis.document = {
  activeElement: null,
  documentElement: {},
  getElementById: (id) => elements[id],
  addEventListener: (type, fn) => (listeners.document[type] = fn),
};

const { setupViewport, viewportSize } = await import("../src/viewport.js");

// 호출 순서를 적는 가짜 게임. parentSize는 Phaser처럼 getParentBounds()를 불러야 새 창 크기로 바뀝니다.
function fakeGame() {
  const calls = [];
  const scale = {
    width: 960,
    height: 540,
    parentSize: { width: window.innerWidth, height: window.innerHeight },
    fitted: null, // 마지막 refresh가 맞춘 부모 크기
    getParentBounds() {
      calls.push("getParentBounds");
      const changed = this.parentSize.width !== window.innerWidth || this.parentSize.height !== window.innerHeight;
      this.parentSize = { width: window.innerWidth, height: window.innerHeight };
      return changed;
    },
    setGameSize(width, height) {
      calls.push("setGameSize");
      this.width = width;
      this.height = height;
      this.refresh();
    },
    refresh() {
      calls.push("refresh");
      this.fitted = { ...this.parentSize }; // 지금 기억하는 부모 크기에 맞춤
    },
  };
  return { calls, scale, isPaused: false, pause() {}, resume() {} };
}

test("창 크기를 바꾸면 getParentBounds가 refresh보다 먼저 불리고, 새 창 크기에 맞춰짐", () => {
  const game = fakeGame();
  setupViewport(game);
  assert.ok(game.calls.indexOf("getParentBounds") >= 0 && game.calls.indexOf("getParentBounds") < game.calls.indexOf("refresh"), `처음 맞출 때: ${game.calls.join(" → ")}`);

  for (const [w, h] of [[1680, 985], [1136, 1100], [1280, 720]]) {
    game.calls.length = 0;
    window.innerWidth = w;
    window.innerHeight = h;
    listeners.window.resize();
    const first = { parent: game.calls.indexOf("getParentBounds"), refresh: game.calls.indexOf("refresh") };
    assert.ok(first.parent >= 0 && first.refresh >= 0, `${w}×${h}: 둘 다 불림 (${game.calls.join(" → ")})`);
    assert.ok(first.parent < first.refresh, `${w}×${h}: getParentBounds가 첫 refresh보다 먼저 (${game.calls.join(" → ")})`);
    assert.deepEqual(game.scale.fitted, { width: w, height: h }, `${w}×${h}: "바로 전 창 크기"가 아니라 지금 창 크기에 맞춤`);
  }
  assert.deepEqual(viewportSize(), { width: 1280, height: 720 }, "PC(화면 배율 100%)는 창 1280×720이면 게임도 1280×720 — 게임 1칸 = 화면 1픽셀에서 멈춤");
});

test("입력칸에 포커스가 있으면(휴대폰 키보드) 크기를 바꾸지 않음 — 기존 동작 그대로", () => {
  const game = fakeGame();
  setupViewport(game);
  game.calls.length = 0;
  document.activeElement = { tagName: "INPUT" };
  window.innerHeight = 300;
  listeners.window.resize();
  assert.deepEqual(game.calls, []);
  document.activeElement = null;
});

test("12/2 휴대폰: 보이는 크기는 visualViewport 기준(확대한 상태는 되돌려 셈), 없으면 window", async () => {
  const { visibleSize } = await import("../src/viewport.js");
  assert.deepEqual(visibleSize({ innerWidth: 844, innerHeight: 390 }), { width: 844, height: 390 });
  assert.deepEqual(visibleSize({ innerWidth: 844, innerHeight: 390, visualViewport: { width: 844, height: 340, scale: 1 } }), { width: 844, height: 340 }, "사파리 탭 막대만큼 낮음");
  assert.deepEqual(visibleSize({ innerWidth: 844, innerHeight: 390, visualViewport: { width: 422, height: 170, scale: 2 } }), { width: 844, height: 340 });
  assert.deepEqual(visibleSize({ innerWidth: 800, innerHeight: 400, visualViewport: { width: 0, height: 0 } }), { width: 800, height: 400 });
});

test("12/2 freezeViewport: 켜 둔 동안은 크기를 바꾸지 않고, 끄면 바로 다시 맞춤", async () => {
  const { freezeViewport } = await import("../src/viewport.js");
  const game = fakeGame();
  setupViewport(game);
  freezeViewport(true);
  game.calls.length = 0;
  window.innerWidth = 1500;
  window.innerHeight = 800;
  listeners.window.resize();
  assert.deepEqual(game.calls, [], "고정 중에는 아무것도 안 함");
  freezeViewport(false);
  assert.ok(game.calls.indexOf("getParentBounds") >= 0 && game.calls.indexOf("getParentBounds") < game.calls.indexOf("refresh"), "풀면 #180 순서대로 다시 맞춤");
  assert.deepEqual(game.scale.fitted, { width: 1500, height: 800 });
});

test("12/2 PC 배율 상한: 창이 커지면 HUD 배율은 0.75(화면 배율 100%면 1)에서 멈추고 게임 크기가 늘어남, 최소 960×540", async () => {
  const { pcViewportSize, PC_MAX_SCALE } = await import("../src/viewport.js");
  assert.equal(PC_MAX_SCALE, 0.75);
  // 화면 배율 200%(이 PC): 창 최대화 1440×768 → 1920×1024, 반쪽 창(720 폭)은 960 그대로
  assert.deepEqual(pcViewportSize({ width: 1440, height: 768 }, 2), { width: 1920, height: 1024 });
  assert.deepEqual(pcViewportSize({ width: 720, height: 405 }, 2), { width: 960, height: 540 });
  assert.deepEqual(pcViewportSize({ width: 600, height: 337.5 }, 2), { width: 960, height: 540 }, "작은 창은 960×540을 줄여 그림");
  // 화면 배율 100%: 게임 1칸이 화면 1픽셀보다 작아지지 않음(도트 글자가 뭉개지지 않게)
  assert.deepEqual(pcViewportSize({ width: 1920, height: 1080 }, 1), { width: 1920, height: 1080 });
  assert.deepEqual(pcViewportSize({ width: 1366, height: 768 }, 1), { width: 1366, height: 768 });
  assert.deepEqual(pcViewportSize({ width: 1920, height: 1080 }, 1.25), { width: 2400, height: 1350 }, "125%: 상한 0.8");
  // 창 비율을 따라가 검은 여백이 없음(4:3 ~ 21:9 사이)
  for (const [w, h, dpr] of [[1440, 768, 2], [1100, 800, 2], [1920, 950, 1], [1366, 650, 1], [2000, 900, 1.5]]) {
    const g = pcViewportSize({ width: w, height: h }, dpr);
    assert.ok(Math.abs(g.width / g.height - w / h) < 0.01, `${w}×${h}: 게임 비율 ${g.width}×${g.height}`);
    assert.ok(g.width >= 960 && g.height >= 540);
    assert.ok(w / g.width <= Math.max(0.75, 1 / dpr) + 0.005, `${w}×${h}: 그려지는 배율 ${w / g.width}`);
  }
  // 범위 밖 비율: 세로로 긴 창은 4:3까지만, 아주 넓은 창은 21:9까지만 채우고 나머지는 비움
  assert.deepEqual(pcViewportSize({ width: 720, height: 800 }, 2), { width: 960, height: 720 });
  const wide = pcViewportSize({ width: 3000, height: 800 }, 1);
  assert.ok(Math.abs(wide.width / wide.height - 21 / 9) < 0.01);
  // 아주 큰 화면에서도 지도 바깥이 보이지 않는 크기(3840×2160)까지만
  const huge = pcViewportSize({ width: 7680, height: 4320 }, 1);
  assert.ok(huge.width <= 3840 && huge.height <= 2160, `${huge.width}×${huge.height}`);
});

test("12/2 안전 영역: 브라우저가 아니면(테스트) 네 값 모두 0", async () => {
  const { safeArea } = await import("../src/viewport.js");
  assert.deepEqual(safeArea(), { top: 0, right: 0, bottom: 0, left: 0 });
});
