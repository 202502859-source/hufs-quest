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

test("첫 화면 겹침: '정문' 이름표가 사이버관 팻말에 안 가리고, '사이버관' · '정문 안내실' 이름표 · 정문 그림과 화면에서 4px 이상 떨어짐(한/영)", () => {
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
      assert.ok(rectGap(plaza, sign) >= 0, `${who}: 사이버관 팻말이 '정문' 이름표를 가림(${rectGap(plaza, sign).toFixed(1)}px)`);
      assert.ok(rectGap(plaza, pick("cyber")) >= 4, `${who}: '사이버관'과 '정문' 이름표가 붙음(${rectGap(plaza, pick("cyber")).toFixed(1)}px)`);
      assert.ok(rectGap(plaza, pick("gatehouse")) >= 4, `${who}: '정문 안내실'과 '정문' 이름표가 붙음(${rectGap(plaza, pick("gatehouse")).toFixed(1)}px)`);
      for (const g of gateRects()) assert.ok(rectGap(plaza, S(g)) >= 4, `${who}: 정문 그림이 '정문' 이름표를 가림`);
      // 화면 안의 다른 이름표와도 4px 이상
      for (const t of tags.filter((x) => x.id !== "gate").map(S).filter((r) => onScreen(r, sc))) {
        assert.ok(rectGap(plaza, t) >= 4, `${who}: '정문'과 '${t.name}' 이름표가 붙음(${rectGap(plaza, t).toFixed(1)}px)`);
      }
      // 옮겨도 광장 안(또는 12/3 PM: 광장 위쪽에 자리가 없으면 정문 아래 진입로 — tagFallback 근처) · 첫 화면 안
      const c = tags.find((t) => t.id === "gate");
      const center = [c.x + c.w / 2, c.y + c.h / 2];
      const fb = plazaSpace.tagFallback;
      const ok = plazaSpace.areaPolys.some((p) => pointInPolygon(center, p)) || Math.hypot(center[0] - fb.x, center[1] - fb.y) <= FALLBACK_REACH * Math.SQRT2;
      assert.ok(ok, `${who}: 이름표 가운데가 광장 밖이고 정문 아래 진입로도 아님`);
      assert.ok(plaza.x >= 0 && plaza.y >= 0 && plaza.x + plaza.w <= sc.W && plaza.y + plaza.h <= sc.H, `${who}: 이름표가 첫 화면 밖`);
    }
  }
});

