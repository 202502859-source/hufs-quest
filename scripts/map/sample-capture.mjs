// 새 그림체(B방식) 구역을 브라우저 없이 PNG로 뽑아 기존 그림과 비교합니다(게임 카메라와 같은 3배, 흐려지지 않는 확대).
// 사용: node scripts/map/sample-capture.mjs [저장 폴더] [구역 id ...]   (기본 폴더 .local/captures, 구역을 안 적으면 전부)
//  - 구역 sample : map-b-sample-before.png / map-b-sample-after.png + map-b-library-closeup.png(도서관 + 주변 10m)
//  - 그 밖의 구역 : map-b-zone-<id>-before.png / map-b-zone-<id>-after.png (구역 다각형을 감싸는 같은 범위)
//  - 건물 id를 적으면(예: main) map-b-building-<id>.png (건물 + 주변 10m, 새 그림체)
import { BUILDINGS, PX_PER_M, WORLD_H, WORLD_W, toWorld } from "../../src/data/campusV2.js";
import { MAP_B_ZONES_M } from "../../src/data/campusV2Data.js";
import { paintRegion } from "../../src/gfx/campusV2Paint.js";
import { paintRegionBFull as paintRegionB } from "../../src/gfx/campusV2PaintB.js"; // 탑(별도 이미지)까지 얹은 그림
import { savePng, scaleNearest } from "./png.mjs";

const dir = process.argv[2] ?? ".local/captures";
const wanted = process.argv.slice(3);
const ZOOM = 3; // src/ui/firstScreen.js CAMERA_ZOOM
const PAD = 24;
const clamp = ({ x, y, w, h }) => {
  const x0 = Math.max(0, x), y0 = Math.max(0, y);
  return { x: x0, y: y0, w: Math.min(WORLD_W, x + w) - x0, h: Math.min(WORLD_H, y + h) - y0 };
};
const shot = (name, paint, box, zoom = ZOOM) => {
  const { x, y, w, h } = clamp(box);
  savePng(`${dir}/${name}`, scaleNearest(paint(x, y, w, h), w, h, zoom), w * zoom, h * zoom);
  console.log(`저장: ${dir}/${name} (${w * zoom}×${h * zoom}px, 맵 ${w}×${h}px의 ${zoom}배)`);
};
const buildingBox = (id) => {
  const b = BUILDINGS.find((q) => q.id === id).box;
  const M = 10 * PX_PER_M;
  return { x: Math.floor(b.x0) - M, y: Math.floor(b.y0) - M, w: Math.ceil(b.x1 - b.x0) + M * 2, h: Math.ceil(b.y1 - b.y0) + M * 2 };
};

for (const zone of MAP_B_ZONES_M) {
  if (wanted.length && !wanted.includes(zone.id)) continue;
  // 맵 전체를 덮는 구역은 캠퍼스 전체 그림으로(2배)
  const pts = zone.polys.flat().map(toWorld);
  const x0 = Math.floor(Math.min(...pts.map((p) => p[0]))) - PAD, y0 = Math.floor(Math.min(...pts.map((p) => p[1]))) - PAD;
  const box = { x: x0, y: y0, w: Math.ceil(Math.max(...pts.map((p) => p[0]))) + PAD - x0, h: Math.ceil(Math.max(...pts.map((p) => p[1]))) + PAD - y0 };
  const whole = clamp(box).w >= WORLD_W - 4;
  const name = zone.id === "sample" ? "map-b-sample" : `map-b-zone-${zone.id}`;
  shot(`${name}-before.png`, paintRegion, box, whole ? 2 : ZOOM);
  shot(`${name}-after.png`, paintRegionB, box, whole ? 2 : ZOOM);
  if (zone.id === "sample") shot("map-b-library-closeup.png", paintRegionB, buildingBox("library"));
}
for (const id of wanted.filter((w) => BUILDINGS.some((b) => b.id === w))) shot(`map-b-building-${id}.png`, paintRegionB, buildingBox(id));
