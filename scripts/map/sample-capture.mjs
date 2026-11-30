// 새 그림체(B방식) 표본 구역을 브라우저 없이 PNG로 뽑아 기존 그림과 비교합니다(게임 카메라와 같은 3배, 흐려지지 않는 확대).
// 사용: node scripts/map/sample-capture.mjs [저장 폴더]   (기본 .local/captures)
//  - map-b-sample-before.png / map-b-sample-after.png : 표본 구역을 감싸는 같은 범위
//  - map-b-sample-edge.png : 표본 구역과 기존 그림이 만나는 가장자리(북동쪽 모서리 · 진입로 쪽)
//  - map-b-library-closeup.png : 도서관 + 주변 10m(대표 사진과 나란히 놓고 볼 확대 그림)
import { BUILDINGS, PX_PER_M, toWorld } from "../../src/data/campusV2.js";
import { MAP_B_SAMPLE_M } from "../../src/data/campusV2Data.js";
import { paintRegion } from "../../src/gfx/campusV2Paint.js";
import { paintRegionB, sampleLayer } from "../../src/gfx/campusV2PaintB.js";
import { savePng, scaleNearest } from "./png.mjs";

const dir = process.argv[2] ?? ".local/captures";
const ZOOM = 3; // src/ui/firstScreen.js CAMERA_ZOOM
const L = sampleLayer();
const PAD = 24;
const box = { x: L.x0 - PAD, y: L.y0 - PAD, w: L.w + PAD * 2, h: L.h + PAD * 2 };
const shot = (name, paint, { x, y, w, h }, zoom = ZOOM) => {
  savePng(`${dir}/${name}`, scaleNearest(paint(x, y, w, h), w, h, zoom), w * zoom, h * zoom);
  console.log(`저장: ${dir}/${name} (${w * zoom}×${h * zoom}px, 맵 ${w}×${h}px의 ${zoom}배)`);
};
shot("map-b-sample-before.png", paintRegion, box);
shot("map-b-sample-after.png", paintRegionB, box);
// 가장자리: 표본 구역 북동쪽 모서리(E 58, N -64) 둘레 — 큰길 · 진입로 · 숲이 기존 그림과 만나는 곳
const { e1, n1 } = MAP_B_SAMPLE_M;
const [cx, cy] = toWorld([e1 - 22, n1 - 8]).map(Math.round);
shot("map-b-sample-edge.png", paintRegionB, { x: cx - 160, y: cy - 110, w: 320, h: 220 });
// 도서관 + 주변 10m
const lib = BUILDINGS.find((b) => b.id === "library").box;
const M = 10 * PX_PER_M;
shot("map-b-library-closeup.png", paintRegionB, { x: Math.floor(lib.x0) - M, y: Math.floor(lib.y0) - M, w: Math.ceil(lib.x1 - lib.x0) + M * 2, h: Math.ceil(lib.y1 - lib.y0) + M * 2 });
