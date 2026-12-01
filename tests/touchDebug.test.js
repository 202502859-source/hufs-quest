// 터치 진단 기록(src/ui/touchDebug.js): 주소에 ?debug=touch가 있을 때만 켜지고, 평소에는 아무것도 하지 않습니다. 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { formatTouchDebug, noteTutorialTouch, setupTouchDebug, touchDebugEnabled } from "../src/ui/touchDebug.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("?debug=touch일 때만 켜짐", () => {
  assert.equal(touchDebugEnabled("?debug=touch"), true);
  assert.equal(touchDebugEnabled("?mock=daily&debug=touch"), true);
  for (const search of ["", "?debug=1", "?debug=TOUCH", "?touch", "?mock=touch", "?debug=touchx"]) assert.equal(touchDebugEnabled(search), false, search);
});

test("꺼져 있으면 아무것도 만들지 않고(문서 · 듣는 함수 없음) 튜토리얼 기록 호출도 오류 없이 무시", () => {
  // document · window를 건드리면 여기서 오류가 납니다(node에는 없음).
  assert.equal(setupTouchDebug({}, { search: "" }), false);
  assert.equal(setupTouchDebug({}, { search: "?debug=1" }), false);
  assert.doesNotThrow(() => noteTutorialTouch("hit"));
  assert.doesNotThrow(() => noteTutorialTouch("press"));
  assert.doesNotThrow(() => noteTutorialTouch("nope"));
});

test("기록 줄: 터치가 어디까지 왔는지(window → 캔버스 → Phaser 장면 → 튜토리얼 zone → 넘기기)가 한눈에 보임", () => {
  const snapshot = {
    win: { ts: 5, te: 5, pd: 5 },
    canvas: { ts: 5, te: 5, pd: 5 },
    scenes: { Hud: 0, Dialog: 0, Tutorial: 0 },
    tutorial: { active: true, zone: "1169x540", hit: 0, press: 0, step: 0, typing: false },
    lastTarget: "CANVAS",
    pointers: "111",
    active: "Hud(off),Dialog,Tutorial",
    game: "1169x540",
    display: "844x390",
    canvasRect: "0,0 844x390",
    window: "844x390",
    scroll: "0,0",
    visual: "0,0 844x390 x1.00",
    lastClient: "(400,200)",
    lastGame: null,
    error: "none",
  };
  const lines = formatTouchDebug(snapshot);
  assert.deepEqual(lines, [
    "dbg touch · W ts/te/pd 5/5/5 · C 5/5/5",
    "tgt CANVAS",
    "PH pd: Hud 0 · Dialog 0 · Tutorial 0",
    "ptr 111 · active [Hud(off),Dialog,Tutorial]",
    "TUT zone 1169x540 hit 0 press 0 step 0 typing N",
    "scale 1169x540 disp 844x390 cv 0,0 844x390",
    "win 844x390 scr 0,0 vv 0,0 844x390 x1.00",
    "last c(400,200) g-",
    "err none",
  ]);
  assert.ok(lines.length <= 9 && lines.every((line) => line.length <= 80), "캡처 한 장에 들어가는 짧은 줄");
  const off = formatTouchDebug({ ...snapshot, scenes: {}, tutorial: { active: false, hit: 2, press: 3 } });
  assert.equal(off[2], "PH pd: -");
  assert.equal(off[4], "TUT (꺼짐) hit 2 press 3");
});

test("안전: 글자는 textContent로만, 터치를 가로채지 않음(pointer-events none · passive), 서버로 보내지 않음", () => {
  const code = read("../src/ui/touchDebug.js");
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML|document\.write/.test(code));
  assert.ok(code.includes('pointerEvents: "none"') && code.includes("passive: true"));
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|localStorage|console\.log/.test(code), "보내거나 저장하지 않음");
  assert.ok(!/preventDefault|stopPropagation/.test(code), "기존 터치 동작을 바꾸지 않음");
  assert.ok(read("../src/main.js").includes("setupTouchDebug(game)"));
});
