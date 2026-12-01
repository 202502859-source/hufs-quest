import { GRID_H, GRID_W, WORLD_H, WORLD_W } from "../data/campusV2.js";
import { paintOverview } from "./campusV2Paint.js";
import { pickPaintRegion, readMapStyle, releaseLayer, stepLayer } from "./campusV2PaintB.js";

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
export function preloadCampusBake(scene) {
  if (BAKE_ON && !scene.textures.exists(BAKED.key) && !scene.textures.exists("campus-v2-0-0")) scene.load.image(BAKED.key, BAKED.file);
}
// 구운 그림을 쓸 수 있으면 그 이미지, 아니면 null(크기가 맵과 다르면 쓰지 않음)
function bakedImage(scene) {
  if (!BAKE_ON || !scene.textures.exists(BAKED.key)) return null;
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
export function campusV2OverviewCanvas() {
  return canvasFrom(paintOverview(), GRID_W, GRID_H);
}
