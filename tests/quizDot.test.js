// 지도 위 퀴즈 상자 표시(src/ui/quizDot.js): 작은 샛노란 원 + 1px 어두운 테두리, 깜빡이지 않음. 미니맵 · 전체 지도 공통. 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BOOTH_DOT, HERE_COLOR, HERE_COLOR_BEFORE, QUIZ_DOT, QUIZ_DOT_RADIUS, QUIZ_DOT_RADIUS_BEFORE, boothLegendK, drawBoothDot, drawQuizDot } from "../src/ui/quizDot.js";
import { MINIMAP } from "../src/ui/hudLayout.js";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

// 12/2 19차: 노란 원을 10% 키웠습니다(종헌 요청, 반지름 1.2 → 1.32). 그래서 반지름 · 지름 비율(약 60% → 66%) 기대값을 바꿨습니다.
test("색 · 크기 상수: 샛노란색(#FFE600) · 테두리 #10182a 1px · 반지름은 예전(1.2)보다 10% 큼 · 깜빡임 없음", () => {
  assert.equal(QUIZ_DOT.color, 0xffe600);
  assert.equal(QUIZ_DOT.edge, 0x10182a);
  assert.equal(QUIZ_DOT.edgePx, 1);
  assert.equal(QUIZ_DOT.blink, false);
  assert.equal(QUIZ_DOT_RADIUS_BEFORE, 1.2);
  assert.ok(Math.abs(QUIZ_DOT_RADIUS / QUIZ_DOT_RADIUS_BEFORE - 1.1) < 1e-9, `반지름 ${QUIZ_DOT_RADIUS}`);
  const ratio = (QUIZ_DOT_RADIUS * 2) / QUIZ_DOT.squareBefore;
  assert.ok(Math.abs(ratio - 0.66) < 0.01, `지름 비율 ${ratio}`);
  // 다음 부스 강조(0xffe14d) · 내 위치(흰색)와 같은 색이 아님
  assert.notEqual(QUIZ_DOT.color, 0xffe14d);
});

test("그리기: 어두운 원(반지름 + 1px) 위에 노란 원(반지름 1.32 × k), 네모는 그리지 않음", () => {
  const calls = [];
  const g = {
    fillStyle(color, alpha) {
      calls.push(["fillStyle", color, alpha]);
      return this;
    },
    fillCircle(x, y, r) {
      calls.push(["fillCircle", x, y, r]);
      return this;
    },
    fillRect() {
      calls.push(["fillRect"]);
      return this;
    },
  };
  drawQuizDot(g, 50, 60, 1.2);
  assert.deepEqual(calls, [
    ["fillStyle", 0x10182a, 1],
    ["fillCircle", 50, 60, 1.32 * 1.2 + 1],
    ["fillStyle", 0xffe600, 1],
    ["fillCircle", 50, 60, 1.32 * 1.2],
  ]);
});

