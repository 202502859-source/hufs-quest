/*
 * 첫 화면(시작 위치 SPAWN, 카메라 시작 상태) 기준 계산입니다. 브라우저 코드 없이 숫자만 다뤄 테스트할 수 있습니다
 * (tests/campusGate.test.js · tests/hudLayout.test.js).
 * - 카메라 가로 오프셋: 오른쪽 위 HUD(미니맵 + 펼친 일일 퀘스트 창)가 정문 기둥 · 현수막 · "정문 안내실" 이름표 ·
 *   "정문" 이름표(12/3까지 "정문 & 진입광장")를 가리면, 가리는 만큼 + 8px만큼 화면을 옮깁니다(안 가리면 0). 11/27 PM 결정: 이종헌.
 * - 방향키(휴대폰 · 터치만): 정중앙 x = 왼쪽 위 상태창의 가로 정중앙 x(hudLayout.js statusCenterX, 11/28 PM 결정: 이종헌).
 * - 카메라 배율(12/3): 화면 크기마다 campusZoom(지도 640 × 342가 보이게, 1.5~3), 지도 위 글자는 k = 3 ÷ 배율만큼 키움(campusView).
 * - 이름표 겹침(12/3): 열린 공간 이름표는 팻말 · 부스 · 건물 이름표 · 정문 그림과 화면에서 TAG_GAP_PX 이상 떨어진 자리로(nameTagRects),
 *   휴대폰 방향키 자리에 걸치는 이름표는 숨김(underPad — CampusScene.hideTagsUnderPad).
 * 맵 v2 기준입니다(옛 맵 ?map=v1에는 정문이 없어 오프셋 0).
 */
import { BUILDINGS, FEET, SPAWN, WORLD_H, WORLD_W, gateRects } from "../data/campusV2.js";
import { SIGN_FOOT, boothArtRect, signArtRect, signSpotOf } from "../data/stampRallySpots.js";
import { ROOF_EDGE_TAGS, buildingTagRect, estimateLabelSize, placeOpenLabel, sitOnWallTop } from "../data/buildingLabels.js";
import { wallTopAt } from "../gfx/campusV2PaintB.js";
import { WORLD } from "../data/world.js";
import { benchSetRects, gateLampRects } from "../gfx/mapPropsB.js";
import { V2_DEFAULT_SCALE } from "../gfx/playerSprite.js";
import { MARGIN, MIN_TOUCH_PX, PANEL_SHADOW, TOUCH_GAME_SCALE, hudButtonRowRect, hudSideLayout, sideButtonsRect, statusCenterX, statusRect } from "./hudLayout.js";

export const CAMERA_ZOOM = 3; // 기준 배율: PC 전체 화면(게임 약 1920×1027)의 캠퍼스 카메라 배율. 지도 위 글자의 resolution도 이 값(선명하게)
// 12/3 캠퍼스 시야 맞추기(PM 결정: 이종헌): 어느 화면에서든 지도가 PC 전체 화면만큼(가로 640 · 세로 342 월드 px) 보이게
// 배율 = min(게임 높이 ÷ 342, 게임 폭 ÷ 640)을 1.5~3 사이로. 창 크기가 바뀌면 다시 계산합니다(CampusScene.applyView).
export const CAMERA_VIEW = { w: 640, h: 342 };
export const CAMERA_ZOOM_MIN = 1.5;
// 배율을 이 단위로 내림(0이면 그대로). 정수가 아닌 배율에서 도트가 고르지 않으면 0.25 등으로 바꿔 비교합니다(주소 ?zoomStep=0.25).
export const CAMERA_ZOOM_STEP = 0;
// 캐릭터 · 부스 그림을 얼마나 키울지: 그림 배율 = 1 + (k − 1) × 이 값(k = 3 ÷ 배율). 0 = 그대로, 0.5 = 절반만, 1 = 글자처럼 화면에서 지금 크기.
// 물리 몸통 · 발 상자 · 이동 속도 · 말 거는 거리는 바뀌지 않습니다. 비교용 주소 ?spriteGrow=0 · 0.5 · 1
export const SPRITE_GROW = 0.5; // 12/3 PM 확정(이종헌, 휴대폰 캡처 비교: 1이면 부스 · 이름표와 많이 겹침, 0이면 캐릭터가 너무 작음)
// 건물 · 광장 이름표(10px 큰 글자)만 따로: 이름표 배율 = 1 + (k − 1) × 이 값. 1 = 다른 글자처럼 k배(휴대폰에서 이름표끼리 · 팻말과 겹침).
// 12/3 PM 확정(이종헌): 0.5(휴대폰 이름표 화면 크기는 PC 전체 화면의 약 76%). 비교용 주소 ?tagGrow=0 · 1
export const NAME_TAG_GROW = 0.5;
// 이름표가 팻말 · 부스 · 다른 이름표 · 정문 그림 · 휴대폰 방향키와 화면에서 떨어질 거리(px, 12/3 PM 기준 4px 이상)
export const TAG_GAP_PX = 6;
export const CLEAR_GAP = 8; // 첫 화면에서 HUD와 지켜야 할 여유(px)
export const CAMERA_OFFSET_MAX = 120; // 이보다 큰 오프셋이 필요하면 배치를 다시 정합니다(테스트가 확인)
export const PAD_SCALE = 1.07; // 모바일 방향키 7% 확대
export const PAD_LIFT = 16; // 방향키를 화면 아래 끝(MARGIN)보다 이만큼 위에
export const FIRST_SIGN_ID = "cyber"; // 첫 화면에 보이는 팻말(사이버관 시설 안내문). 방향키 누르는 범위가 이 팻말을 덮지 않게 합니다.

