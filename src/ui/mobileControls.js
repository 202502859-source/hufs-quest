// 모바일 이동 조작: 기존 방향키와 가상 조이스틱.
// 캐릭터 이동 속도와 충돌 판정은 CampusScene에서 처리합니다.

export const CONTROL_MODE = Object.freeze({
  DPAD: "dpad",
  JOYSTICK: "joystick",
});

export const CONTROL_MODE_KEY =
  "hufs-quest-mobile-control-mode";

export const JOYSTICK_STYLE = Object.freeze({
  baseAlpha: 0.20,
  borderAlpha: 0.45,
  knobAlpha: 0.50,
  activeKnobAlpha: 0.65,
  innerBorderAlpha: 0.20,
  deadZoneRatio: 0.20,
  knobRadiusRatio: 0.42,
});

export function loadControlMode(storage) {
  try {
    const store = storage ?? globalThis.localStorage;

    return store?.getItem(CONTROL_MODE_KEY) ===
      CONTROL_MODE.JOYSTICK
      ? CONTROL_MODE.JOYSTICK
      : CONTROL_MODE.DPAD;
  } catch {
    return CONTROL_MODE.DPAD;
  }
}

export function saveControlMode(mode, storage) {
  if (
    mode !== CONTROL_MODE.DPAD &&
    mode !== CONTROL_MODE.JOYSTICK
  ) {
    return false;
  }

  try {
    const store = storage ?? globalThis.localStorage;

    if (!store) return false;

    store.setItem(CONTROL_MODE_KEY, mode);

    return true;
  } catch {
    return false;
  }
}

export function nextControlMode(mode) {
  return mode === CONTROL_MODE.JOYSTICK
    ? CONTROL_MODE.DPAD
    : CONTROL_MODE.JOYSTICK;
}

// 기존 방향키: 데드존 밖에서 가장 큰 축으로 이동.
export function dpadDirection(dx, dy, deadZone) {
  if (
    !Number.isFinite(dx) ||
    !Number.isFinite(dy) ||
    !Number.isFinite(deadZone) ||
    deadZone < 0
  ) {
    return { x: 0, y: 0 };
  }

  const length = Math.hypot(dx, dy);

  if (!length || length < deadZone) {
    return { x: 0, y: 0 };
  }

  return Math.abs(dx) > Math.abs(dy)
    ? { x: Math.sign(dx), y: 0 }
    : { x: 0, y: Math.sign(dy) };
}

// 조이스틱: 이동 방향과 화면에 그릴 스틱 위치를 계산.
// 스틱을 원판 밖까지 밀어도 최대 이동 반경을 넘지 않습니다.
export function joystickInput(dx, dy, radius) {
  const idle = {
    x: 0,
    y: 0,
    knobX: 0,
    knobY: 0,
    active: false,
  };

  if (
    !Number.isFinite(dx) ||
    !Number.isFinite(dy) ||
    !Number.isFinite(radius) ||
    radius <= 0
  ) {
    return idle;
  }

  const length = Math.hypot(dx, dy);

  if (
    !Number.isFinite(length) ||
    length <= radius * JOYSTICK_STYLE.deadZoneRatio
  ) {
    return idle;
  }

  const maxTravel =
    radius * (1 - JOYSTICK_STYLE.knobRadiusRatio);

  const travel = Math.min(length, maxTravel);

  const x = dx / length;
  const y = dy / length;

  return {
    x,
    y,
    knobX: x * travel,
    knobY: y * travel,
    active: true,
  };
}