// 12/3 PM: 영어 'Main Gate'는 정문 광장 가로등을 피해 옮겨질 수 있어 한국어만 봅니다(영어는 아래 '정문 이름표 겹침' 테스트).
test("PC 전체 화면(배율 3)은 한국어 '정문' 이름표가 기본 자리 그대로(지금 모습 유지)", () => {
  const base = OPEN_SPACES.find((s) => s.id === "gate").tag;
  for (const [W, H] of [[1920, 1027], [1920, 1080]]) {
    const t = nameTagRects(campusView(W, H), "ko").find((x) => x.id === "gate");
    assert.ok(near(t.x + t.w / 2, base.x) && near(t.y + t.h / 2, base.y), `${W}×${H} ko: 기본 자리에서 옮겨짐`);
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

test("CampusScene: 열린 공간 이름표는 placeOpenLabel(화면 TAG_GAP_PX 여유, 그 공간 안, 없으면 두 번째 자리), 팻말 · 부스 그림 칸은 gap 0, 건물 이름표를 먼저 놓음", () => {
  const scene = readFileSync(new URL("../src/scenes/CampusScene.js", import.meta.url), "utf8");
  assert.match(scene, /placeOpenLabel\(base, \{ w: tag\.width \* k, h: tag\.height \* k \}, this\.openTagAvoid\(\), \{ gap: TAG_GAP_PX \/ this\.view\.zoom, inside: place\.areaPolys, fallback: place\.tagFallback \}\)/);
  const first = readFileSync(new URL("../src/ui/firstScreen.js", import.meta.url), "utf8");
  assert.match(first, /placeOpenLabel\(s\.tag, size, blocks, \{ gap: TAG_GAP_PX \/ v\.zoom, inside: s\.areaPolys, fallback: s\.tagFallback \}\)/);
  assert.match(scene, /\.\.\.this\.rallyArtRects\(\)\.map\(\(r\) => \(\{ \.\.\.r, gap: 0 \}\)\)/);
  assert.match(scene, /this\.nameTags = \[\.\.\.WORLD\.buildings, \.\.\.WORLD\.openSpaces\]/, "건물 이름표가 목록 앞(먼저 놓임)");
  assert.match(scene, /rallyArtRectsOf\(this\.view\)/, "피할 팻말 · 부스 칸은 테스트와 같은 계산(firstScreen.js)");
});

// ── 12/3 정문 이름표(PM 결정: 이종헌): "정문 & 진입광장" → "정문" · "Main Gate", 광장 위쪽 긴 의자 그림을 가리지 않는 자리 ──
import { BENCH_SETS_PX, BENCH_SET_OPAQUE, GATE_LAMPS_PX, STATIC, benchSetRects, gateLampRects } from "../src/gfx/mapPropsB.js";
import { FALLBACK_REACH, OPEN_LABEL_REACH, ROOF_EDGE_TAGS, sitOnWallTop } from "../src/data/buildingLabels.js";
import { SPAWN_ART, spawnCharacterRect } from "../src/ui/firstScreen.js";
const box = (r) => ({ x: r.x0, y: r.y0, w: r.x1 - r.x0, h: r.y1 - r.y0 });
const PC_FULL = [
  { name: "PC 전체 화면 1440×770(200%)", W: 1920, H: 1027 },
  { name: "PC 1920×1080", W: 1920, H: 1080 },
];

test("정문 이름: 한국어 '정문' · 영어 'Main Gate'(캠퍼스 · 미니맵 · 전체 지도가 같은 이름 — 모두 buildingInfo.js에서)", () => {
  const gate = OPEN_SPACES.find((s) => s.id === "gate");
  assert.equal(gate.name, "정문");
  assert.equal(gate.nameEn, "Main Gate");
  const g = WORLD.openSpaces.find((s) => s.id === "gate");
  assert.deepEqual([g.name, g.nameEn], ["정문", "Main Gate"], "캠퍼스 이름표 · 미니맵 · 전체 지도는 WORLD.openSpaces 이름을 씀");
  for (const lang of LANGS) assert.equal(nameTagRects(1, lang).find((t) => t.id === "gate").name, lang === "en" ? "Main Gate" : "정문");
});

test("긴 의자 · 시작 캐릭터 칸: 의자는 그림(60×30)의 보이는 칸, 캐릭터는 발바닥 기준 그림 칸(그림 배율만큼 커짐)", () => {
  assert.deepEqual(BENCH_SET_OPAQUE, { x0: 4, y0: 6, x1: 57, y1: 22 });
  const [[bx, by]] = BENCH_SETS_PX;
  const { foot } = STATIC.benchSet;
  assert.deepEqual(benchSetRects(), [{ x0: bx - foot[0] + 4, y0: by - foot[1] + 6, x1: bx - foot[0] + 57, y1: by - foot[1] + 22 }]);
  assert.deepEqual(SPAWN_ART, { x0: 7, x1: 23, center: 16, above: 30, below: 2 });
  const one = spawnCharacterRect(1);
  assert.ok(near(one.x0, SPAWN.x - 6) && near(one.x1, SPAWN.x + 14 / 3) && near(one.y1 - one.y0, 32 * (2 / 3)), JSON.stringify(one));
  assert.ok(near(one.y0 + 30 * (2 / 3), SPAWN.y + FEET.bottom), "발바닥 = SPAWN.y + FEET.bottom");
  const big = spawnCharacterRect(1.5);
  assert.ok(near(big.y1 - big.y0, (one.y1 - one.y0) * 1.5) && near(big.x1 - big.x0, (one.x1 - one.x0) * 1.5), "그림 배율만큼 커짐");
});

// 12/3 PM 결정(이종헌): 정문 광장 가로등 2개도 피할 칸. 가로등은 바닥 그림에 구워져 있어 칸(GATE_LAMPS_PX)을 그림 화소와 대조합니다.
test("정문 광장 가로등 칸(GATE_LAMPS_PX): 새 그림체 바닥 그림의 가로등 화소(머리 · 기둥)와 같은 가로 · 위 끝, 아래는 그림자 2px까지", async () => {
  const { paintRegionB, releaseLayer, B_PALETTE } = await import("../src/gfx/campusV2PaintB.js");
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const colors = [hex(B_PALETTE.lampPole), hex(B_PALETTE.lampDark)];
  const x0 = 930, y0 = 1310, w = 170, h = 60; // 정문 광장 위쪽(광장 x 942~1090 · 위 끝 y 1332)
  try {
    const rgba = paintRegionB(x0, y0, w, h);
    const groups = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (!colors.some((c) => c.every((v, i) => rgba[o + i] === v))) continue;
      const [X, Y] = [x0 + x, y0 + y];
      let g = groups.find((g) => X >= g.x0 - 4 && X <= g.x1 + 4 && Y >= g.y0 - 4 && Y <= g.y1 + 4);
      if (!g) groups.push((g = { x0: X, x1: X, y0: Y, y1: Y }));
      Object.assign(g, { x0: Math.min(g.x0, X), x1: Math.max(g.x1, X), y0: Math.min(g.y0, Y), y1: Math.max(g.y1, Y) });
    }
    groups.sort((a, b) => a.x0 - b.x0);
    assert.equal(groups.length, 2, "정문 광장 위쪽 가로등은 서쪽 · 동쪽 2개: " + JSON.stringify(groups));
    assert.deepEqual(GATE_LAMPS_PX, groups.map((g) => ({ x0: g.x0, y0: g.y0, x1: g.x1 + 1, y1: g.y1 + 3 })));
    assert.deepEqual(gateLampRects(), GATE_LAMPS_PX);
  } finally {
    releaseLayer();
  }
});

test("정문 이름표 기본 자리(PC 전체 화면): 광장 안 왼쪽 위, 한국어는 자리 계산 없이 기본 자리 그대로", () => {
  const space = OPEN_SPACES.find((s) => s.id === "gate");
  const poly = space.areaPolys[0];
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  const mid = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  assert.ok(space.tag.x < mid.x && space.tag.y < mid.y, `기본 자리 (${space.tag.x.toFixed(1)}, ${space.tag.y.toFixed(1)})가 광장 왼쪽 위가 아님(가운데 ${mid.x.toFixed(1)}, ${mid.y.toFixed(1)})`);
  assert.ok(near(space.tag.x, 1000, 0.5) && near(space.tag.y, 1341, 0.5), "12/3 기본 자리 = 월드 (1000, 1341) — campusV2Data.js gate tagM [136.7, -103.2]");
  for (const sc of PC_FULL) {
    const view = campusView(sc.W, sc.H);
    assert.equal(view.zoom, 3);
    const t = nameTagRects(view, "ko").find((x) => x.id === "gate");
    assert.ok(near(t.x + t.w / 2, space.tag.x) && near(t.y + t.h / 2, space.tag.y), `${sc.name} ko: 기본 자리에서 옮겨짐`);
  }
  // 영어 'Main Gate'는 기본 자리가 왼쪽 가로등 머리에 붙어(12/3 측정 1.4px) 가로등을 피해 옮겨집니다 — 아래 '겹침' 테스트가 확인.
});

test("정문 이름표 겹침(모든 화면 · 한/영): 긴 의자 그림 · 가로등 · 시작 캐릭터와 화면에서 4px 이상 — 한국어는 광장 위쪽 절반, 영어는 광장 위쪽 절반 아니면 정문 아래 진입로", () => {
  const space = OPEN_SPACES.find((s) => s.id === "gate");
  const ys = space.areaPolys[0].map((p) => p[1]);
  const midY = (Math.min(...ys) + Math.max(...ys)) / 2;
  const plazaBottom = Math.max(...ys);
  for (const sc of [...PC_FULL.map((s) => ({ ...s, touch: false, displayScale: 1 })), ...OVERLAP_SCREENS]) {
    const view = campusView(sc.W, sc.H);
    const cam = firstCamera({ W: sc.W, H: sc.H, offset: sc.touch === undefined ? 0 : cameraOffsetX(sc) });
    const S = (r) => toScreen(r, cam);
    for (const lang of LANGS) {
      const who = `${sc.name} ${lang}`;
      const t = nameTagRects(view, lang).find((x) => x.id === "gate");
      const label = S(t);
      for (const b of benchSetRects()) assert.ok(rectGap(label, S(box(b))) >= 4, `${who}: 긴 의자 그림과 ${rectGap(label, S(box(b))).toFixed(1)}px`);
      for (const l of gateLampRects()) assert.ok(rectGap(label, S(box(l))) >= 4, `${who}: 가로등과 ${rectGap(label, S(box(l))).toFixed(1)}px`);
      const char = S(box(spawnCharacterRect(view.sprite)));
      assert.ok(rectGap(label, char) >= 4, `${who}: 시작 캐릭터와 ${rectGap(label, char).toFixed(1)}px`);
      const c = [t.x + t.w / 2, t.y + t.h / 2];
      const inPlaza = space.areaPolys.some((p) => pointInPolygon(c, p));
      const atFallback = Math.hypot(c[0] - space.tagFallback.x, c[1] - space.tagFallback.y) <= FALLBACK_REACH * Math.SQRT2;
      if (lang === "ko") assert.ok(inPlaza && c[1] < midY, `${who}: 한국어 이름표가 광장 위쪽이 아님(${c.map((v) => v.toFixed(1))})`);
      else assert.ok((inPlaza && c[1] < midY) || atFallback, `${who}: 영어 이름표가 광장 위쪽도 정문 아래 진입로도 아님(${c.map((v) => v.toFixed(1))})`);
    }
  }
  // 12/3 PM(이종헌): 영어 'Main Gate'는 넓게 보는 화면에서 광장 위쪽(팻말 · 의자 · 가로등 · 캐릭터 사이)에 안 들어가 정문 아래 진입로(tagFallbackM)로.
  // 진입로 자리는 광장 아래 끝 바로 밑, 진입로 가운데 선(정문 기둥 사이 가운데). 광장 안을 넓게 찾던 범위(104)는 처음 값 48로 되돌림.
  assert.equal(OPEN_LABEL_REACH, 48);
  const fb = space.tagFallback;
  const [west, east] = gateRects();
  assert.ok(near(fb.x, (west.x + east.x + east.w) / 2, 1), `진입로 자리 x ${fb.x.toFixed(1)}가 정문 기둥 사이 가운데가 아님`);
  assert.ok(fb.y > plazaBottom && fb.y < plazaBottom + 12, `진입로 자리 y ${fb.y.toFixed(1)}가 광장 아래 끝(${plazaBottom.toFixed(1)}) 바로 밑이 아님`);
});

test("placeOpenLabel 두 번째 자리(fallback): 기본 자리 근처(reach)에 빈자리가 없을 때만 그 근처(FALLBACK_REACH)의 빈자리, 없으면 기본 자리", () => {
  const size = { w: 20, h: 10 };
  const wall = [{ x0: -100, y0: -100, x1: 100, y1: 100 }]; // 기본 자리 둘레를 다 막음
  assert.deepEqual(placeOpenLabel({ x: 0, y: 0 }, size, wall, { reach: 20 }), { x: 0, y: 0 }, "두 번째 자리가 없으면 기본 자리");
  assert.deepEqual(placeOpenLabel({ x: 0, y: 0 }, size, wall, { reach: 20, fallback: { x: 0, y: 200 } }), { x: 0, y: 200 }, "비어 있으면 두 번째 자리 그대로");
  const near200 = placeOpenLabel({ x: 0, y: 0 }, size, [...wall, { x0: -5, y0: 190, x1: 5, y1: 196 }], { reach: 20, fallback: { x: 0, y: 200 } });
  assert.ok(near200.y >= 201 && Math.abs(near200.y - 200) <= FALLBACK_REACH, "두 번째 자리도 막히면 그 근처로: " + JSON.stringify(near200));
  assert.deepEqual(placeOpenLabel({ x: 0, y: 0 }, size, [{ x0: 8, y0: -50, x1: 50, y1: 50 }], { reach: 20, fallback: { x: 0, y: 200 } }), { x: -2, y: 0 }, "기본 자리 근처에 빈자리가 있으면 두 번째 자리는 안 씀");
});

// ── 12/3 PM(이종헌): '사이버관' 이름표 바닥을 벽(창문 줄) 위 끝 = 지붕 앞 끝에 딱 붙임(벽을 가리지 않게) ──
test("사이버관 벽 위 끝(wallTopAt): 새 그림체 그림의 지붕 처마(밝은 2줄) 바로 아래 줄과 같음", async () => {
  const { paintRegionB, releaseLayer, B_PALETTE, wallTopAt } = await import("../src/gfx/campusV2PaintB.js");
  const b = WORLD.buildings.find((q) => q.id === "cyber");
  const eave = [1, 3, 5].map((i) => parseInt(B_PALETTE.eave.slice(i, i + 2), 16));
  const x0 = 856, y0 = 1290, w = 82, h = 100; // 사이버관 정문 쪽 덩어리(이름표 자리)의 지붕 앞 끝 둘레
  try {
    const rgba = paintRegionB(x0, y0, w, h);
    let checked = 0;
    for (let x = x0 + 2; x < x0 + w - 2; x++) {
      let last = null;
      for (let y = 0; y < h; y++) {
        const o = (y * w + (x - x0)) * 4;
        if (eave.every((v, i) => rgba[o + i] === v)) last = y0 + y;
      }
      if (last === null) continue;
      assert.equal(wallTopAt(b, x, last), last + 1, `x ${x}: 처마 맨 아래 줄 ${last} 바로 밑이 벽 위 끝이어야 함`);
      checked++;
    }
    assert.ok(checked >= 60, "처마 줄을 찾은 세로줄 " + checked);
  } finally {
    releaseLayer();
  }
});

test("사이버관 이름표(모든 화면 · 한/영): 바닥이 벽 위 끝에 딱 닿고(벽을 가리지 않음), 가로 자리는 그대로, 시설 안내문 팻말과 안 겹침", async () => {
  const { wallTopAt } = await import("../src/gfx/campusV2PaintB.js");
  assert.deepEqual([...ROOF_EDGE_TAGS], ["cyber"]);
  const b = WORLD.buildings.find((q) => q.id === "cyber");
  for (const sc of [...PC_FULL, ...OVERLAP_SCREENS]) {
    const view = campusView(sc.W, sc.H);
    for (const lang of LANGS) {
      const who = `${sc.name} ${lang}`;
      const t = nameTagRects(view, lang).find((q) => q.id === "cyber");
      const tops = [];
      for (let x = Math.ceil(t.x); x < t.x + t.w; x++) {
        const top = wallTopAt(b, x, t.y + t.h / 2);
        if (top !== null) tops.push(top);
      }
      assert.ok(tops.length > t.w * 0.9, `${who}: 이름표 밑이 거의 다 사이버관`);
      assert.ok(tops.every((top) => t.y + t.h <= top + 1e-6), `${who}: 이름표가 벽을 가림`);
      assert.ok(near(t.y + t.h, Math.min(...tops), 1e-6), `${who}: 이름표 바닥 ${(t.y + t.h).toFixed(1)}이 벽 위 끝 ${Math.min(...tops)}에 닿지 않음`);
      const sign = signThings(view.k).art;
      assert.ok(rectGap(t, sign) >= 0, `${who}: 팻말과 겹침`);
    }
  }
  // 바닥 맞춤 계산: 덮는 세로줄 가운데 가장 위 벽 끝에 맞춤, 벽이 없으면 null
  assert.equal(sitOnWallTop(10, 4, 6, (x) => (x === 9 ? 50 : 52)), 47);
  assert.equal(sitOnWallTop(10, 4, 6, () => null), null);
  const scene = readFileSync(new URL("../src/scenes/CampusScene.js", import.meta.url), "utf8");
  assert.match(scene, /if \(MAP_STYLE_B && ROOF_EDGE_TAGS\.has\(place\.id\)\) y = sitOnWallTop\(spot\.x, w, h, \(x\) => wallTopAt\(place, x, spot\.y\)\) \?\? y;/);
});

test("CampusScene: 열린 공간 이름표가 긴 의자 그림(켰을 때) · 정문 광장 가로등(새 그림체) · 시작 캐릭터도 피함(firstScreen.js nameTagRects와 같은 칸)", () => {
  const scene = readFileSync(new URL("../src/scenes/CampusScene.js", import.meta.url), "utf8");
  assert.match(scene, /\.\.\.\(MAP_PROPS_ON \? benchSetRects\(\) : \[\]\),\s*\.\.\.\(MAP_STYLE_B \? gateLampRects\(\) : \[\]\),\s*spawnCharacterRect\(this\.view\.sprite\),/);
  const first = readFileSync(new URL("../src/ui/firstScreen.js", import.meta.url), "utf8");
  assert.match(first, /\.\.\.benchSetRects\(\),\s*\.\.\.gateLampRects\(\),\s*spawnCharacterRect\(v\.sprite\),/);
  const props = readFileSync(new URL("../src/gfx/mapPropsB.js", import.meta.url), "utf8");
  assert.match(props, /export const MAP_STYLE_B = typeof location !== "undefined" && readMapStyle\(location\.search\) === "b";/);
});

// ── 12/3 퀴즈 상자 말풍선: 노란 띠 "Space로 열기" → 안내원 · 부스와 같은 말풍선 "[Space] 퀴즈 열기" ──
import { setLang, t } from "../src/state.js";
test("퀴즈 상자 말풍선: GuidePrompt(남색 반투명 + 키 모양, 지도 배율 k), 키 이름은 Space · 터치, 옆 글자 '퀴즈 열기' · 'Open quiz', 누르면 가까운 상자를 엶", () => {
  const scene = readFileSync(new URL("../src/scenes/CampusScene.js", import.meta.url), "utf8");
  assert.match(scene, /this\.quizPrompt = new GuidePrompt\(this, CAMERA_ZOOM\)\.setScale\(this\.view\.k\)\.setDepth\(DEPTH\.QUIZ_PROMPT\)\.setVisible\(false\);/);
  assert.match(scene, /this\.quizPrompt\.on\("tap", \(\) => \{\s*const box = this\.quizBoxes\.nearest\(\);\s*if \(box\) this\.openQuiz\(box\);/);
  assert.match(scene, /this\.quizPrompt\.setContent\(t\(isTouchDevice\(\) \? "quizOpenTouch" : "quizOpenKey"\), t\("quizOpenText"\)\)/);
  assert.doesNotMatch(scene, /backgroundColor: "#f2c94c"/, "노란 띠 글자는 없앰");
  const before = t("quizOpenText");
  setLang("ko");
  assert.deepEqual([t("quizOpenKey"), t("quizOpenTouch"), t("quizOpenText")], ["Space", "터치", "퀴즈 열기"]);
  setLang("en");
  assert.deepEqual([t("quizOpenKey"), t("quizOpenTouch"), t("quizOpenText")], ["Space", "Tap", "Open quiz"]);
  setLang("ko");
  assert.ok(before);
});
