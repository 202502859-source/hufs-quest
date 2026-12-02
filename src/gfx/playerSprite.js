// 주인공 그림 고르기 · 자리 맞추기 (11/30).
// - 기본(v2): PixelLab으로 만든 32×32 시트(public/sprites/player/, Aseprite로 묶음). 주소에 ?char=v1 이면 옛 16×16 코드 그림.
// - 크기 비교용: 기본은 2/3 배율(카메라 3배 × 2/3 = 원본 1px가 화면 2px), ?charScale=1 이면 32px 그대로.
// - 발 상자(10×7, src/data/campusV2.js FEET)는 그림과 상관없이 그대로입니다. 그림의 발바닥이 상자 아래 끝에 오도록 origin · offset만 맞춥니다.
import { FEET } from "../data/campusV2.js";

export const PLAYER_ATLAS = { key: "player", png: "sprites/player/player.png", json: "sprites/player/player.json" };
export const PLAYER_DIRS = ["down", "up", "left", "right"]; // down = south, up = north, left = west, right = east
export const WALK_FRAMES = 6;
export const WALK_FRAME_RATE = 10; // 6장 한 바퀴 0.6초
const V1 = { size: 16, footY: 16 }; // 옛 그림: 발바닥이 그림 맨 아래
const V2 = { size: 32, footY: 30 }; // 새 그림: 걷기 프레임 발바닥이 위에서 30px (아래 2px는 빈칸)
export const V2_DEFAULT_SCALE = 2 / 3;

export function readPlayerOptions(search = "") {
  const params = new URLSearchParams(search);
  return {
    version: params.get("char") === "v1" ? "v1" : "v2",
    scale: params.get("charScale") === "1" ? 1 : V2_DEFAULT_SCALE,
  };
}

export const playerOptions = readPlayerOptions(typeof location !== "undefined" ? location.search : "");

// 스프라이트 위치 (x, y) 기준으로 발 상자는 x-5 ~ x+5, y+1 ~ y+8 (FEET). 어떤 그림 · 배율이든 이 자리가 같게 계산합니다.
export function playerLayout(version, scale = V2_DEFAULT_SCALE) {
  if (version === "v1") {
    return {
      version,
      size: V1.size,
      scale: 1,
      originX: 0.5,
      originY: 0.5,
      body: { w: 10, h: 7, ox: 3, oy: 9 },
      idle: { down: 0, up: 2, left: 4, right: 6 },
    };
  }
  const { size, footY } = V2;
  const originY = (footY - FEET.bottom / scale) / size; // 그림의 발바닥(footY)이 y + FEET.bottom 에 오게
  return {
    version: "v2",
    size,
    scale,
    originX: 0.5,
    originY,
    // Arcade 몸통 크기 · offset은 그림 배율이 곱해지므로 배율로 나눠 넣어야 월드에서 10×7이 됩니다.
    body: {
      w: (FEET.right - FEET.left) / scale,
      h: (FEET.bottom - FEET.top) / scale,
      ox: size / 2 + FEET.left / scale,
      oy: originY * size + FEET.top / scale,
    },
    // 서 있는 그림은 걷기 첫 장(두 발을 모은 자세). 회전 원본(*-idle)은 걷기 프레임보다 2px 커서 멈출 때 크기가 튑니다.
    idle: Object.fromEntries(PLAYER_DIRS.map((dir) => [dir, `${dir}-walk-0`])),
  };
}

// 월드 좌표에서 몸통(발 상자)이 스프라이트 위치로부터 어디에 놓이는지. 테스트에서 FEET와 같은지 확인합니다.
export function bodyWorldRect(layout) {
  const { size, scale, originX, originY, body } = layout;
  const left = (body.ox - originX * size) * scale;
  const top = (body.oy - originY * size) * scale;
  return { left, top, right: left + body.w * scale, bottom: top + body.h * scale };
}

// 시트를 못 불러왔으면(파일 없음 · 네트워크) 옛 그림으로 돌아갑니다.
// grow: 캠퍼스 시야에 맞춘 그림 배율(12/3, src/ui/firstScreen.js spriteScaleOf). 발 상자는 그대로 10×7입니다(옛 그림 v1은 그대로).
export const scenePlayerLayout = (scene, grow = 1) =>
  playerLayout(scene.textures.get(PLAYER_ATLAS.key).has("down-walk-0") ? "v2" : "v1", playerOptions.scale * grow);
