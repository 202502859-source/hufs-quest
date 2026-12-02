// 12/3 캠퍼스 시야 맞추기(PM 결정: 이종헌): 화면 크기마다 카메라 배율을 정해 지도가 PC 전체 화면만큼(640 × 342 월드 px) 보이게 하고,
// 지도 위 글자는 k = 3 ÷ 배율만큼 키워 화면에서 지금 크기로, 캐릭터 · 부스 그림은 SPRITE_GROW만큼 키웁니다(src/ui/firstScreen.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CAMERA_VIEW,
  CAMERA_ZOOM,
  CAMERA_ZOOM_MIN,
  CAMERA_ZOOM_STEP,
  NAME_TAG_GROW,
  SPRITE_GROW,
  TAG_GAP_PX,
  campusView,
  campusZoom,
  cameraOffsetX,
  firstCamera,
  gateThings,
  nameTagRects,
  padLayout,
  readViewOptions,
  rectGap,
  signThings,
  spriteScaleOf,
  textScaleOf,
  toScreen,
  underPad,
} from "../src/ui/firstScreen.js";
import { OPEN_SPACES, SPAWN, gateRects, pointInPolygon } from "../src/data/campusV2.js";
import { placeOpenLabel } from "../src/data/buildingLabels.js";
import { WORLD } from "../src/data/world.js";
import { FEET } from "../src/data/campusV2.js";
import { SIGN_FOOT } from "../src/data/stampRallySpots.js";
import { V2_DEFAULT_SCALE, bodyWorldRect, playerLayout } from "../src/gfx/playerSprite.js";

const near = (a, b, eps = 1e-3) => Math.abs(a - b) < eps;

// 확인한 화면: 게임 크기는 src/viewport.js가 정하는 값(PC는 pcViewportSize — tests/viewport.test.js, 휴대폰 가로는 높이 540)
const SCREENS = [
  { name: "PC 1440×770(배율 200%, 종헌 전체 화면)", game: { width: 1920, height: 1027 }, zoom: 3 },
  { name: "PC 1920×1080(100%)", game: { width: 1920, height: 1080 }, zoom: 3 },
  { name: "PC 1366×768(100%)", game: { width: 1366, height: 768 }, zoom: 1366 / 640 },
  { name: "PC 반쪽 720×770(200%)", game: { width: 960, height: 720 }, zoom: 1.5 },
  { name: "휴대폰 가로 844×390", game: { width: Math.round(540 * (844 / 390)), height: 540 }, zoom: 540 / 342 },
  { name: "휴대폰 가로 748×300(21:9로 잘림)", game: { width: Math.round(540 * (21 / 9)), height: 540 }, zoom: 540 / 342 },
];

test("카메라 배율 = min(게임 높이 ÷ 342, 게임 폭 ÷ 640)을 1.5~3 사이로: PC 전체 화면은 3 그대로, 휴대폰 가로는 약 1.58", () => {
  assert.deepEqual(CAMERA_VIEW, { w: 640, h: 342 });
  assert.equal(CAMERA_ZOOM, 3);
  assert.equal(CAMERA_ZOOM_MIN, 1.5);
  assert.equal(CAMERA_ZOOM_STEP, 0, "기본은 내림 없음(?zoomStep으로 비교)");
  for (const sc of SCREENS) {
    const { width: W, height: H } = sc.game;
    const zoom = campusZoom(W, H);
    assert.ok(near(zoom, sc.zoom), `${sc.name}: 게임 ${W}×${H} 배율 ${zoom}(기대 ${sc.zoom})`);
    // 1.5~3 안이면 보이는 지도는 640×342 이상(한쪽은 딱 맞음)
    if (zoom > CAMERA_ZOOM_MIN && zoom < CAMERA_ZOOM) {
      assert.ok(W / zoom >= CAMERA_VIEW.w - 1e-6 && H / zoom >= CAMERA_VIEW.h - 1e-6, `${sc.name}: 보이는 지도 ${W / zoom}×${H / zoom}`);
      assert.ok(near(W / zoom, CAMERA_VIEW.w) || near(H / zoom, CAMERA_VIEW.h), `${sc.name}: 한쪽이 640 또는 342에 맞지 않음`);
    }
  }
  assert.equal(campusZoom(3840, 2160), 3, "아주 큰 화면도 3보다 크게 하지 않음");
  assert.equal(campusZoom(700, 300), 1.5, "아주 작은 화면도 1.5보다 작게 하지 않음");
  assert.equal(campusZoom(1169, 540, 0.25), 1.5, "?zoomStep=0.25면 0.25 단위로 내림");
});

