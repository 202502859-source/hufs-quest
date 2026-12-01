import { CELL_PX, GRID_H, GRID_W, MAP_VARIANT, WORLD_H, WORLD_W, toMetersM } from "../data/campusV2.js";
import { DECK_STEPS_M, PARKING_RAMP_M } from "../data/campusV2Data.js";
import { paintOverview } from "./campusV2Paint.js";
import { B_PALETTE, overlayPlacementsB, pickPaintRegion, readMapStyle, releaseLayer, sampleLayer, stepLayer } from "./campusV2PaintB.js";

// 주소에 ?mapStyle=b 가 있을 때만 새 그림체(B방식, docs/GRAPHICS.md 14장). 없으면 기존 색칠 함수 그대로입니다.
const search = typeof location !== "undefined" ? location.search : "";
const paintRegion = pickPaintRegion(search);

// 모바일 WebGL 최대 텍스처(보통 4096px)보다 충분히 작게 2×2 조각으로 나눕니다.
const COLS = 2;
const ROWS = 2;
// 미리 구운 맵 그림(새 그림체 전용): 배포할 때 scripts/map/bake-campus-b.mjs가 같은 색칠 함수로 만든 PNG(public/maps/campus-b.png).
// 있으면 브라우저에서 그리지 않고 이 그림을 조각으로 잘라 씁니다. 없거나 못 불러오면 브라우저에서 그립니다(타이틀에서 미리 그리기 포함).
// ?mapBake=0 을 붙이면 구운 그림을 쓰지 않습니다(그림 코드를 고친 뒤 개발 서버에서 바로 볼 때 · 비교용).
export const BAKED = { key: "campus-b-baked", file: "maps/campus-b.png" };
const BAKE_ON = readMapStyle(search) === "b" && new URLSearchParams(search).get("mapBake") !== "0";
// 바닥과 따로 올리는 그림(본관 탑): 굽기 스크립트가 같이 만든 PNG(public/maps/campus-b-<key>.png). 캐릭터가 탑 뒤에 있으면 가려지게 깊이를 밑변 y로 둡니다.
export const overlayKey = (key) => `campus-b-over-${key}`;
export const overlayFile = (key) => `maps/campus-b-${key}.png`;
const OVERLAYS = readMapStyle(search) === "b" ? overlayPlacementsB() : [];
export function preloadCampusBake(scene) {
  if (!BAKE_ON) return;
  if (!scene.textures.exists(BAKED.key) && !scene.textures.exists("campus-v2-0-0")) scene.load.image(BAKED.key, BAKED.file);
  for (const o of OVERLAYS) if (!scene.textures.exists(overlayKey(o.key))) scene.load.image(overlayKey(o.key), overlayFile(o.key));
}
// 구운 탑 그림을 못 불러왔을 때: 브라우저에서 그린 덧칠 그림에서 떼어 텍스처로 만듭니다(덧칠 그림을 내려놓기 전에 불러야 함)
function storeOverlays(scene) {
  if (!OVERLAYS.length || OVERLAYS.every((o) => scene.textures.exists(overlayKey(o.key)))) return;
  for (const ov of sampleLayer().overlays) if (!scene.textures.exists(overlayKey(ov.key))) scene.textures.addCanvas(overlayKey(ov.key), canvasFrom(ov.rgba, ov.w, ov.h));
}
const overlaysReady = (scene) => OVERLAYS.every((o) => { const t = scene.textures.exists(overlayKey(o.key)) && scene.textures.get(overlayKey(o.key)).getSourceImage(); return t && t.width === o.w && t.height === o.h; });
// 탑 이미지를 장면에 올립니다. 돌려주는 값: 올린 그림의 사각형 목록(이름표가 이 밑에 깔리지 않게 피할 때 씀)
export function addCampusV2Overlays(scene) {
  return OVERLAYS.filter((o) => scene.textures.exists(overlayKey(o.key))).map((o) => {
    scene.add.image(o.x, o.y, overlayKey(o.key)).setOrigin(0).setDepth(o.baseY);
    return { x0: o.x, y0: o.y, x1: o.x + o.w, y1: o.y + o.h };
  });
}
// 구운 그림을 쓸 수 있으면 그 이미지, 아니면 null(크기가 맵과 다르면 쓰지 않음)
function bakedImage(scene) {
  if (!BAKE_ON || !scene.textures.exists(BAKED.key) || !overlaysReady(scene)) return null; // 탑 그림도 같이 구워져 있어야 구운 바닥을 씀(아니면 둘 다 브라우저에서 그림)
  const img = scene.textures.get(BAKED.key).getSourceImage();
  return img && img.width === WORLD_W && img.height === WORLD_H ? img : null;
}
// paintMs: 캠퍼스 장면을 시작할 때 맵을 그리느라 쓴 시간. prepaintMs: 타이틀 화면에서 미리 그린 시간(새 그림체 전용, 여러 번에 나눠 씀)
export const stats = { map: "v2", mapStyle: readMapStyle(search) ?? "default", mapSource: "painted", paintMs: 0, prepaintMs: 0, prepaintDone: false, groundReady: false, chunks: [], textureBytes: 0, fps: 0 };
if (typeof window !== "undefined") window.__campusStats = stats;