test("미니맵 · 전체 지도 모두 같은 함수로 그리고, 퀴즈 점에는 깜빡임(tween)이 없음. 내 위치 표시는 흰색 깜빡이는 네모(11/27 저녁), 다음 부스 강조는 노랑 그대로", () => {
  const hud = read("../src/scenes/HudScene.js");
  const map = read("../src/scenes/MapScene.js");
  assert.match(hud, /drawQuizDot\(this\.quizDots, x, y, k\)/);
  assert.match(map, /drawQuizDot\(g, x, y, QUIZ_DOT\.fullMapK\)/);
  assert.doesNotMatch(hud, /0xff9f1c|QUIZ_DOT_COLOR/, "예전 주황 네모가 남아 있음");
  assert.doesNotMatch(map, /image\(x, y, "quiz-box"\)/, "전체 지도에 예전 '?' 상자 그림이 남아 있음");
  assert.doesNotMatch(hud, /targets: this\.quizDots/, "퀴즈 점이 깜빡임");
  // 내 위치: 흰색(HERE_COLOR) 네모 + 어두운 그림자 네모 + 깜빡임. 크기 · 그림자 · 깜빡임은 그대로
  assert.deepEqual([HERE_COLOR, HERE_COLOR_BEFORE], [0xffffff, 0xffe14d]);
  assert.notEqual(HERE_COLOR, QUIZ_DOT.color, "퀴즈 점과 같은 색");
  assert.match(hud, /this\.markerShadow = this\.add\.rectangle\(0, 0, 8 \* k, 8 \* k, 0x10182a\);\s*this\.marker = this\.add\.rectangle\(0, 0, 4 \* k, 4 \* k, HERE_COLOR\);\s*this\.tweens\.add\(\{ targets: this\.marker, alpha: 0\.25/);
  assert.match(map, /this\.add\.rectangle\(x, y, 12, 12, 0x10182a\);\s*const dot = this\.add\.rectangle\(x, y, 8, 8, HERE_COLOR\);\s*this\.tweens\.add\(\{ targets: dot, alpha: 0\.2/);
  assert.doesNotMatch(hud + map, /rectangle\([^)]*0xffe14d\)/, "예전 노란 네모(내 위치)가 남아 있음");
  // 다음 부스 강조는 노랑 그대로, 모양은 부스 점(원)에 맞춘 고리(12/2 23시)
  assert.match(hud, /this\.boothBlink = this\.add\.circle\(0, 0, BOOTH_DOT\.radius \* k \+ BOOTH_DOT\.blinkGap\)\.setStrokeStyle\(2, 0xffe14d\)/);
});

test("부스 점(12/2 23시 PM 결정): 도장 색 빨간 원 + 흰 테두리 1px, 지름은 예전 바깥 네모 한 변의 1.2배 — 미니맵과 일일 퀘스트 창 범례가 같은 함수로 그림", () => {
  const calls = [];
  const g = { fillStyle(c, a) { calls.push(["fillStyle", c, a]); return this; }, fillCircle(x, y, r) { calls.push(["fillCircle", x, y, r]); return this; }, fillRect() { calls.push(["fillRect"]); return this; } };
  drawBoothDot(g, 50, 60, 1);
  assert.deepEqual(calls, [["fillStyle", 0xffffff, 1], ["fillCircle", 50, 60, 3.6], ["fillStyle", 0xd93f3f, 1], ["fillCircle", 50, 60, 2.6]], "흰 원 위에 1px 작은 빨간 원(네모는 그리지 않음)");
  assert.deepEqual([BOOTH_DOT.color, BOOTH_DOT.edge, BOOTH_DOT.edgePx], [0xd93f3f, 0xffffff, 1]);
  assert.ok(Math.abs((BOOTH_DOT.radius * 2) / BOOTH_DOT.squareBefore - 1.2) < 1e-9, "지름 = 예전 바깥 네모 한 변(6k)의 1.2배");
  // 노란 퀴즈 점과 구분: 색 · 테두리 색이 다르고, 지름이 2배 넘게 큼
  assert.notEqual(BOOTH_DOT.color, QUIZ_DOT.color);
  assert.notEqual(BOOTH_DOT.edge, QUIZ_DOT.edge);
  for (const k of [MINIMAP.pc.dot, MINIMAP.touch.dot]) assert.ok(BOOTH_DOT.radius * k > (QUIZ_DOT_RADIUS * k + QUIZ_DOT.edgePx) * 1.4, `k=${k}: 부스 점이 퀴즈 점보다 뚜렷이 큼`);
  const hud = read("../src/scenes/HudScene.js");
  assert.match(hud, /drawBoothDot\(boothDots, p\.x, p\.y, k\)/, "미니맵 부스 점");
  assert.equal(hud.match(/drawBoothDot\(legend, /g)?.length, 1, "범례 부스 점은 하나");
  assert.equal(hud.match(/drawQuizDot\(legend, /g)?.length, 1, "범례 퀴즈 점은 하나");
  assert.match(hud, /const dotK = this\.minimap\?\.dot/, "범례 배율의 기준 = 미니맵 점 배율");
});

test("범례 부스 점은 미니맵 것의 1.5배, 줄 글자 높이를 넘지 않음", () => {
  assert.equal(BOOTH_DOT.legendScale, 1.5);
  assert.equal(boothLegendK(1), 1.5);
  assert.ok(Math.abs(boothLegendK(1.2) - 1.8) < 1e-9);
  // 줄 높이 14px이면 PC(1.2 × 1.5 = 1.8 → 지름 12.96)는 그대로, 10px이면 지름 10으로 줄임
  assert.ok(Math.abs(boothLegendK(1.2, 14) - 1.8) < 1e-9);
  assert.ok(Math.abs(BOOTH_DOT.radius * 2 * boothLegendK(1.2, 10) - 10) < 1e-9);
  const hud = read("../src/scenes/HudScene.js");
  assert.match(hud, /const boothK = boothLegendK\(dotK, rallyLabel\.height\);/);
  assert.match(hud, /drawBoothDot\(legend, rallyMark\.x, rallyMark\.y, boothK\)/);
});
