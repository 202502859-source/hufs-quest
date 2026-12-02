// 지형 높이 대조 그림: 지금 맵 전체 텍스처 위에 높이 경계선(파랑) · 경사로(빨강 점선) · 계단과 스탠드(빨강 실선) · 번호를 겹쳐 PNG로 저장합니다.
// 종헌이 표시한 항공사진(.local/campus-ref/, 보기 전용 · 커밋 안 함)과 눈으로 나란히 비교하는 용도입니다.
// 사용: node scripts/map/elevation-overlay.mjs [저장 경로]   (기본 .local/captures/map-elevation-overlay.png)
import { WORLD_H, WORLD_W, toWorld } from "../../src/data/campusV2.js";
import { ELEVATION_LINE_M, MAP_B_SAMPLE_M, STAIR_ZONES_M } from "../../src/data/campusV2Data.js";
import { paintRegion } from "../../src/gfx/campusV2Paint.js";
import { savePng } from "./png.mjs";

const out = process.argv[2] ?? ".local/captures/map-elevation-overlay.png";
const rgba = paintRegion(0, 0, WORLD_W, WORLD_H);

const dot = (x, y, c, r = 1) => {
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const px = Math.round(x) + dx, py = Math.round(y) + dy;
      if (px < 0 || py < 0 || px >= WORLD_W || py >= WORLD_H) continue;
      rgba.set(c, (py * WORLD_W + px) * 4);
    }
  }
};
function line([x0, y0], [x1, y1], c, r = 1, dash = 0) {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
  for (let i = 0; i <= n; i++) {
    if (dash && Math.floor(i / dash) % 2) continue;
    dot(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, c, r);
  }
}
// 3×5 숫자(1~7)
const DIGITS = { 1: "010110010010111", 2: "111001111100111", 3: "111001111001111", 4: "101101111001001", 5: "111100111001111", 6: "111100111101111", 7: "111001010010010" };
function digit(n, cx, cy, c, k = 4) {
  const bits = DIGITS[n];
  for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) if (bits[j * 3 + i] === "1") for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) dot(cx - 1.5 * k + i * k + a, cy - 2.5 * k + j * k + b, c, 0);
}

const BLUE = [20, 90, 255, 255], BLUE_SKIP = [150, 200, 255, 255], RED = [235, 30, 30, 255], WHITE = [255, 255, 255, 255], BLACK = [0, 0, 0, 255];

// 표본 구역(검은 점선)
const { e0, e1, n0, n1 } = MAP_B_SAMPLE_M;
const box = [[e0, n1], [e1, n1], [e1, n0], [e0, n0]].map(toWorld);
box.forEach((p, i) => line(p, box[(i + 1) % 4], BLACK, 0, 6));

// 계단 구역
for (const z of STAIR_ZONES_M) {
  const pts = z.poly.map(toWorld);
  // 경사로(ramp)는 점선, 계단 · 스탠드는 실선
  pts.forEach((p, i) => line(p, pts[(i + 1) % pts.length], RED, 1, z.kind === "ramp" ? 5 : 0));
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  // 번호는 구역 옆(화면 오른쪽 아래)에 흰 바탕으로
  const tx = cx + 34, ty = cy + 22;
  for (let dy = -13; dy <= 13; dy++) for (let dx = -10; dx <= 10; dx++) dot(tx + dx, ty + dy, WHITE, 0);
  digit(z.no, tx, ty, RED);
  line([cx, cy], [tx - 10, ty - 13], RED, 0);
}

// 높이 경계선(턱을 그리지 않는 구간은 옅은 파랑 점선)
const skip = (i) => ELEVATION_LINE_M.noLedge.some((s) => i >= s.from && i < s.to);
const lp = ELEVATION_LINE_M.points.map(toWorld);
for (let i = 0; i + 1 < lp.length; i++) line(lp[i], lp[i + 1], skip(i) ? BLUE_SKIP : BLUE, 1, skip(i) ? 4 : 0);

savePng(out, rgba, WORLD_W, WORLD_H);
console.log(`저장: ${out} (${WORLD_W}×${WORLD_H}px, 화면 위 = 실제 서쪽 · 오른쪽 = 실제 북쪽)`);