function canvasFrom(rgba, w, h) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.putImageData(new ImageData(rgba, w, h), 0, 0);
  return canvas;
}

const CW = Math.ceil(WORLD_W / COLS);
const CH = Math.ceil(WORLD_H / ROWS);
const CELLS = [];
for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) CELLS.push([r, c]);
const chunkKey = (r, c) => `campus-v2-${r}-${c}`;
const missing = (scene) => CELLS.filter(([r, c]) => !scene.textures.exists(chunkKey(r, c)));

// 맵 텍스처 조각 하나를 만듭니다. baked: 텍스처에 같이 굽는 정지 물체 [{ image, x, y }](새 그림체 전용, src/gfx/mapPropsB.js)
function makeChunk(scene, r, c, baked) {
  const w = Math.min(CW, WORLD_W - c * CW);
  const h = Math.min(CH, WORLD_H - r * CH);
  const whole = bakedImage(scene);
  let canvas;
  if (whole) {
    // 구운 그림에서 이 조각만 옮겨 그림(색칠 계산 없음)
    canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d").drawImage(whole, c * CW, r * CH, w, h, 0, 0, w, h);
    stats.mapSource = "baked";
  } else canvas = canvasFrom(paintRegion(c * CW, r * CH, w, h), w, h);
  if (baked.length) {
    const ctx = canvas.getContext("2d");
    for (const p of baked) ctx.drawImage(p.image, p.x - c * CW, p.y - r * CH); // 조각 밖으로 나간 부분은 저절로 잘림
  }
  scene.textures.addCanvas(chunkKey(r, c), canvas);
  stats.chunks[r * COLS + c] = [w, h];
}

// 맵 텍스처 조각을 만들고(아직 없는 조각만) 장면에 이미지로 깝니다.
// 새 그림체는 타이틀 화면에서 미리 그려 두므로(prepaintCampusV2) 보통은 만들 조각이 없거나 남은 부분만 이어서 그립니다.
export function addCampusV2Ground(scene, baked = []) {
  const todo = missing(scene);
  if (todo.length) {
    const t0 = performance.now();
    for (const [r, c] of todo) makeChunk(scene, r, c, baked);
    if (stats.mapSource !== "baked") storeOverlays(scene);
    releaseLayer(); // 새 그림체의 덧칠 그림(맵 전체 크기)은 텍스처를 만든 뒤 내려놓습니다
    if (scene.textures.exists(BAKED.key)) scene.textures.remove(BAKED.key); // 조각으로 옮긴 뒤 원본 그림은 메모리에서 내려놓음
    stats.paintMs = Math.round(performance.now() - t0);
    stats.textureBytes = WORLD_W * WORLD_H * 4;
    // 성능 실측용(개발 서버 · Preview 콘솔에서 확인)
    console.info(`[campus v2] 맵 그리기 ${stats.paintMs}ms(미리 그린 시간 ${Math.round(stats.prepaintMs)}ms), 텍스처 ${WORLD_W}×${WORLD_H}px(${COLS}×${ROWS}조각), 약 ${(stats.textureBytes / 1048576).toFixed(1)}MB`);
  }
  stats.groundReady = true;
  for (const [r, c] of CELLS) scene.add.image(c * CW, r * CH, chunkKey(r, c)).setOrigin(0).setDepth(-10);
}