const mapAspect = WORLD_H / WORLD_W;
const box = (r) => ({ x: r.x0, y: r.y0, w: r.x1 - r.x0, h: r.y1 - r.y0 });

// 게임 크기(W × H)일 때 캠퍼스 카메라 배율. step: 내림 단위(0이면 그대로)
// touch(12/3 베타 피드백): 터치 기기는 게임 크기를 TOUCH_GAME_SCALE(0.9)배로 줄여 화면에 크게 그리므로, 배율은 줄이기 전 크기로 계산합니다
// → 배율 · 글자 보정 k · 그림 배율은 예전과 같고, 보이는 지도만 가로 · 세로 10% 줄어듦(= 지도가 화면에서 1.11배).
export function campusZoom(W, H, step = CAMERA_ZOOM_STEP, touch = false) {
  const s = touch ? TOUCH_GAME_SCALE : 1;
  let zoom = Math.min(H / (CAMERA_VIEW.h * s), W / (CAMERA_VIEW.w * s));
  if (step > 0) zoom = Math.floor(zoom / step + 1e-9) * step;
  return Math.min(CAMERA_ZOOM, Math.max(CAMERA_ZOOM_MIN, zoom));
}
// 지도 위 글자 보정 비율 k: 넓게 보는 만큼 글자를 키워 화면에서 지금(배율 3)과 같은 크기로. PC 전체 화면 1, 휴대폰 가로 약 1.9
export const textScaleOf = (zoom) => CAMERA_ZOOM / zoom;
// 캐릭터 · 부스 그림 배율(1 ~ k)
export const spriteScaleOf = (zoom, grow = SPRITE_GROW) => 1 + (textScaleOf(zoom) - 1) * grow;
// 지도 위 글자 · 표식 · 그림의 배율 묶음
export function campusView(W, H, { step = CAMERA_ZOOM_STEP, grow = SPRITE_GROW, tagGrow = NAME_TAG_GROW, touch = false } = {}) {
  const zoom = campusZoom(W, H, step, touch);
  return { zoom, k: textScaleOf(zoom), sprite: spriteScaleOf(zoom, grow), tag: spriteScaleOf(zoom, tagGrow) };
}
// 주소로 비교하는 값(?spriteGrow=0 · 0.5 · 1, ?zoomStep=0.25). 없거나 잘못된 값이면 위 상수.
export function readViewOptions(search = "") {
  const params = new URLSearchParams(search);
  const num = (key, fallback) => {
    const v = Number(params.get(key));
    return params.has(key) && params.get(key) !== "" && Number.isFinite(v) ? v : fallback;
  };
  const unit = (key, fallback) => Math.min(1, Math.max(0, num(key, fallback)));
  return { grow: unit("spriteGrow", SPRITE_GROW), step: unit("zoomStep", CAMERA_ZOOM_STEP), tagGrow: unit("tagGrow", NAME_TAG_GROW) };
}
export const viewOptions = readViewOptions(typeof location !== "undefined" ? location.search : "");
// 사각형(x0 · y0 · x1 · y1)을 기준점(ax, ay)에서 s배
export const scaleRectAt = (r, ax, ay, s) => ({ x0: ax + (r.x0 - ax) * s, y0: ay + (r.y0 - ay) * s, x1: ax + (r.x1 - ax) * s, y1: ay + (r.y1 - ay) * s });

