// 화면 크기 맞추기(src/viewport.js): 창 크기가 바뀌면 부모 크기를 먼저 다시 읽은 뒤(getParentBounds) 크기를 맞춥니다(refresh). 실행: npm test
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
  assert.deepEqual(viewportSize(), { width: 960, height: 540 }, "PC는 게임 크기 960×540 그대로");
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