test("보정 비율 k = 3 ÷ 배율: PC 전체 화면은 글자 · 그림 · 이름표 모두 1(지금 모습 그대로), 휴대폰은 약 1.9", () => {
  const full = campusView(1920, 1027);
  assert.deepEqual(full, { zoom: 3, k: 1, sprite: 1, tag: 1 });
  const phone = campusView(1169, 540);
  assert.ok(near(phone.k, 1.9), `휴대폰 k ${phone.k}`);
  assert.ok(near(textScaleOf(phone.zoom) * phone.zoom, CAMERA_ZOOM), "글자 k배 × 배율 = 3(화면에서 지금 크기)");
  // 그림 배율 세 가지(비교용): 0 = 그대로, 0.5 = 절반만, 1 = k
  assert.deepEqual([0, 0.5, 1].map((g) => Math.round(spriteScaleOf(phone.zoom, g) * 100) / 100), [1, 1.45, 1.9]);
  assert.ok(near(phone.sprite, spriteScaleOf(phone.zoom, SPRITE_GROW)));
  assert.ok(near(phone.tag, spriteScaleOf(phone.zoom, NAME_TAG_GROW)));
  assert.ok(SPRITE_GROW >= 0 && SPRITE_GROW <= 1 && NAME_TAG_GROW >= 0 && NAME_TAG_GROW <= 1);
  // 12/3 PM 확정(이종헌): 캐릭터 · 부스 그림 0.5, 건물 · 광장 이름표 0.5, 배율 반올림 없음
  assert.equal(SPRITE_GROW, 0.5);
  assert.equal(NAME_TAG_GROW, 0.5);
  assert.ok(near(phone.tag, 1.45), `휴대폰 이름표 배율 ${phone.tag}`);
});

test("주소로 비교: ?spriteGrow · ?tagGrow · ?zoomStep은 0~1로 자르고, 없거나 숫자가 아니면 상수", () => {
  assert.deepEqual(readViewOptions(""), { grow: SPRITE_GROW, step: CAMERA_ZOOM_STEP, tagGrow: NAME_TAG_GROW });
  assert.deepEqual(readViewOptions("?spriteGrow=0.5&tagGrow=0&zoomStep=0.25"), { grow: 0.5, step: 0.25, tagGrow: 0 });
  assert.deepEqual(readViewOptions("?spriteGrow=7&tagGrow=-1"), { grow: 1, step: CAMERA_ZOOM_STEP, tagGrow: 0 });
  assert.deepEqual(readViewOptions("?spriteGrow=abc&tagGrow="), { grow: SPRITE_GROW, step: CAMERA_ZOOM_STEP, tagGrow: NAME_TAG_GROW });
});

test("캐릭터 그림을 키워도 발 상자(월드 10×7)는 그대로: 물리 몸통 · 충돌 · 이동은 바뀌지 않음", () => {
  for (const grow of [1, 1.45, 1.9, 2]) {
    const r = bodyWorldRect(playerLayout("v2", V2_DEFAULT_SCALE * grow));
    for (const key of ["left", "right", "top", "bottom"]) assert.ok(near(r[key], FEET[key]), `그림 ${grow}배: 발 상자 ${key} ${r[key]}`);
  }
});