// 숫자 하나(옛 호출: 이름표 배율)면 글자 · 그림은 그대로(배율 3)인 묶음으로
const viewOf = (view) => (typeof view === "number" ? { zoom: CAMERA_ZOOM, k: 1, sprite: 1, tag: view } : view);
const gateBoxesOf = () => gateRects().map((r) => ({ x0: r.x, y0: r.y, x1: r.x + r.w, y1: r.y + r.h }));
// 팻말 · 부스 그림 칸(월드 px, 어림) — CampusScene.rallyArtRects와 같은 크기(팻말 k배, 부스는 k · 그림 배율 중 큰 쪽)
export function rallyArtRectsOf(view) {
  const { k, sprite } = viewOf(view);
  return [
    ...WORLD.buildings.filter((b) => b.sign).map((b) => signArtRectAt(b.sign, k)),
    ...WORLD.buildings.filter((b) => b.booth).map((b) => scaleRectAt(boothArtRect(b.booth), b.booth.x, b.booth.y, Math.max(k, sprite))),
  ];
}

/*
 * 건물 · 열린 공간 이름표 칸(월드 px, 글자 크기는 어림 estimateLabelSize). CampusScene.layoutNameTags와 같은 순서입니다.
 * 1) 건물: 지붕 안 자리(정문 그림 · 팻말 · 부스 칸 피함) → 정문 그림에 가리면 위로(buildingTagRect)
 * 2) 열린 공간: 정문 그림 · 긴 의자 그림 · 정문 광장 가로등 · 시작 캐릭터(12/3) · 1)의 건물 이름표와 화면에서 TAG_GAP_PX 이상, 팻말 · 부스 그림 칸(넉넉한 어림)과는
 *    겹치지 않는 가장 가까운 자리(그 공간 안, placeOpenLabel). PC 전체 화면(배율 3)의 한국어는 기본 자리 그대로입니다(테스트가 확인).
 *    긴 의자 · 가로등은 새 그림체 기본 화면(의자 그림을 켬) 기준입니다.
 * 새 그림체의 탑 그림 · MINERVA 글자 띠 · 잔디광장 조형물 옆 이동은 첫 화면 밖이라 넣지 않았습니다(CampusScene에는 있음).
 * 반환 [{ id, kind, name, x, y, w, h }] (lang: "ko" | "en")
 */
const tagCache = new Map();
export function nameTagRects(view = 1, lang = "ko") {
  const v = viewOf(view);
  const key = [v.zoom, v.k, v.sprite, v.tag, lang].join();
  if (tagCache.has(key)) return tagCache.get(key);
  const gate = gateBoxesOf();
  const avoid = [...gate, ...rallyArtRectsOf(v)];
  const toRect = (id, kind, name, r) => ({ id, kind, name, x: r.x0, y: r.y0, w: r.x1 - r.x0, h: r.y1 - r.y0 });
  const tags = WORLD.buildings.map((b) => {
    const r = buildingTagRect(b, lang, avoid, gate, v.tag);
    // 사이버관(12/3 PM): 이름표 바닥을 벽 위 끝 = 지붕 앞 끝에 붙임(CampusScene.layoutNameTag와 같은 계산, 새 그림체 기준)
    if (ROOF_EDGE_TAGS.has(b.id)) {
      const x = (r.x0 + r.x1) / 2, w = r.x1 - r.x0, h = r.y1 - r.y0;
      const y = sitOnWallTop(x, w, h, (px) => wallTopAt(b, px, (r.y0 + r.y1) / 2));
      if (y !== null) Object.assign(r, { y0: y - h / 2, y1: y + h / 2 });
    }
    return toRect(b.id, "building", (lang === "en" ? b.nameEn : null) ?? b.name, r);
  });
  const blocks = [
    ...gate,
    ...rallyArtRectsOf(v).map((r) => ({ ...r, gap: 0 })),
    ...benchSetRects(),
    ...gateLampRects(),
    spawnCharacterRect(v.sprite),
    ...tags.map((t) => ({ x0: t.x, y0: t.y, x1: t.x + t.w, y1: t.y + t.h })),
  ];
  for (const s of WORLD.openSpaces) {
    const name = (lang === "en" ? s.nameEn : null) ?? s.name;
    const e = estimateLabelSize(name, 1, 1);
    const size = { w: e.w * v.tag, h: e.h * v.tag };
    const at = placeOpenLabel(s.tag, size, blocks, { gap: TAG_GAP_PX / v.zoom, inside: s.areaPolys });
    tags.push({ id: s.id, kind: "open", name, x: at.x - size.w / 2, y: at.y - size.h / 2, w: size.w, h: size.h });
  }
  tagCache.set(key, tags);
  return tags;
}

