import { test } from "node:test";
import assert from "node:assert/strict";

import {
  CONTROL_MODE,
  CONTROL_MODE_KEY,
  JOYSTICK_STYLE,
  loadControlMode,
  saveControlMode,
  nextControlMode,
  dpadDirection,
  joystickInput,
} from "../src/ui/mobileControls.js";

const near = (a, b) => Math.abs(a - b) < 1e-9;

test("기본 조작 방식은 기존 방향키", () => {
  const storage = { getItem: () => null };

  assert.equal(
    loadControlMode(storage),
    CONTROL_MODE.DPAD
  );
});

test("방향키와 조이스틱 설정 저장 및 복원", () => {
  const memory = new Map();

  const storage = {
    getItem: (key) => memory.get(key) ?? null,
    setItem: (key, value) => memory.set(key, value),
  };

  for (const mode of Object.values(CONTROL_MODE)) {
    assert.equal(
      saveControlMode(mode, storage),
      true
    );

    assert.equal(loadControlMode(storage), mode);
    assert.equal(memory.get(CONTROL_MODE_KEY), mode);
  }
});

test("잘못된 설정값은 기존 방향키 사용", () => {
  const storage = { getItem: () => "invalid" };

  assert.equal(loadControlMode(storage), "dpad");
  assert.equal(saveControlMode("invalid", storage), false);
});

test("저장소 접근 실패 시에도 조작 가능", () => {
  const storage = {
    getItem() {
      throw new Error("blocked");
    },
    setItem() {
      throw new Error("blocked");
    },
  };

  assert.equal(loadControlMode(storage), "dpad");
  assert.equal(saveControlMode("joystick", storage), false);
});

test("조작 방식 전환", () => {
  assert.equal(nextControlMode("dpad"), "joystick");
  assert.equal(nextControlMode("joystick"), "dpad");
});

test("기존 방향키의 상하좌우 판정 유지", () => {
  for (const [dx, dy, x, y] of [
    [30, 0, 1, 0],
    [-30, 0, -1, 0],
    [0, -30, 0, -1],
    [0, 30, 0, 1],
    [30, 10, 1, 0],
    [10, 30, 0, 1],
    [30, 30, 0, 1],
  ]) {
    assert.deepEqual(
      dpadDirection(dx, dy, 10),
      { x, y }
    );
  }
});

test("기존 방향키 중앙 데드존 유지", () => {
  assert.deepEqual(
    dpadDirection(2, 3, 10),
    { x: 0, y: 0 }
  );
});

test("조이스틱 중앙 및 데드존에서는 정지", () => {
  for (const [dx, dy] of [[0, 0], [5, 0], [0, 10]]) {
    const r = joystickInput(dx, dy, 50);

    assert.equal(r.active, false);
    assert.deepEqual(
      [r.x, r.y, r.knobX, r.knobY],
      [0, 0, 0, 0]
    );
  }
});

test("조이스틱 상하좌우 이동", () => {
  for (const [dx, dy, x, y] of [
    [30, 0, 1, 0],
    [-30, 0, -1, 0],
    [0, -30, 0, -1],
    [0, 30, 0, 1],
  ]) {
    const r = joystickInput(dx, dy, 50);

    assert.equal(r.active, true);
    assert.equal(r.x, x);
    assert.equal(r.y, y);
  }
});

test("조이스틱 대각선 이동 벡터 정규화", () => {
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const r = joystickInput(sx * 30, sy * 30, 50);

      assert.ok(near(r.x, sx / Math.sqrt(2)));
      assert.ok(near(r.y, sy / Math.sqrt(2)));
      assert.ok(near(Math.hypot(r.x, r.y), 1));
    }
  }
});

test("조이스틱 360도 방향과 동일 이동 속도", () => {
  for (let degree = 0; degree < 360; degree += 5) {
    const angle = degree * Math.PI / 180;

    const r = joystickInput(
      Math.cos(angle) * 100,
      Math.sin(angle) * 100,
      50
    );

    assert.ok(near(r.x, Math.cos(angle)));
    assert.ok(near(r.y, Math.sin(angle)));
    assert.ok(near(Math.hypot(r.x, r.y), 1));
  }
});

test("스틱을 멀리 밀어도 원판 밖으로 나가지 않음", () => {
  const radius = 50;
  const knobRadius =
    radius * JOYSTICK_STYLE.knobRadiusRatio;

  for (const [dx, dy] of [
    [1000, 0],
    [-1000, 1000],
    [0, -1000],
  ]) {
    const r = joystickInput(dx, dy, radius);

    const extent =
      Math.hypot(r.knobX, r.knobY) + knobRadius;

    assert.ok(extent <= radius + 1e-9);
  }
});

test("비정상 좌표와 반지름은 이동하지 않음", () => {
  for (const args of [
    [NaN, 0, 50],
    [0, Infinity, 50],
    [20, 20, 0],
    [20, 20, -1],
    [20, 20, NaN],
  ]) {
    assert.equal(
      joystickInput(...args).active,
      false
    );
  }
});

test("조이스틱 반투명 디자인 설정", () => {
  assert.equal(JOYSTICK_STYLE.baseAlpha, 0.20);
  assert.equal(JOYSTICK_STYLE.borderAlpha, 0.45);
  assert.equal(JOYSTICK_STYLE.knobAlpha, 0.50);
  assert.equal(JOYSTICK_STYLE.activeKnobAlpha, 0.65);
  assert.equal(JOYSTICK_STYLE.innerBorderAlpha, 0.20);
});

