/*
 * 새 그림체(B방식) 맵 위에 세우는 물체(PNG). 주소에 ?mapStyle=b 가 있을 때만 불러오고 그립니다. 기준: docs/GRAPHICS.md 14-7.
 * - 바닥 · 길 · 잔디 · 건물 외벽은 코드 그림(campusV2PaintB.js) 그대로이고, 여기는 "세워 놓는 물체"만 다룹니다.
 * - 그림은 PixelLab으로 만들고(글 설명만 입력) Aseprite로 맵 팔레트 맞춤 · 외곽선 · 축소 · 시트 작업을 했습니다(출처: docs/GRAPHICS.md 14-7).
 * - 정지 물체(긴 의자 묶음)는 맵 텍스처에 굽고, 움직이는 물체(분수 물결 · 깃발)는 Phaser 스프라이트로 세웁니다.
 * - 그림만 더합니다. 걷기 판정 · 문 자리는 바꾸지 않습니다. 스탬프 랠리 부스는 기존 코드 그림 그대로입니다(천막 PNG는 시험만 하고 쓰지 않음). PNG를 못 불러오면 코드 그림이 그대로 보입니다.
 */
import { toWorld } from "../data/campusV2.js";
import { AREAS } from "../data/campusV2Data.js";
import { readMapStyle } from "./campusV2PaintB.js";

// ?mapProps=0 을 붙이면 PNG 물체 없이 코드 그림만(비교 · 문제 생겼을 때 끄기용)
export const mapPropsOn = (search = "") => readMapStyle(search) === "b" && new URLSearchParams(search).get("mapProps") !== "0";
export const MAP_PROPS_ON = typeof location !== "undefined" && mapPropsOn(location.search);

const DIR = "sprites/map/";
// 움직이는 물체: 시트(가로로 프레임이 나란히) + 기준점(그림 안 px, 물체가 땅에 닿는 자리)
export const ANIMATED = {
  fountain: { key: "mapb-fountain", file: `${DIR}fountain.png`, frameW: 48, frameH: 48, frames: 3, fps: 3, foot: [23.5, 28] },
  flag: { key: "mapb-flag", file: `${DIR}flag.png`, frameW: 24, frameH: 48, frames: 2, fps: 2, foot: [12, 43] },
};
// 정지 물체
export const STATIC = {
  benchSet: { key: "mapb-bench-set", file: `${DIR}bench-set.png`, w: 60, h: 30, foot: [30, 16] },
};

// 인문과학관 앞 지구본 분수의 가운데(수조 다각형의 중심, 월드 px) — campusV2PaintB.js의 코드 분수와 같은 자리
export function fountainCenter() {
  const water = AREAS.find(([kind]) => kind === "water");
  if (!water) return null;
  const poly = water[1];
  return toWorld([poly.reduce((s, p) => s + p[0], 0) / poly.length, poly.reduce((s, p) => s + p[1], 0) / poly.length]).map(Math.round);
}
// 본관 앞 국기 게양대(미터 → 월드 px). 본관 정면 계단의 왼쪽 앞, 부스 · 팻말과 겹치지 않는 포장 위
export const FLAG_AT_M = [-37.1, -32];
// 긴 의자 묶음(의자 2 + 화분 1): 정문 광장 위쪽 1곳(코드 의자 campusV2PaintB.js BENCHES 한 개를 덮는 자리).
// 시작 위치(998, 1378) 바로 옆의 아래쪽 의자는 캐릭터가 의자 위에 서 보여서 묶음으로 바꾸지 않고 작은 코드 의자 그대로 둡니다.
export const BENCH_SETS_PX = [[1059, 1352]];
// 잔디광장 이름표(새 그림체에서만): "HUFS♥" 조형물이 스탠드 모서리 가운데에 서므로 이름표는 그 왼쪽 옆으로(월드 px 기준 이동량)
export const LAWN_TAG_SHIFT = { x: -46, y: 14 };

export function preloadMapPropsB(scene) {
  if (!MAP_PROPS_ON) return;
  for (const a of Object.values(ANIMATED)) if (!scene.textures.exists(a.key)) scene.load.spritesheet(a.key, a.file, { frameWidth: a.frameW, frameHeight: a.frameH });
  for (const s of Object.values(STATIC)) if (!scene.textures.exists(s.key)) scene.load.image(s.key, s.file);
}

// 맵 텍스처에 구울 정지 물체 목록: [{ image, x, y }] (x, y = 그림 왼쪽 위의 월드 px)
export function bakedProps(scene) {
  if (!MAP_PROPS_ON || !scene.textures.exists(STATIC.benchSet.key)) return [];
  const image = scene.textures.get(STATIC.benchSet.key).getSourceImage();
  const { foot } = STATIC.benchSet;
  return BENCH_SETS_PX.map(([x, y]) => ({ image, x: x - foot[0], y: y - foot[1] }));
}

// 움직이는 물체를 장면에 세웁니다. 깊이는 발밑 y(캐릭터가 앞 · 뒤로 지나가면 자연스럽게 겹침).
export function addMapPropsB(scene) {
  if (!MAP_PROPS_ON) return [];
  const made = [];
  const put = (a, x, y, depth = y) => {
    if (!scene.textures.exists(a.key)) return;
    if (!scene.anims.exists(a.key)) scene.anims.create({ key: a.key, frames: scene.anims.generateFrameNumbers(a.key, { start: 0, end: a.frames - 1 }), frameRate: a.fps, repeat: -1 });
    made.push(scene.add.sprite(x, y, a.key, 0).setOrigin(a.foot[0] / a.frameW, a.foot[1] / a.frameH).setDepth(depth).play(a.key));
  };
  const f = fountainCenter();
  if (f) put(ANIMATED.fountain, f[0], f[1], f[1] + 14); // 수조 앞 가장자리 기준(수조 안은 걸을 수 없는 자리)
  const [fx, fy] = toWorld(FLAG_AT_M).map(Math.round);
  put(ANIMATED.flag, fx, fy);
  return made;
}