// 정문 그림 · 정문 근처 이름표(월드 px, 사각형 { name, x, y, w, h }). view: campusView() 묶음(옛 호출처럼 숫자면 이름표 배율만)
// 이름표는 한/영 둘 다(나라말마다 길이가 달라 자리도 다를 수 있음)
export function gateThings(view = 1) {
  const v = viewOf(view);
  const things = gateRects().map((r, i) => ({ name: ["정문 서쪽 기둥", "정문 동쪽 기둥", "현수막"][i], ...r }));
  for (const lang of ["ko", "en"]) {
    const tags = nameTagRects(v, lang);
    const pick = (id) => tags.find((t) => t.id === id);
    const { x, y, w, h } = pick("gatehouse");
    things.push({ name: `정문 안내실 이름표(${lang})`, x, y, w, h });
  }
  for (const lang of ["ko", "en"]) {
    const { x, y, w, h } = nameTagRects(v, lang).find((t) => t.id === "gate");
    things.push({ name: `정문 이름표(${lang})`, x, y, w, h });
  }
  return things;
}

// 시작 캐릭터 그림 칸(월드 px { x0, y0, x1, y1 }). 그림 32px(배율 V2_DEFAULT_SCALE × sprite) 중 보이는 가로 7~23px,
// 발바닥(SPAWN.y + FEET.bottom) 위 30px · 아래 2px(public/sprites/player/player.png 첫 장에서 잼). sprite: 그림 배율(campusView().sprite)
// 열린 공간 이름표(정문)가 첫 화면의 캐릭터를 덮지 않게 피합니다(12/3).
export const SPAWN_ART = { x0: 7, x1: 23, center: 16, above: 30, below: 2 };
export function spawnCharacterRect(sprite = 1) {
  const s = V2_DEFAULT_SCALE * sprite;
  const footY = SPAWN.y + FEET.bottom;
  return { x0: SPAWN.x + (SPAWN_ART.x0 - SPAWN_ART.center) * s, x1: SPAWN.x + (SPAWN_ART.x1 - SPAWN_ART.center) * s, y0: footY - SPAWN_ART.above * s, y1: footY + SPAWN_ART.below * s };
}

// 사이버관 "시설 안내문" 팻말 자리와 그림 칸(월드 px). 첫 화면에서 HUD에 가리지 않는지 확인하는 데 씁니다.
// k: 지도 위 글자 보정 비율(팻말은 기둥 밑동을 기준으로 k배 — CampusScene.drawRallyTexts)
export function signThings(k = 1) {
  const s = signSpotOf(BUILDINGS.find((b) => b.id === FIRST_SIGN_ID));
  return { spot: s, art: { name: "사이버관 팻말", ...box(signArtRectAt(s, k)) } };
}
// 팻말 그림 칸을 k배(기둥 밑동 = 팻말 자리 y + SIGN_FOOT 기준)
export const signArtRectAt = (s, k = 1) => scaleRectAt(signArtRect(s), s.x, s.y + SIGN_FOOT, k);