import {
  controlSwitchLayout,
  padLayout,
  rectGap,
  PAD_SCALE,
  CLEAR_GAP,
  campusView,
  cameraOffsetX,
  firstCamera,
  gateThings,
  signThings,
  toScreen,
  sideHudRects,
} from "../src/ui/firstScreen.js";

import {
  statusRect,
  sideButtonsRect,
  hudButtonRowRect,
} from "../src/ui/hudLayout.js";

import { getLang, setLang, t } from "../src/state.js";

const mobileScreens = [
  { W: 1052, H: 486, displayScale: 844 / 1052 },
  { W: 864, H: 486, displayScale: 667 / 864 },
  { W: 1051, H: 486, displayScale: 740 / 1051 },
  { W: 1134, H: 486, displayScale: 300 / 486 },
  { W: 864, H: 486, displayScale: 700 / 864 },
].map((s) => ({ ...s, touch: true }));

test("기존 방향키 확대율 7% 유지", () => {
  assert.equal(PAD_SCALE, 1.07);
});

test("PC에는 조작 방식 전환 버튼 없음", () => {
  assert.equal(controlSwitchLayout({
    W: 960,
    H: 540,
    touch: false,
  }), null);
});

test("전환 버튼은 모든 주요 모바일 화면에서 표시", () => {
  for (const sc of mobileScreens) {
    assert.ok(controlSwitchLayout(sc), JSON.stringify(sc));
  }
});

test("전환 버튼의 실제 터치 크기는 44px 이상", () => {
  for (const sc of mobileScreens) {
    const r = controlSwitchLayout(sc);

    assert.ok(r.w * sc.displayScale >= 44 - 1e-8);
    assert.ok(r.h * sc.displayScale >= 44 - 1e-8);
  }
});

test("전환 버튼은 화면 밖으로 나가지 않음", () => {
  for (const sc of mobileScreens) {
    const r = controlSwitchLayout(sc);

    assert.ok(r.x >= 0 && r.y >= 0);
    assert.ok(r.x + r.w <= sc.W);
    assert.ok(r.y + r.h <= sc.H);
  }
});

test("전환 버튼은 방향키 터치 영역과 겹치지 않음", () => {
  for (const sc of mobileScreens) {
    const r = controlSwitchLayout(sc);
    const pad = padLayout(sc);

    assert.ok(rectGap(r, pad.zone) >= CLEAR_GAP);
    assert.ok(rectGap(r, pad.pad) >= CLEAR_GAP);
  }
});

test("전환 버튼은 기존 HUD 및 첫 화면 팻말과 겹치지 않음", () => {
  for (const sc of mobileScreens) {
    const r = controlSwitchLayout(sc);
    const view = campusView(sc.W, sc.H, { touch: true });

    const cam = firstCamera({
      ...sc,
      offset: cameraOffsetX(sc),
    });

    const avoid = [
      statusRect(true),
      statusRect(false),
      sideButtonsRect(sc),
      hudButtonRowRect(sc),
      ...gateThings(view).map((q) => toScreen(q, cam)),
      toScreen(signThings(view.k).art, cam),
      ...[true, false].flatMap((guest) =>
        [true, false].flatMap((collapsed) =>
          sideHudRects({ ...sc, guest, collapsed })
        )
      ),
    ];

    for (const o of avoid) {
      assert.ok(
        rectGap(r, o) >= CLEAR_GAP,
        JSON.stringify({ screen: sc, button: r, obstacle: o })
      );
    }
  }
});

test("조작 방식 전환 및 이동 안내의 한국어 영어 지원", () => {
  const previous = getLang();

  try {
    setLang("ko");
    assert.equal(t("switchToJoystick"), "조이스틱");
    assert.equal(t("switchToDpad"), "방향키");
    assert.match(t("tutMoveTouch"), /조이스틱/);

    setLang("en");
    assert.equal(t("switchToJoystick"), "Joystick");
    assert.equal(t("switchToDpad"), "D-pad");
    assert.match(t("tutMoveTouch"), /joystick/);
  } finally {
    setLang(previous);
  }
});

import { underPad as tagUnderControl } from "../src/ui/firstScreen.js";
import { readFileSync as readControlScene } from "node:fs";

test("전환 버튼 이름표 겹침 방지: 주요 모바일 화면", () => {
  for (const sc of mobileScreens) {
    const button = controlSwitchLayout(sc);
    assert.ok(button);

    const overlapping = {
      x: button.x + 5,
      y: button.y + 5,
      w: 20,
      h: 20,
    };

    assert.equal(tagUnderControl(overlapping, button), true);

    const outside = {
      x: button.x + button.w + 20,
      y: button.y,
      w: 20,
      h: 20,
    };

    assert.equal(tagUnderControl(outside, button), false);
  }
});

test("전환 버튼 이름표 겹침 방지: PC에는 적용하지 않음", () => {
  const button = controlSwitchLayout({
    W: 960,
    H: 540,
    touch: false,
  });

  assert.equal(button, null);
  assert.equal(
    tagUnderControl({ x: 10, y: 10, w: 30, h: 20 }, button),
    false
  );
});

test("전환 버튼 이름표 겹침 방지: CampusScene 연결", () => {
  const source = readControlScene(
    new URL("../src/scenes/CampusScene.js", import.meta.url),
    "utf8"
  );

  assert.ok(source.includes("underPad({ x: (box.x0 - x) * z, y: (box.y0 - y) * z, w: (box.x1 - box.x0) * z, h: (box.y1 - box.y0) * z }, pad)"));
  assert.ok(source.includes("underPad(rect, controlSwitch)"));
  assert.ok(source.includes("hud.controlSwitchRect"));
  assert.ok(source.includes("tag.setVisible(!hidden)"));
});