test("첫 화면 계산도 같은 배율: toScreen은 카메라 배율로, 정문 그림은 그대로 · 이름표만 커지고, 팻말은 기둥 밑동 기준으로 커짐", () => {
  const cam = firstCamera({ W: 1169, H: 540 });
  assert.ok(near(cam.zoom, 540 / 342) && near(cam.w, 1169 / cam.zoom) && near(cam.h, 540 / cam.zoom));
  const r = { x: cam.x + 10, y: cam.y + 20, w: 4, h: 5 };
  const s = toScreen(r, cam);
  assert.ok(near(s.x, 10 * cam.zoom) && near(s.y, 20 * cam.zoom) && near(s.w, 4 * cam.zoom) && near(s.h, 5 * cam.zoom));
  const [one, two] = [gateThings(1), gateThings(2)];
  const gates = gateRects().length;
  assert.deepEqual(two.slice(0, gates), one.slice(0, gates), "정문 기둥 · 현수막 그림은 그대로");
  for (let i = gates; i < one.length; i++) {
    assert.ok(near(two[i].w, one[i].w * 2) && near(two[i].h, one[i].h * 2), `${one[i].name}: 이름표 2배`);
  }
  const [a, b] = [signThings(1), signThings(1.9)];
  assert.ok(near(a.art.y + a.art.h, a.spot.y + SIGN_FOOT) && near(b.art.y + b.art.h, b.spot.y + SIGN_FOOT), "팻말 아래 끝(기둥 밑동)은 그대로");
  assert.ok(near(b.art.h, a.art.h * 1.9) && near(b.art.w, a.art.w * 1.9), "팻말 그림 칸 1.9배");
});

test("CampusScene: 배율 3 고정 대신 지금 배율(applyView), 창 크기가 바뀌면 다시 계산, 지도 위 글자 resolution은 3 이상", () => {
  const scene = readFileSync(new URL("../src/scenes/CampusScene.js", import.meta.url), "utf8");
  assert.doesNotMatch(scene, /setZoom\(CAMERA_ZOOM\)/);
  assert.doesNotMatch(scene, /offset \/ CAMERA_ZOOM/);
  assert.match(scene, /camera\.setZoom\(next\.zoom\)/);
  assert.match(scene, /setFollowOffset\(-offset \/ next\.zoom, 0\)/);
  assert.match(scene, /this\.scale\.on\("resize", reapply\)/);
  assert.match(scene, /const reapply = \(\) => this\.applyView\(\)/);
  for (const m of scene.matchAll(/resolution: (\w+)/g)) assert.equal(m[1], "CAMERA_ZOOM", "지도 위 글자 resolution");
  assert.match(scene, /new GuidePrompt\(this, CAMERA_ZOOM\)\.setScale\(this\.view\.k\)/);
  const tutorial = readFileSync(new URL("../src/scenes/TutorialScene.js", import.meta.url), "utf8");
  assert.match(tutorial, /campus\.view\?\.sprite \?\? 1\) \* cam\.zoom\) \/ CAMERA_ZOOM/, "튜토리얼 캐릭터 강조 칸도 그림 배율 · 카메라 배율에 맞춤");
});

// ── 12/3 겹침 고치기(PM 결정: 이종헌): 휴대폰 844×390 · 748×300, PC 반쪽 창 720×770, 1366×768, 한/영 모두 ──
// 이름표 크기는 글자 수 어림(estimateLabelSize, 실제보다 조금 큼), 팻말 칸은 넉넉한 어림(signArtRect, 실제 그림보다 큼)입니다.
// 실제 화면(헤드리스 Edge)에서 잰 사각형도 같은 결과였습니다(PR 본문).
const OVERLAP_SCREENS = [
  { name: "휴대폰 가로 844×390", W: Math.round(540 * (844 / 390)), H: 540, touch: true, displayScale: 844 / Math.round(540 * (844 / 390)) },
  { name: "휴대폰 가로 748×300(21:9로 잘림)", W: Math.round(540 * (21 / 9)), H: 540, touch: true, displayScale: 300 / 540 },
  { name: "PC 반쪽 창 720×770(200%)", W: 960, H: 720, touch: false, displayScale: 0.75 },
  { name: "PC 1366×768(100%)", W: 1366, H: 768, touch: false, displayScale: 1 },
];
const LANGS = ["ko", "en"];
const onScreen = (r, sc) => r.x + r.w > 0 && r.y + r.h > 0 && r.x < sc.W && r.y < sc.H;
const camOf = (sc, at = SPAWN) => firstCamera({ W: sc.W, H: sc.H, offset: cameraOffsetX(sc), at });