/*
 * 타이틀 화면이 떠 있는 동안 새 그림체 맵을 조금씩 미리 그립니다(?mapStyle=b 일 때만. 기본 그림은 손대지 않음).
 * 한 번에 한 단계(덧칠 그림의 한 단계 또는 조각 하나)만 하고 화면에 차례를 넘겨, 타이틀 버튼이 오래 멈추지 않습니다.
 * 다 그리기 전에 시작을 누르면 addCampusV2Ground가 남은 단계만 이어서 그립니다. 결과 그림은 한 번에 그릴 때와 같습니다.
 */
let prepaintStarted = false;
export function prepaintCampusV2(scene, getBaked = () => []) {
  if (stats.mapStyle !== "b" || prepaintStarted || bakedImage(scene)) return; // 구운 그림이 있으면 미리 그릴 것이 없음
  prepaintStarted = true;
  const tick = () => {
    const todo = missing(scene);
    if (!todo.length) return; // 캠퍼스 장면이 먼저 시작해 끝냄
    const t0 = performance.now();
    let done = false;
    if (stepLayer()) {
      makeChunk(scene, todo[0][0], todo[0][1], getBaked());
      if (todo.length === 1) {
        storeOverlays(scene);
        releaseLayer();
        stats.textureBytes = WORLD_W * WORLD_H * 4;
        stats.prepaintDone = true;
        done = true;
      }
    }
    stats.prepaintMs += performance.now() - t0;
    if (!done) setTimeout(tick, 20);
  };
  setTimeout(tick, 250); // 타이틀 화면이 먼저 그려진 뒤에 시작
}

// 전체 지도 · 미니맵용 축소 그림(1m = 1px)
// 새 그림체에서는 본관 앞 데크 계단 자리를 유리색이 아닌 데크 색(단마다 어두운 줄)으로, 지하주차장 입구는 회색 경사로 색으로 고쳐 칠합니다.
export function campusV2OverviewCanvas() {
  const rgba = paintOverview();
  if (MAP_VARIANT === "b") {
    const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    const deck = hex(B_PALETTE.deck), deckDark = hex(B_PALETTE.deckDark), ramp = hex(B_PALETTE.rampP1), tunnel = hex(B_PALETTE.tunnel);
    const D = DECK_STEPS_M, P = PARKING_RAMP_M;
    for (let j = 0; j < GRID_H; j++) for (let i = 0; i < GRID_W; i++) {
      const [E, N] = toMetersM(i * CELL_PX + 2.5, j * CELL_PX + 2.5);
      let c = null;
      if (E >= D.e0 && E < D.e1 && N >= D.n0 && N < D.n1) c = Math.floor(((E - D.e0) / (D.e1 - D.e0)) * D.steps * 2) % 2 ? deckDark : deck;
      else if (E >= P.e0 && E < P.e1 && N >= P.n0 && N < P.n1) c = E < P.e0 + 3 ? tunnel : ramp;
      if (c) rgba.set(c, (j * GRID_W + i) * 4);
    }
  }
  return canvasFrom(rgba, GRID_W, GRID_H);
}
