/*
 * 새 그림체(B방식) 맵 위에 세우는 물체(PNG). 주소에 ?mapStyle=b 가 있을 때만 불러오고 그립니다. 기준: docs/GRAPHICS.md 14-7.
 * - 바닥 · 길 · 잔디 · 건물 외벽은 코드 그림(campusV2PaintB.js) 그대로이고, 여기는 "세워 놓는 물체"만 다룹니다.
 * - 그림은 PixelLab으로 만들고(글 설명만 입력) Aseprite로 맵 팔레트 맞춤 · 외곽선 · 축소 · 시트 작업을 했습니다(출처: docs/GRAPHICS.md 14-7).
 * - 정지 물체(긴 의자 묶음)는 맵 텍스처에 굽고, 움직이는 물체(분수 물결)는 Phaser 스프라이트로 세웁니다.
 * - 그림만 더합니다. 걷기 판정 · 문 자리는 바꾸지 않습니다. 스탬프 랠리 부스는 기존 코드 그림 그대로입니다(천막 PNG는 시험만 하고 쓰지 않음). PNG를 못 불러오면 코드 그림이 그대로 보입니다.
 */
import { toWorld } from "../data/campusV2.js";
import { AREAS, HISTORY_FOUNTAIN_M, MINERVA_ENTRANCE_M } from "../data/campusV2Data.js";
import { B_PALETTE } from "./campusV2PaletteB.js";
import { readMapStyle } from "./campusV2PaintB.js";

// ?mapProps=0 을 붙이면 PNG 물체 없이 코드 그림만(비교 · 문제 생겼을 때 끄기용)
export const mapPropsOn = (search = "") => readMapStyle(search) === "b" && new URLSearchParams(search).get("mapProps") !== "0";
export const MAP_PROPS_ON = typeof location !== "undefined" && mapPropsOn(location.search);
// 새 그림체 바닥인지(?mapStyle=classic 이 아니면 새 그림체). 바닥에 구운 소품(가로등 등)을 피할 때 봅니다.
export const MAP_STYLE_B = typeof location !== "undefined" && readMapStyle(location.search) === "b";

