// 새 그림체(B방식, ?mapStyle=b) 캠퍼스 맵 전체를 PNG 한 장으로 미리 굽습니다. 기준: docs/GRAPHICS.md 14-6.
// 브라우저에서 맵을 그리면 느린 휴대폰에서 몇 초가 걸려서, 배포할 때(npm run build의 prebuild) 한 번 그려 두고 게임은 그림 파일만 불러옵니다.
// 사용: npm run bake:map   (또는 node scripts/map/bake-campus-b.mjs [저장할 경로]). 빌드 때는 package.json의 prebuild가 writeBake()를 부릅니다.
// 배포(Vercel)에는 scripts 폴더 중 이 파일과 png.mjs만 올라갑니다(.vercelignore).
// 결과: public/maps/campus-b.png (.gitignore — 커밋하지 않고 빌드 때마다 새로 만듭니다)
// 그리는 코드는 브라우저와 같은 src/gfx/campusV2PaintB.js paintRegionB 그대로입니다(tests/campusBake.test.js가 픽셀이 같은지 확인).
import { fileURLToPath } from "node:url";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { WORLD_H, WORLD_W } from "../../src/data/campusV2.js";
import { paintRegionB, releaseLayer, sampleLayer } from "../../src/gfx/campusV2PaintB.js";
import { encodePng } from "./png.mjs";

export const BAKED_PATH = "public/maps/campus-b.png";
// 바닥과 따로 올리는 그림(본관 탑)은 같은 폴더에 campus-b-<key>.png로 저장합니다(투명 배경)
export const overlayPath = (key) => `public/maps/campus-b-${key}.png`;

// 맵 전체(1640×1532)를 그려 PNG 바이트로 돌려줍니다.
export function bakeCampusB() {
  const rgba = paintRegionB(0, 0, WORLD_W, WORLD_H);
  const overlays = sampleLayer().overlays.map((o) => ({ key: o.key, w: o.w, h: o.h, rgba: o.rgba, png: encodePng(o.rgba, o.w, o.h) }));
  releaseLayer();
  return { png: encodePng(rgba, WORLD_W, WORLD_H), rgba, w: WORLD_W, h: WORLD_H, overlays };
}

// 그려서 파일로 저장합니다. 빌드(prebuild)는 이 함수를 부르고, 실패하면 경고만 내고 넘어갑니다(package.json) —
// 구운 그림이 없으면 게임이 브라우저에서 그리므로(campusV2Texture.js) 배포를 막지 않습니다.
export function writeBake(path = BAKED_PATH) {
  const out = resolve(path);
  const t0 = performance.now();
  const { png, w, h, overlays } = bakeCampusB();
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, png);
  for (const o of overlays) {
    const file = path === BAKED_PATH ? resolve(overlayPath(o.key)) : out.replace(/\.png$/, `-${o.key}.png`);
    writeFileSync(file, o.png);
    console.log(`[bake] 별도 이미지 ${o.key} ${o.w}×${o.h}px → ${file} (${Math.round(o.png.length / 1024)}KB)`);
  }
  console.log(`[bake] 새 그림체 맵 ${w}×${h}px → ${out} (${Math.round(png.length / 1024)}KB, ${Math.round(performance.now() - t0)}ms)`);
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) writeBake(process.argv[2] ?? BAKED_PATH);