// 첫 화면 카메라가 보는 월드 범위. offset: 화면 px(+면 화면 속 물체가 왼쪽으로 옮겨짐). zoom: 카메라 배율(기본 = 이 화면 크기의 배율)
// at: 카메라가 따라가는 캐릭터 자리(기본 = 시작 위치 SPAWN, 테스트에서 다른 자리도 확인)
export function firstCamera({ W, H, touch = false, offset = 0, zoom = campusView(W, H, { ...viewOptions, touch }).zoom, at = SPAWN }) {
  const w = W / zoom;
  const h = H / zoom;
  return {
    x: Math.min(Math.max(at.x + offset / zoom - w / 2, 0), WORLD_W - w),
    y: Math.min(Math.max(at.y - h / 2, 0), WORLD_H - h),
    w,
    h,
    zoom,
  };
}
export const toScreen = (r, cam) => {
  const z = cam.zoom ?? CAMERA_ZOOM;
  return { ...r, x: (r.x - cam.x) * z, y: (r.y - cam.y) * z, w: r.w * z, h: r.h * z };
};
// 두 사각형 사이 거리(겹치면 0 이하)
export const rectGap = (a, b) => Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w), b.y - (a.y + a.h), a.y - (b.y + b.h));
// 이름표(화면 px 사각형 r)가 휴대폰 방향키 자리(pad, HudScene.padRect)에 걸치거나 gap 안으로 붙는지. 걸치면 CampusScene이 그 이름표를 숨깁니다(12/3).
// 방향키는 반투명이라, 넓게 보는 화면에서 '교수연구동' 같은 이름표가 방향키 밑에 비쳐 보였습니다. pad가 없으면(PC) false.
export const underPad = (r, pad, gap = TAG_GAP_PX) => Boolean(pad) && rectGap(r, pad) < gap;

// 오른쪽 위 HUD 사각형(그림자 포함). 펼친 창은 학생 · 게스트 중 큰 쪽(게스트가 한 줄 더 김).
export function sideHudRects({ W, H, touch, displayScale, collapsed = false, guest = true, tabWidth = 140 }) {
  const L = hudSideLayout({ W, H, touch, guest, collapsed, displayScale, mapAspect, tabWidth });
  return [
    { name: "미니맵", x: L.minimap.x, y: L.minimap.y, w: L.minimap.panelW + PANEL_SHADOW, h: L.minimap.panelH + PANEL_SHADOW },
    { name: collapsed ? "일일 퀘스트 탭(접힘)" : "일일 퀘스트 창(펼침)", x: L.daily.x, y: L.daily.y, w: L.daily.w + PANEL_SHADOW, h: L.daily.h + PANEL_SHADOW },
  ];
}

/*
 * 카메라 가로 오프셋(화면 px). 펼친 창(게스트, 가장 큰 경우)과 미니맵이 정문 그림 · 이름표와 세로로 겹치는 높이에 있으면
 * 정문 쪽 물체의 오른쪽 끝 + 8px이 HUD 왼쪽 끝 안에 들어오도록 필요한 만큼만 옮깁니다. 안 가리면 0. 정수로 올림.
 */
export function cameraOffsetX({ W, H, touch, displayScale = 1 }) {
  const cam = firstCamera({ W, H, touch });
  const huds = sideHudRects({ W, H, touch, displayScale });
  let need = 0;
  for (const t of gateThings(campusView(W, H, { ...viewOptions, touch })).map((r) => toScreen(r, cam))) {
    for (const h of huds) {
      const verticalGap = Math.max(h.y - (t.y + t.h), t.y - (h.y + h.h));
      if (verticalGap >= CLEAR_GAP || t.x >= h.x + h.w + CLEAR_GAP) continue; // 세로로 떨어져 있거나 HUD 오른쪽(없음)
      need = Math.max(need, t.x + t.w + CLEAR_GAP - h.x);
    }
  }
  return Math.ceil(Math.max(0, need));
}

// 게임 화면에서 터치 버튼이 실제 화면 최소 크기가 되도록 키운 크기(HudScene.touchSize와 같은 식)
export const touchSize = (minimum, displayScale = 1) => Math.ceil(Math.max(minimum, MIN_TOUCH_PX / (displayScale || 1)));

/*
 * 방향키 자리(터치만, PC는 null). 정중앙 x = 왼쪽 위 상태창 본체의 가로 정중앙 x(statusCenterX, 게스트 · 재학생 같은 자리),
 * 화면 밖이면 MARGIN 안쪽으로. 세로는 아래 끝에서 MARGIN + PAD_LIFT 위. 누르는 범위(zone)는 패드 가운데 기준 reach(= 큰 칸 × 3) 정사각형을
 * 화면 안으로 자르고(왼쪽 끝은 0), 첫 화면의 사이버관 팻말, 정문 그림, 버튼 줄, 일일 퀘스트 창, 상태창과 8px 안 겹치게 잘라 냅니다.
 */