const DIR = "sprites/map/";
// 움직이는 물체: 시트(가로로 프레임이 나란히) + 기준점(그림 안 px, 물체가 땅에 닿는 자리)
export const ANIMATED = {
  fountain: { key: "mapb-fountain", file: `${DIR}fountain.png`, frameW: 48, frameH: 48, frames: 3, fps: 3, foot: [23.5, 28] },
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
// 긴 의자 묶음(의자 2 + 화분 1): 정문 광장 위쪽 1곳. 정문 광장의 작은 코드 의자는 새 그림체에서 그리지 않습니다(campusV2PaintB.js BENCHES).
// 시작 위치(998, 1378) 바로 옆에는 두지 않습니다(캐릭터가 의자 위에 서 보임).
export const BENCH_SETS_PX = [[1059, 1352]];
// 긴 의자 묶음 그림(60×30)에서 실제로 보이는 칸(불투명 화소 가로 4~57 · 세로 6~22, 12/3 bench-set.png에서 잼).
// 정문 이름표가 이 칸을 피합니다(12/3 — 예전 '정문 & 진입광장' 이름표가 의자 그림을 가렸음).
export const BENCH_SET_OPAQUE = { x0: 4, y0: 6, x1: 57, y1: 22 };
// 긴 의자 묶음이 보이는 칸(월드 px { x0, y0, x1, y1 }). 그림을 켰는지(MAP_PROPS_ON)는 부르는 쪽이 봅니다.
export function benchSetRects() {
  const { foot } = STATIC.benchSet;
  const o = BENCH_SET_OPAQUE;
  return BENCH_SETS_PX.map(([x, y]) => ({ x0: x - foot[0] + o.x0, y0: y - foot[1] + o.y0, x1: x - foot[0] + o.x1, y1: y - foot[1] + o.y1 }));
}
// 정문 광장 가로등 2개(서쪽 · 동쪽)가 보이는 칸(월드 px { x0, y0, x1, y1 }: 머리 · 기둥 + 발밑 그림자 2px).
// 가로등은 새 그림체 바닥 그림(campusV2PaintB.js LAMPS)에 구워져 있고 자리는 그릴 때 땅을 찾아(settle) 정해지므로, 그린 화소에서 잰 값입니다
// (12/3, tests/cameraView.test.js가 그림과 대조). 정문 이름표가 가로등 머리를 덮지 않게 피합니다(12/3 PM 결정: 이종헌).
// 새 그림체인지(MAP_STYLE_B)는 부르는 쪽이 봅니다.
export const GATE_LAMPS_PX = [
  { x0: 966, y0: 1335, x1: 972, y1: 1349 },
  { x0: 1041, y0: 1325, x1: 1047, y1: 1339 },
];
export const gateLampRects = () => GATE_LAMPS_PX.map((r) => ({ ...r }));
// 잔디광장 이름표(새 그림체에서만): "HUFS♥" 조형물이 스탠드 모서리 가운데에 서므로 이름표는 그 왼쪽 옆으로(월드 px 기준 이동량)
export const LAWN_TAG_SHIFT = { x: -46, y: 14 };

// ── 역사관 남쪽 분수 수반의 물줄기(12/1 종헌: "물이 뿜어져 나오는 걸 픽셀로 자세히"). 그림 파일 없이 코드로 4프레임을 만듭니다.
// 물줄기 하나 = 폭 2px 세로 기둥(흰색 · 옅은 하늘색, 높이 6~10px) + 꼭대기 물방울 + 떨어지는 물방울 + 바닥 물보라(옅은 흰 점 고리).
// 줄마다 높이가 엇갈려 오르내립니다. 수반 그림(구운 바닥)은 campusV2PaintB.js, 자리는 HISTORY_FOUNTAIN_M.jets.
export const JETS_KEY = "mapb-history-jets";
export const JET_FRAME_MS = 140;
const JET_HEIGHTS = [7, 9, 10, 8]; // 프레임에 따라 오르내리는 높이(px)
export function jetPositions() {
  const { from, to, count } = HISTORY_FOUNTAIN_M.jets;
  return Array.from({ length: count }, (_, i) => toWorld([from[0] + ((to[0] - from[0]) * i) / (count - 1), from[1] + ((to[1] - from[1]) * i) / (count - 1)]).map(Math.round));
}
// { x, y, w, h, baseY, frames: [RGBA...] } — (x, y) = 그림 왼쪽 위의 월드 px. 브라우저 없이 계산(테스트 가능)
export function jetFrames() {
  const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 255];
  const WHITE = hex(B_PALETTE.jet), BLUE = hex(B_PALETTE.jetBlue), SPARK = hex(B_PALETTE.fountainSpark), LIGHT = hex(B_PALETTE.fountainLight);
  const pos = jetPositions();
  const x0 = Math.min(...pos.map((p) => p[0])) - 5, y0 = Math.min(...pos.map((p) => p[1])) - 14;
  const w = Math.max(...pos.map((p) => p[0])) + 6 - x0, h = Math.max(...pos.map((p) => p[1])) + 4 - y0;
  const frames = [0, 1, 2, 3].map((f) => {
    const rgba = new Uint8ClampedArray(w * h * 4);
    const put = (x, y, c) => { const X = x - x0, Y = y - y0; if (X >= 0 && Y >= 0 && X < w && Y < h) rgba.set(c, (Y * w + X) * 4); };
    pos.forEach(([x, y], i) => {
      const ph = (f + i) % 4, tall = JET_HEIGHTS[ph];
      // 바닥 물보라: 프레임마다 바깥으로 퍼지는 옅은 점 고리
      const ring = [[[-1, 0], [2, 0]], [[-2, 0], [3, 0], [0, 1], [1, 1]], [[-3, 1], [4, 1], [-1, 1], [2, 1]], [[-3, 0], [4, 0]]][ph];
      for (const [ax, ay] of ring) put(x + ax, y + ay, ph >= 2 ? LIGHT : SPARK);
      // 물기둥: 왼쪽 흰색 · 오른쪽 옅은 하늘색, 아래로 갈수록 한 칸씩 굵게 보이도록 바닥 2px는 양쪽 하늘색 점
      for (let k = 0; k < tall; k++) { put(x, y - k, WHITE); put(x + 1, y - k, k % 3 === 2 ? WHITE : BLUE); }
      put(x - 1, y, BLUE); put(x + 2, y, BLUE);
      // 꼭대기 물방울(2~3px) + 옆으로 떨어지는 물방울
      put(x, y - tall, WHITE); put(x + 1, y - tall, WHITE); if (ph % 2 === 0) put(x + (i % 2 ? 1 : 0), y - tall - 1, WHITE);
      const fall = 2 + ph * 2;
      put(x + (i % 2 ? 3 : -2), y - tall + fall, BLUE);
      if (ph === 1 || ph === 3) put(x + (i % 2 ? -2 : 3), y - tall + fall + 1, SPARK);
    });
    return rgba;
  });
  return { x: x0, y: y0, w, h, baseY: Math.max(...pos.map((p) => p[1])) + 2, frames };
}

// 건물 이름표가 덮으면 안 되는 그림(새 그림체): 역사관 동쪽 벽 아래의 금색 "MINERVA COMPLEX" 글자 띠. 월드 px 사각형 목록
export function labelAvoidRectsB() {
  if (!MAP_PROPS_ON && !(typeof location !== "undefined" && readMapStyle(location.search) === "b")) return [];
  const M = MINERVA_ENTRANCE_M;
  const a = toWorld([M.wallE, M.center[1] - 10]), b = toWorld([M.wallE, M.center[1] + 10]);
  return [{ x0: Math.min(a[0], b[0]) - 2, x1: Math.max(a[0], b[0]) + 2, y0: Math.min(a[1], b[1]) - 18, y1: Math.max(a[1], b[1]) + 2 }];
}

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
  // 역사관 남쪽 분수 수반의 물줄기(코드로 그린 4프레임)
  const jets = jetFrames();
  if (!scene.textures.exists(JETS_KEY)) {
    const canvas = document.createElement("canvas");
    canvas.width = jets.w * jets.frames.length;
    canvas.height = jets.h;
    const ctx = canvas.getContext("2d");
    jets.frames.forEach((rgba, i) => ctx.putImageData(new ImageData(rgba, jets.w, jets.h), i * jets.w, 0));
    const tex = scene.textures.addCanvas(JETS_KEY, canvas);
    jets.frames.forEach((_, i) => tex.add(i, 0, i * jets.w, 0, jets.w, jets.h));
  }
  if (!scene.anims.exists(JETS_KEY)) scene.anims.create({ key: JETS_KEY, frames: jets.frames.map((_, i) => ({ key: JETS_KEY, frame: i })), duration: jets.frames.length * JET_FRAME_MS, repeat: -1 });
  made.push(scene.add.sprite(jets.x, jets.y, JETS_KEY, 0).setOrigin(0).setDepth(jets.baseY).play(JETS_KEY));
  return made;
}