test("첫 화면 겹침: '정문 & 진입광장' 이름표가 사이버관 팻말에 안 가리고, '사이버관' · '정문 안내실' 이름표 · 정문 그림과 화면에서 4px 이상 떨어짐(한/영)", () => {
  assert.ok(TAG_GAP_PX >= 4, "이름표 여유는 4px 이상");
  const plazaSpace = OPEN_SPACES.find((s) => s.id === "gate");
  for (const sc of OVERLAP_SCREENS) {
    const view = campusView(sc.W, sc.H);
    const cam = camOf(sc);
    const S = (r) => toScreen(r, cam);
    for (const lang of LANGS) {
      const who = `${sc.name} ${lang}`;
      const tags = nameTagRects(view, lang);
      const pick = (id) => S(tags.find((t) => t.id === id));
      const plaza = pick("gate");
      const sign = S(signThings(view.k).art);
      assert.ok(rectGap(plaza, sign) >= 0, `${who}: 사이버관 팻말이 '정문 & 진입광장' 이름표를 가림(${rectGap(plaza, sign).toFixed(1)}px)`);
      assert.ok(rectGap(plaza, pick("cyber")) >= 4, `${who}: '사이버관'과 '정문 & 진입광장' 이름표가 붙음(${rectGap(plaza, pick("cyber")).toFixed(1)}px)`);
      assert.ok(rectGap(plaza, pick("gatehouse")) >= 4, `${who}: '정문 안내실'과 '정문 & 진입광장' 이름표가 붙음(${rectGap(plaza, pick("gatehouse")).toFixed(1)}px)`);
      for (const g of gateRects()) assert.ok(rectGap(plaza, S(g)) >= 4, `${who}: 정문 그림이 '정문 & 진입광장' 이름표를 가림`);
      // 화면 안의 다른 이름표와도 4px 이상
      for (const t of tags.filter((x) => x.id !== "gate").map(S).filter((r) => onScreen(r, sc))) {
        assert.ok(rectGap(plaza, t) >= 4, `${who}: '정문 & 진입광장'과 '${t.name}' 이름표가 붙음(${rectGap(plaza, t).toFixed(1)}px)`);
      }
      // 옮겨도 광장 안 · 첫 화면 안
      const c = tags.find((t) => t.id === "gate");
      assert.ok(plazaSpace.areaPolys.some((p) => pointInPolygon([c.x + c.w / 2, c.y + c.h / 2], p)), `${who}: 이름표 가운데가 광장 밖`);
      assert.ok(plaza.x >= 0 && plaza.y >= 0 && plaza.x + plaza.w <= sc.W && plaza.y + plaza.h <= sc.H, `${who}: 이름표가 첫 화면 밖`);
    }
  }
});

test("PC 전체 화면(배율 3)은 '정문 & 진입광장' 이름표가 기본 자리 그대로(지금 모습 유지)", () => {
  const base = OPEN_SPACES.find((s) => s.id === "gate").tag;
  for (const [W, H] of [[1920, 1027], [1920, 1080]]) {
    for (const lang of LANGS) {
      const t = nameTagRects(campusView(W, H), lang).find((x) => x.id === "gate");
      assert.ok(near(t.x + t.w / 2, base.x) && near(t.y + t.h / 2, base.y), `${W}×${H} ${lang}: 기본 자리에서 옮겨짐`);
    }
  }
});