export function padLayout({ W, H, touch, displayScale = 1, offset = cameraOffsetX({ W, H, touch, displayScale }) }) {
  if (!touch) return null;
  const baseCell = touchSize(56, displayScale);
  const fullCell = baseCell * PAD_SCALE;
  const cell = Math.ceil(baseCell / 2) * PAD_SCALE;
  const size = cell * 3;
  const cam = firstCamera({ W, H, touch, offset });
  const sign = signThings(textScaleOf(cam.zoom));
  const top = H - MARGIN - size - PAD_LIFT;
  const left = Math.min(Math.max(statusCenterX() - size / 2, MARGIN), W - MARGIN - size);
  const pad = { x: left, y: top, w: size, h: size };
  const center = { x: left + size / 2, y: top + size / 2 };
  const reach = fullCell * 3;
  const zone = { x0: Math.max(0, center.x - reach / 2), x1: Math.min(W, center.x + reach / 2), y0: Math.max(0, H - reach), y1: H };
  const obstacles = [
    toScreen(sign.art, cam),
    ...gateRects().map((r) => toScreen(r, cam)),
    hudButtonRowRect({ W, H, touch }),
    ...sideHudRects({ W, H, touch, displayScale }),
    statusRect(false),
    sideButtonsRect({ touch, displayScale }), // 상태창 아래 [도움말] · [출석](12/2)
  ];
  for (const o of obstacles) {
    // 지금 누르는 범위와 8px 안으로 붙는 것만 피합니다(멀리 있는 HUD는 상관없음).
    const near = o.x < zone.x1 + CLEAR_GAP && zone.x0 - CLEAR_GAP < o.x + o.w && o.y < zone.y1 + CLEAR_GAP && zone.y0 - CLEAR_GAP < o.y + o.h;
    if (!near) continue;
    if (o.x >= pad.x + pad.w) zone.x1 = Math.min(zone.x1, o.x - CLEAR_GAP);
    else if (o.x + o.w <= pad.x) zone.x0 = Math.max(zone.x0, o.x + o.w + CLEAR_GAP);
    else if (o.y + o.h <= pad.y) zone.y0 = Math.max(zone.y0, o.y + o.h + CLEAR_GAP);
  }
  return { cell, fullCell, pad, center, zone: { x: zone.x0, y: zone.y0, w: zone.x1 - zone.x0, h: zone.y1 - zone.y0 } };
}

// 모바일 이동 방식 전환 버튼.
// 방향키의 넓은 입력 영역과 기존 HUD를 피합니다.
export function controlSwitchLayout(screen) {
  const { W, H, touch, displayScale = 1 } = screen;
  const layout = padLayout(screen);
  if (!touch || !layout) return null;

  const w = Math.max(96, touchSize(44, displayScale));
  const h = touchSize(44, displayScale);
  const offset = screen.offset ?? cameraOffsetX(screen);
  const cam = firstCamera({ W, H, touch, offset });

  const obstacles = [
    layout.zone,
    layout.pad,
    statusRect(false),
    statusRect(true),
    sideButtonsRect({ touch, displayScale }),
    hudButtonRowRect(screen),
    ...sideHudRects(screen),
    ...gateThings(campusView(W, H, { ...viewOptions, touch }))
      .map((r) => toScreen(r, cam)),
    toScreen(signThings(textScaleOf(cam.zoom)).art, cam),
  ];

  const x0 = Math.ceil(
    layout.zone.x + layout.zone.w + CLEAR_GAP
  );

  const candidatesY = [
    H - MARGIN - PAD_LIFT - h,
    H - MARGIN - h,
    layout.pad.y,
  ];

  for (const y of candidatesY) {
    for (let x = x0; x + w <= W - MARGIN; x += 4) {
      const r = { x, y, w, h };

      if (y < MARGIN || y + h > H - MARGIN) continue;

      if (obstacles.every((o) => rectGap(r, o) >= CLEAR_GAP)) {
        return r;
      }
    }
  }

  return null;
}
