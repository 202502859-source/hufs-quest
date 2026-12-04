// 12/4 휴대폰 조이스틱: 예전 십자 방향키를 그림만 바꿈(큰 원 안 작은 원, 둘 다 반투명, 지름 1.07배). 움직임 계산은 그대로.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JOYSTICK_SCALE, padLayout } from "../src/ui/firstScreen.js";

const hud = readFileSync(new URL("../src/scenes/HudScene.js", import.meta.url), "utf8");
const screens = [
  { W: 844, H: 390 },
  { W: 932, H: 430 },
  { W: 667, H: 375 },
];

test("조이스틱 지름 = 예전 방향키 폭(cell × 3)의 1.07배, 정사각형", () => {
  assert.equal(JOYSTICK_SCALE, 1.07);
  for (const sc of screens) {
    const L = padLayout({ ...sc, touch: true });
    assert.equal(L.pad.w, Math.round(L.cell * 3 * 1.07), `${sc.W}x${sc.H}`);
    assert.equal(L.pad.w, L.pad.h);
    assert.deepEqual([L.center.x, L.center.y], [L.pad.x + L.pad.w / 2, L.pad.y + L.pad.h / 2]);
  }
});

test("PC는 조이스틱 없음", () => {
  assert.equal(padLayout({ W: 1280, H: 800, touch: false }), null);
});

test("그림: 큰 원 · 작은 원(반투명), 십자 칸 · 화살표 글자는 없음", () => {
  const body = hud.slice(hud.indexOf("  renderPad() {"), hud.indexOf("  // 받은 보상"));
  assert.equal((body.match(/this\.add\.circle\(/g) ?? []).length, 2);
  assert.doesNotMatch(body, /[▲▼◀▶]/);
  for (const name of ["JOYSTICK_BASE_FILL", "JOYSTICK_KNOB_FILL"]) {
    const v = Number(hud.match(new RegExp(`const ${name} = ([0-9.]+);`))[1]);
    assert.ok(v > 0 && v < 1, `${name}=${v} 반투명이 아님`);
  }
});

test("움직임 계산은 예전과 같음: 멈춤 범위 cell × 0.3, 더 많이 민 쪽 한 방향(4방향)", () => {
  assert.match(hud, /deadZone: cell \* 0\.3/);
  assert.match(hud, /Math\.abs\(dx\) > Math\.abs\(dy\)[\s\S]{0,80}setPadDirection\(Math\.sign\(dx\), 0, pointer\.id\)/);
  assert.match(hud, /setPadDirection\(0, Math\.sign\(dy\), pointer\.id\)/);
});

test("작은 원은 큰 원 안에서만 움직이고, 손을 떼면 가운데로", () => {
  const knob = hud.slice(hud.indexOf("  moveKnob(dx, dy) {"));
  // moveKnob 식을 그대로 떼어 와서 계산
  const travel = 40;
  const move = (dx, dy) => {
    const dist = Math.hypot(dx, dy);
    const k = dist > travel && dist > 0 ? travel / dist : 1;
    return [dx * k, dy * k];
  };
  assert.match(knob, /const k = dist > this\.padCenter\.knobTravel && dist > 0 \? this\.padCenter\.knobTravel \/ dist : 1;/);
  assert.deepEqual(move(10, -5), [10, -5]);
  const [x, y] = move(300, 400);
  assert.ok(Math.abs(Math.hypot(x, y) - travel) < 1e-9);
  assert.match(hud, /if \(pointerId === null \|\| pointerId === undefined\) this\.moveKnob\(0, 0\);/);
});