test("휴대폰 방향키: 방향키 자리에 걸치는 이름표는 숨겨, 보이는 이름표는 방향키와 4px 이상(첫 화면 · 도서관 부스 앞 — 도서관 앞에서는 '교수연구동'이 걸쳐 숨김)", () => {
  const library = WORLD.buildings.find((b) => b.id === "library").booth;
  const spots = [
    { name: "첫 화면", at: SPAWN },
    { name: "도서관 부스 앞", at: { x: library.x, y: library.y + 24 } },
  ];
  for (const sc of OVERLAP_SCREENS) {
    const view = campusView(sc.W, sc.H);
    const pad = padLayout(sc)?.pad ?? null;
    assert.equal(Boolean(pad), sc.touch, `${sc.name}: 방향키는 터치 화면에만`);
    for (const lang of LANGS) {
      for (const spot of spots) {
        const cam = camOf(sc, spot.at);
        const shown = nameTagRects(view, lang)
          .map((r) => toScreen(r, cam))
          .filter((r) => onScreen(r, sc));
        const hidden = shown.filter((r) => underPad(r, pad)).map((r) => r.id);
        for (const r of shown.filter((x) => !hidden.includes(x.id))) {
          if (pad) assert.ok(rectGap(r, pad) >= 4, `${sc.name} ${lang} ${spot.name}: '${r.name}' 이름표가 방향키에 걸침`);
        }
        if (pad && spot.name === "도서관 부스 앞") assert.ok(hidden.includes("faculty"), `${sc.name} ${lang}: 도서관 앞에서 '교수연구동' 이름표가 방향키 밑에 보임`);
        if (!pad) assert.deepEqual(hidden, [], "PC는 숨기는 이름표 없음");
      }
    }
  }
  // CampusScene이 매 프레임 같은 판정(underPad)으로 HUD 방향키 자리(padRect)에 걸치는 이름표를 숨김
  const scene = readFileSync(new URL("../src/scenes/CampusScene.js", import.meta.url), "utf8");
  assert.match(scene, /update\(time, delta\) \{\s*this\.updateDestinationArrow\(time\);\s*this\.hideTagsUnderPad\(\);/);
  assert.match(scene, /const pad = hud\?\.pad \? hud\.padRect : null;/);
  assert.match(scene, /underPad\(\{ x: \(box\.x0 - x\) \* z, y: \(box\.y0 - y\) \* z,/);
});

test("열린 공간 이름표 자리(placeOpenLabel): 비어 있으면 그대로, 막히면 가장 가까운 빈자리, 공간 밖으로는 안 옮김", () => {
  const size = { w: 20, h: 10 };
  assert.deepEqual(placeOpenLabel({ x: 100, y: 100 }, size, [{ x0: 200, y0: 200, x1: 210, y1: 210 }], { gap: 2 }), { x: 100, y: 100 });
  // 왼쪽 칸(x 80~95)에 겹침 → 오른쪽으로 gap(2)만큼 떨어질 때까지(x0 = 97 → 가운데 107)
  const block = [{ x0: 80, y0: 90, x1: 95, y1: 110 }];
  assert.deepEqual(placeOpenLabel({ x: 100, y: 100 }, size, block, { gap: 2 }), { x: 107, y: 100 });
  // 칸마다 gap(팻말 · 부스 칸은 0)
  assert.deepEqual(placeOpenLabel({ x: 100, y: 100 }, size, [{ ...block[0], gap: 0 }], { gap: 2 }), { x: 105, y: 100 });
  // 공간(다각형) 밖이면 쓰지 않음: 오른쪽이 막힌 공간이면 다른 빈자리(아래)로
  const room = [[[60, 60], [106, 60], [106, 140], [60, 140]]];
  const at = placeOpenLabel({ x: 100, y: 100 }, size, block, { gap: 2, inside: room });
  assert.ok(at.x <= 106 && pointInPolygon([at.x, at.y], room[0]), `공간 밖으로 옮김 ${JSON.stringify(at)}`);
  assert.ok(!block.some((r) => at.x - 12 < r.x1 && r.x0 < at.x + 12 && at.y - 7 < r.y1 && r.y0 < at.y + 7), "옮긴 자리도 막힌 칸과 겹침");
  // 숫자 하나로 부르던 gateThings(이름표 배율)도 그대로: 이름표 크기만 바뀜
  assert.equal(gateThings(1).length, gateThings(campusView(1920, 1027)).length);
});

test("CampusScene: 열린 공간 이름표는 placeOpenLabel(화면 TAG_GAP_PX 여유, 그 공간 안), 팻말 · 부스 그림 칸은 gap 0, 건물 이름표를 먼저 놓음", () => {
  const scene = readFileSync(new URL("../src/scenes/CampusScene.js", import.meta.url), "utf8");
  assert.match(scene, /placeOpenLabel\(base, \{ w: tag\.width \* k, h: tag\.height \* k \}, this\.openTagAvoid\(\), \{ gap: TAG_GAP_PX \/ this\.view\.zoom, inside: place\.areaPolys \}\)/);
  assert.match(scene, /\.\.\.this\.rallyArtRects\(\)\.map\(\(r\) => \(\{ \.\.\.r, gap: 0 \}\)\)/);
  assert.match(scene, /this\.nameTags = \[\.\.\.WORLD\.buildings, \.\.\.WORLD\.openSpaces\]/, "건물 이름표가 목록 앞(먼저 놓임)");
  assert.match(scene, /rallyArtRectsOf\(this\.view\)/, "피할 팻말 · 부스 칸은 테스트와 같은 계산(firstScreen.js)");
});
