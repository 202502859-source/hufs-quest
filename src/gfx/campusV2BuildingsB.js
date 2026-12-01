/*
 * 캠퍼스 맵 새 그림체(B방식)의 건물 외관. 그리기는 campusV2PaintB.js가 하고, 여기는 "어느 건물을 몇 px 높이로, 벽 · 지붕을 어떤 무늬로"만 정합니다.
 * 기준: docs/GRAPHICS.md 14장. 참고 사진은 보기만 하고 새로 그렸습니다. 사진이 없는 건물(교수회관 · 교수연구동 · 출판부)은 공통 무늬입니다.
 *
 * B_BUILDINGS[건물 id] = { h(벽 높이 px) 또는 parts[{ h, tower, facade, roof }](다각형마다), facade(벽 무늬), roof(지붕 색), canopy(문 처마 색) }
 *   - 벽 높이는 그리는 쪽에서 그 덩어리 화면 높이의 45%로 자릅니다(campusV2PaintB.js wallHeightOf).
 *   - tower: 다른 덩어리보다 솟은 탑(본관 탑). 겹치는 자리를 먼저 차지하고, 탑 자신의 바닥 모양만으로 벽을 계산합니다.
 * 벽 무늬 함수는 색 이름(campusV2PaletteB.js B_PALETTE의 키)을 돌려줍니다.
 *   ctx = { x(월드 px), y(월드 px), v(바닥에서 위로 px), H(벽 높이), face("front" 넓게 보이는 면 | "side" 좁게 보이는 면), cornerX(덩어리 맨 아래 꼭짓점 x), door, hash }
 */

import { toWorld } from "../data/campusV2.js";
import { MINERVA_ENTRANCE_M } from "../data/campusV2Data.js";

// 창문 격자 벽: 아래부터 받침 → 층(floorH px)마다 [창 줄 + 층 선] → 처마 그늘 · 처마.
// lower: 아래 몇 개 층을 다른 재질(분홍 화강암 · 유리)로. ribbon: 창이 가로로 이어지는 띠창(기둥만 period마다).
function grid(o) {
  const plinthH = o.plinthH ?? 1;
  const fh = o.floorH ?? 6;
  return (ctx) => {
    const { x, v, H, face } = ctx;
    const side = face === "side";
    if (v >= H - 1) return o.cap ?? "eave";
    if (v === H - 2) return o.capFace ?? "eaveFace";
    if (v < plinthH) return o.plinth ?? "plinth";
    const extra = o.extra?.(ctx);
    if (extra) return extra;
    if (v === H - 3) return o.capShade ?? (side ? o.side : o.line ?? o.side);
    const k = v - plinthH;
    const floor = Math.floor(k / fh), fv = k % fh;
    const low = o.lower && floor < o.lower.floors ? o.lower : null;
    const wall = side ? low?.side ?? o.side : low?.wall ?? o.wall;
    if (fv === fh - 1) return low?.line ?? o.line ?? wall;
    if (fv < (o.winFrom ?? 1) || fv > fh - 3) return wall;
    const per = low?.period ?? o.period ?? 6, w0 = low?.w0 ?? o.w0 ?? 2, w1 = low?.w1 ?? o.w1 ?? 4;
    const xm = ((x % per) + per) % per;
    const isWin = (low ? low.ribbon : o.ribbon) ? xm !== 0 : xm >= w0 && xm <= w1;
    if (!isWin) return wall;
    if (side) return low?.winSide ?? o.winSide ?? "winBDark";
    return fv === fh - 3 ? low?.winLight ?? o.winLight ?? "winBLight" : low?.win ?? o.win ?? "winB";
  };
}

// ── 도서관(대표 사진 04-library-glass-facade-corner-ref): 처마 → 들어간 최상층 → 유리 커튼월 3개 층 → 테라스 난간 → 받침층 2개 층 → 받침
// core · gap: 모서리 쪽 석재 코어 폭 · 코어와 유리 사이 틈(사선 지지대) 폭
const LIB = { plinth: 2, podium: 16, terrace: 3, floor: 7, floors: 3, top: 6, core: 10, gap: 6 };
const LIB_H = LIB.plinth + LIB.podium + LIB.terrace + LIB.floor * LIB.floors + LIB.top + 3; // 51px = 6층
const LV = (() => {
  const podium0 = LIB.plinth, terrace0 = podium0 + LIB.podium, body0 = terrace0 + LIB.terrace;
  const top0 = body0 + LIB.floors * LIB.floor, shade = top0 + LIB.top, eave0 = shade + 1;
  return { podium0, terrace0, body0, top0, shade, eave0 };
})();
function libraryWall({ x, v, H, cornerX, hash }) {
  const V = LV;
  if (x === cornerX) return v >= V.eave0 ? "eaveFace" : "coreShade";
  if (x > cornerX) {
    // 넓게 보이는 면
    const u = x - cornerX; // 모서리에서 오른쪽으로 몇 px
    if (v < V.podium0) return "plinth";
    if (v >= V.eave0) return v === H - 1 ? "eave" : "eaveFace";
    if (v === V.shade) return "eaveShade";
    // 모서리 쪽 끝: 회색 석재 세로 덩어리(계단 코어)
    if (u <= LIB.core) {
      if (u === LIB.core) return "coreShade";
      if (v === V.shade - 1) return "eave";
      const k = v - V.podium0;
      if ((u === 4 || u === 5) && v >= V.body0 + 4 && v < V.top0 + 3) return "recess"; // 코어의 세로로 긴 어두운 틈(사진의 계단실 창)
      return k % 9 === 8 || (u === 7 && Math.floor(k / 9) % 2 === 1) ? "coreShade" : "core";
    }
    const gap = u <= LIB.core + LIB.gap;
    if (v < V.terrace0) {
      // 받침층(포디움): 더 진한 청록 유리, 멀리온 간격은 넓게
      if (v === V.terrace0 - 1) return "podiumCap";
      if (u % 10 === 0 || v - V.podium0 === 8) return "podiumLine";
      return hash(Math.floor(u / 10), Math.floor((v - V.podium0) / 8) + 40) > 0.62 ? "podiumLight" : (u + v) % 10 === 9 ? "podiumDark" : "podium";
    }
    if (v < V.body0) return v === V.body0 - 1 ? (u % 4 === 0 ? "eave" : "rail") : "terrace"; // 받침층 윗면(테라스) + 가는 난간선
    if (gap) {
      // 석재 코어와 유리 몸통 사이: 어두운 틈 + 사선 지지대 한 줄(두 줄이면 흰 X자로 보임)
      const k = v - V.body0, g = u - LIB.core - 1;
      return k < 12 && g === Math.floor(k / 2) ? "brace" : "recess";
    }
    if (v >= V.top0) return u % 15 <= 1 ? "eaveFace" : v === V.top0 ? "glassBand" : v >= V.shade - 2 ? "recess" : "topGlass"; // 안쪽으로 들어간 최상층
    // 몸통: 전면 유리 커튼월
    const k = v - V.body0, fv = k % LIB.floor, floor = Math.floor(k / LIB.floor);
    if (fv === LIB.floor - 1) return "glassBand";
    const vent = (fv === 2 || fv === 3) && ((floor === 2 && ((u >= 58 && u <= 69) || (u >= 104 && u <= 115))) || (floor === 1 && u >= 82 && u <= 93));
    if (vent) return "recess"; // 가로로 긴 어두운 환기창
    if (u % 5 === 0) return "mullion";
    const s = u - k * 1.3;
    if ((s >= 44 && s < 46) || (s >= 86 && s < 88) || (s >= 124 && s < 125.4)) return "glassShine"; // 가는 대각선 반사
    // 위층일수록 밝게(하늘색 3단계): 아래층은 어두운 유리 바탕, 맨 위층은 밝은 칸이 많음
    if (fv === LIB.floor - 2) return floor === 0 ? "topGlass" : "glassDark";
    return hash(Math.floor(u / 5), floor + 7) > (floor === 2 ? 0.5 : 0.85) ? "glassLight" : floor === 0 ? "glassDark" : "glass";
  }
  // 좁게 보이는 면: 흰 벽 + 세로로 긴 창 줄 + 처마 밑 가로 띠창
  const xw = (cornerX - x) % 8;
  if (v < V.podium0) return "plinth";
  if (v >= V.eave0) return v === H - 1 ? "eave" : "eaveFace";
  if (v === V.shade) return "eaveShade";
  if (v >= V.top0 + 1 && v <= V.shade - 2) return xw === 0 ? "wallWhite" : "topGlass";
  const k = v - 8;
  const win = (xw === 3 || xw === 4) && k >= 0 && v < V.top0 - 2 && k % LIB.floor < LIB.floor - 1;
  if (win) return k % LIB.floor === LIB.floor - 2 ? "glassLight" : "glassDark";
  return xw === 0 || v === V.top0 ? "wallShade" : "wallWhite";
}

// ── 지붕 색
const ROOF = {
  white: { base: "roofBase", rim: "roofRim", shade: "roofShade", speck: "roofSpeck", eave: "eave" },
  gray: { base: "roofGray", rim: "roofGrayRim", shade: "roofGrayShade", speck: "roofGrayShade", eave: "eave" },
  green: { base: "roofGreen", rim: "roofGreenRim", shade: "roofGreenShade", speck: "roofGreenShade", eave: "roofGreenRim" },
  greenDark: { base: "roofGreenDark", rim: "roofGreenDarkRim", shade: "roofGreenDarkShade", speck: "roofGreenDarkShade", eave: "roofGreenDarkRim" },
  // 교수학습개발원: 벽보다 넓게 나온 어두운 처마 지붕
  darkEave: { base: "roofGray", rim: "roofGrayRim", shade: "roofGrayShade", speck: "roofGrayShade", eave: "canopyFace" },
  teal: { base: "roofTeal", rim: "roofTealRim", shade: "roofTealShade", speck: "roofTealShade", eave: "roofTealRim" },
};

// ── 벽 무늬(공통 재질)
const WHITE = { wall: "wallWhite", side: "wallShade", line: "wallLine" };
const BEIGE = { wall: "beige", side: "beigeShade", line: "beigeLine" };
const STONE = { wall: "stoneWall", side: "stoneWallShade", line: "stoneWallLine", cap: "stoneWallLight", capFace: "stoneWall" };
const GRAY = { wall: "grayStone", side: "grayShade", line: "grayLine" };
const PINK_LOWER = (floors) => ({ floors, wall: "pinkStone", side: "pinkShade", line: "pinkLine" });

// 본관 치수(px): 층 높이 · 가운데 블록 벽 높이 · 탑 꼭대기 높이 · 열주가 벽 앞으로 나온 정도 · 열주 반폭 · 기둥 간격 · 기둥 폭 · 기둥 높이 · 띠 · 박공 · 날개 기둥 간격
// 12/1 5차: 열주를 날개 처마에 닿을 만큼(기둥 28px, 폭 59px = 정면 벽의 약 1/3) 키우고, 탑은 바닥을 좁히고(폭 76px = 열주의 약 1.3배, 깊이 9m) 보이는 층을 12층으로
export const MAIN = { floor: 8, blockH: 40, towerTop: 124, out: 3, half: 30, period: 11, col: 4, colH: 28, bandH: 4, pedH: 12, wing: 8, capH: 7 };

export const B_BUILDINGS = {
  // 표본 구역
  library: {
    h: LIB_H, facade: libraryWall,
    roof: { ...ROOF.white, features: { panels: [[-6, 1, -164, -160], [4, 11, -164, -160], [14, 21, -164, -160], [24, 31, -164, -160]], units: [[30, 36, -177, -172], [4, 9, -184, -180]] } },
  },
  // A 구역: 정문안내실 — 낮은 단층, 회색 석재 벽 + 넓은 창, 흰 평지붕 슬래브(사진 03-gatehouse-front-corner)
  gatehouse: { h: 13, facade: grid({ ...GRAY, floorH: 9, period: 8, w0: 1, w1: 6, win: "podium", winLight: "podiumLight", winSide: "podiumDark", capShade: "eaveShade" }), roof: ROOF.white },

  // B 구역: 본관(12/1 다시 그림, 대표 사진 05-main-front-symmetric-full-ref · 05-main-three-quarter-brown-steps-*-ref).
  // 그리는 기준: 가로선(층 띠 · 처마 · 박공 밑변 · 계단 모서리 · 창 줄)은 정면 벽의 화면 기울기를 따르고, 세로선(기둥 · 탑 모서리 · 창틀)은 화면에 수직.
  //   → 벽 무늬를 전부 "벽 바닥선에서 위로 몇 px(v)"로 정하면 저절로 그렇게 됩니다(다른 B방식 건물과 같은 시점). 박공 꼭짓점은 밑변 가운데의 수직 위.
  // 덩어리: [0] 북쪽 동(항공사진 라벨 '중국학 대학' 쪽) · [1] 가운데 블록 = 본관 정면(정문 기준 좌우 대칭) · [2] 남쪽 동(항공사진 라벨 '일본학 대학', 따로 선 건물 — 낮은 일반 건물로).
  // 가운데 블록 위에 raised(솟은 덩어리)로 12층 탑 · 양 끝 파빌리온을 올립니다. 탑은 랜드마크라 "벽 높이 ≤ 45%" 규칙의 예외입니다.
  main: {
    frontPortico: { out: MAIN.out, half: MAIN.half + 4, steps: 3, color: mainPorticoColor },
    facade: grid({ ...STONE, floorH: 6, period: 6, w0: 2, w1: 3 }),
    parts: [
      { h: 34, roof: ROOF.gray },
      { h: MAIN.blockH, first: true, roof: ROOF.white, facade: mainFront },
      { h: 26, roof: ROOF.gray, facade: grid({ ...STONE, floorH: 6, period: 8, w0: 2, w1: 5 }) },
    ],
    // poly: 미터 사각형 [E0, E1, N0, N1], base · top: 땅에서 잰 벽 아래 · 위 높이(px)
    raised: [
      { poly: [-50, -42.5, -29.7, -25.5], base: MAIN.blockH, top: MAIN.blockH + 7, facade: mainPavilion, roof: ROOF.white },
      { poly: [-50, -42.5, 6.7, 10.8], base: MAIN.blockH, top: MAIN.blockH + 7, facade: mainPavilion, roof: ROOF.white },
      // 열주 윗부분(박공 꼭대기)이 날개 처마보다 높아, 정문 위 가운데만 한 단 높은 덩어리로 올립니다
      { poly: [-46.5, -42.5, -18.6, -0.2], base: MAIN.blockH, top: MAIN.blockH + MAIN.capH, facade: mainPorticoCap, roof: ROOF.white },
      // 탑 정면 가운데 = 열주 가운데 = 정문 자리(화면 기준 좌우 대칭). 정면이 열주보다 2.5m 뒤라 화면에서 왼쪽으로 밀리는 만큼 북쪽으로 1.27m 옮겨 맞춤
      // 탑: sprite — 바닥 텍스처가 아니라 별도 이미지로 올려, 탑 뒤쪽 땅의 캐릭터가 탑에 가려지게 합니다(깊이 = 탑 밑변의 가장 아래 y)
      { poly: [-54, -45, -18.63, 2.37], base: MAIN.blockH, top: MAIN.towerTop, facade: mainTower, roof: ROOF.white, tower: true, sprite: "tower" },
    ],
    flagpoles: [[-48.5, -23.5], [-48.5, -21.8], [-48.5, 3.4]], // 탑 옆 지붕 위 가는 국기 게양대(미터)
  },
  // 역사관 — 흰색 4층, 넓은 창 칸. 화면에 보이는 벽의 맨 아래 한 단은 미네르바 컴플렉스 입구(어두운 유리)(사진 99-history-hall-minerva-road)
  history: {
    h: 32, roof: ROOF.white,
    facade: grid({ ...WHITE, floorH: 7, period: 8, w0: 1, w1: 6, extra: historyMinerva, lower: { floors: 1, wall: "recess", side: "recess", line: "podiumCap", win: "podium", winLight: "podiumLight", winSide: "podiumDark", period: 7, w0: 1, w1: 5 } }),
  },
  // 미네르바 컴플렉스 — 지하 건물. 땅 위에는 유리 천창만(그리기는 campusV2PaintB.js가 따로)
  minerva: { h: 4, facade: () => "glass", roof: ROOF.white },

  // C 구역: 인문과학관 — 아래층 분홍 화강암 + 위층 베이지(사진 06-humanities-front)
  humanities: {
    // 위층은 가로로 긴 창 칸(기둥 사이 넓은 창), 아래 두 층은 분홍 화강암, 맨 위는 넓은 처마
    facade: grid({ ...BEIGE, floorH: 6, period: 9, w0: 1, w1: 7, lower: { ...PINK_LOWER(2), period: 9, w0: 2, w1: 6 } }),
    parts: [{ h: 34, roof: ROOF.green }, { h: 34, roof: ROOF.teal }],
  },

  // D 구역: 법학관 — 흰색 석조풍 고층(사진 99-law-front-entrance-lawn-ref)
  // 대표 특징: 1층 가운데 아치 유리 입구 + 그 위 세로 유리 칸 + 맨 위 작은 삼각 박공
  law: { h: 58, roof: ROOF.green, facade: grid({ ...WHITE, floorH: 6, period: 7, w0: 2, w1: 4, extra: lawFront }) },
  // 국제학사 · 학생회관 — 베이지 석재 고층, 가운데 세로로 청록 유리 탑 + 흰 격자(사진 07-dorm-union-side-law-right-ref)
  union: {
    roof: ROOF.white,
    facade: grid({ ...BEIGE, floorH: 6, period: 8, w0: 3, w1: 5, win: "winBDark", extra: unionGlass }),
    parts: [{ h: 52 }, { h: 52 }, { h: 40 }],
  },
  // 사회과학관 — 흰 · 회색 띠, 층마다 가로로 긴 유리 띠 + 얇은 처마(사진 99-social-side-ref)
  social: { h: 40, roof: ROOF.white, facade: socialBands },

  // E 구역: 사이버관(12/1 다시 그림, 사진 02-cyber-corner-intersection-fins-glass-ref · 02-cyber-cantilever-glass-box-stairs-ref · 02-cyber-front-sign-wall-sculpture-ref).
  // 화면에 보이는 벽은 두 덩어리의 아래쪽 면(둘 다 화면에서 반듯한 가로 면)입니다.
  //   [0] 정문이 있는 덩어리의 아래쪽 면 = 입구 쪽: 위 몸통이 들려 있고(캔틸레버) 그 밑 그늘 + 진회색 기둥 + 옅은 청록 유리 상자(로비), 앞에 넓은 화강석 계단.
  //   [1] 바깥 도로에 닿은 덩어리의 아래쪽 면 = 교차로 쪽: 가운데 큰 유리 커튼월 + 위쪽 세로 루버 + 깊은 네모 창 + 1층 진회색 석재 · 기둥 · 유리.
  cyber: {
    roof: ROOF.gray,
    frontPortico: { out: 0, half: 31, steps: 4, color: () => null, anyGround: true }, // 유리 상자 앞 넓은 화강석 계단(그림만)
    plaza: { signWall: [-30, 24], sculpture: [42, 15] }, // 정면 광장의 화강석 간판 벽 · 은색 금속 조형물(정문에서 화면 px만큼 옆 · 아래)
    parts: [{ h: 56, facade: cyberEntrance }, { h: 56, facade: cyberStreet }],
  },
  // 교수학습개발원 — 분홍 · 베이지 6층, 넓은 처마 지붕(사진 99-tlc-front-facade-stairs)
  // 대표 특징: 분홍 기둥 · 베이지 띠의 격자 안에 넓은 창 + 벽보다 넓은 어두운 처마 + 문 앞 계단
  tlc: { h: 40, roof: ROOF.darkEave, sideSteps: true, facade: grid({ wall: "pinkStone", side: "pinkShade", line: "beige", cap: "canopyTop", capFace: "canopyFace", capShade: "pinkShade", floorH: 6, period: 9, w0: 2, w1: 7, win: "winB", winLight: "glassLight" }) },
  // 외국어연수평가원(사진 99-flta-front-parking)
  flc: { h: 28, roof: ROOF.greenDark, facade: grid({ ...BEIGE, floorH: 6, period: 7, w0: 2, w1: 4 }) },
  // 국제관 — 흰 원통형 벽 + 분홍 아래층 + 노란 포르티코(사진 99-intl-hall-round-wall-parking)
  intl: {
    canopy: "portico",
    facade: grid({ ...WHITE, floorH: 6, period: 7, w0: 2, w1: 4, lower: PINK_LOWER(1) }),
    parts: [{ h: 28, roof: ROOF.gray }, { h: 28, roof: ROOF.white }, { h: 22, roof: ROOF.gray }],
  },
  // 일반대학원 — 아래층 분홍 화강암 + 위층 회색, 처마 지붕(사진 11-CHECK-field-side-building-entrance-winter)
  grad: { h: 28, roof: ROOF.green, facade: grid({ ...GRAY, floorH: 6, period: 6, w0: 2, w1: 4, lower: PINK_LOWER(1) }) },
  // 사진이 없는 건물: 공통 무늬(지붕 색은 항공사진 기준)
  club: { h: 28, roof: ROOF.green, facade: grid({ ...BEIGE, floorH: 6, period: 6, w0: 2, w1: 4 }) },
  faculty: { h: 28, roof: ROOF.gray, facade: grid({ ...GRAY, floorH: 6, period: 6, w0: 2, w1: 4 }) },
  press: { h: 16, roof: ROOF.gray, facade: grid({ ...GRAY, floorH: 6, period: 6, w0: 2, w1: 4 }) },
};

// ── 본관 정면(가운데 블록의 동쪽 면). dx = 정문에서 화면 오른쪽으로 몇 px, v = 벽 바닥선에서 위로 몇 px
// 좌우 대칭: 열주(|dx| ≤ 24) → 날개(1층 기둥 회랑 + 위층 네모 창) → 양 끝 파빌리온(raised) / 그 뒤 가운데에 탑(raised)
// 열주: 기단 2px → 흰 기둥 6개(폭 3px: 밝은 면 2 + 그늘 면 1, 받침 · 기둥머리는 1px씩 넓음) → 가로 띠 → 삼각 박공(둥근 장식 1개).
// vv = 열주 바닥에서 위로 몇 px. 열주는 벽보다 화면 아래로 MAIN.out px 나와 있어, 벽에서는 vv = v + out, 벽 앞 땅에서는 vv = out - (땅 줄 번호).
export function mainPorticoColor(dx, vv) {
  const P = MAIN;
  const band0 = 2 + P.colH, ped0 = band0 + P.bandH, top = ped0 + P.pedH;
  if (vv < 0 || vv >= top) return null;
  if (vv < 2) return dx < -P.half - 1 || dx > P.half ? null : vv === 1 ? "mainColumn" : "mainIvoryMid";
  if (vv < band0) {
    if (dx < -P.half || dx >= P.half) return null;
    const m = (dx + P.half) % P.period; // 0 ~ col-2 기둥 밝은 면, col-1 그늘 면, 나머지 기둥 사이
    if (vv < 4 || vv >= band0 - 2) return m <= P.col || m === P.period - 1 ? (vv === 2 ? "mainIvoryMid" : "mainColumn") : "mainRecess"; // 받침 · 기둥머리
    if (m < P.col - 1) return "mainColumn";
    if (m === P.col - 1) return "mainIvoryMid";
    return vv < 18 && m >= 6 && m <= 8 ? (vv === 17 ? "mainGlassLight" : "mainGlassDark") : vv >= band0 - 9 ? "porticoDeep" : "mainRecess"; // 기둥 사이 안쪽: 그늘 + 아래쪽에 청록 유리문
  }
  if (vv < ped0) {
    if (dx < -P.half - 2 || dx > P.half + 1) return null;
    return vv === band0 ? "mainIvoryMid" : vv === ped0 - 1 ? "mainColumn" : "mainIvory";
  }
  const hw = ((top - vv) / P.pedH) * (P.half + 3);
  const c = dx + 0.5;
  if (Math.abs(c) > hw) return null;
  if (Math.abs(c) > hw - 2.2 || vv === ped0) return "mainColumn";
  if (Math.hypot(c, vv - (ped0 + 5)) < 2.3) return "mainColumn"; // 둥근 장식
  return "mainIvoryShade";
}
function mainFront({ x, v, H, face, door }) {
  if (v >= H - 1) return "mainColumn"; // 처마
  if (v === H - 2) return "mainIvoryMid";
  if (face === "side" || !door) {
    // 좁게 보이는 면(남쪽): 같은 무늬를 한 단계 어둡게
    if (v === 0) return "plinth";
    if (v === H - 3) return x % 2 ? "mainIvoryShade" : "mainIvoryMid";
    const fv = (v - 1) % MAIN.floor;
    if (fv === MAIN.floor - 1) return "mainIvoryMid";
    return fv >= 2 && fv <= 5 && ((x % 6) + 6) % 6 >= 3 ? "mainGlassDark" : "mainIvoryShade";
  }
  const dx = x - door.x;
  const p = mainPorticoColor(dx, v + MAIN.out);
  if (p) return p;
  if (v === 0) return "mainIvoryShade";
  if (v === H - 3) return x % 2 ? "mainIvoryMid" : "mainIvory"; // 얇은 난간
  const m = (((dx % MAIN.wing) + MAIN.wing) % MAIN.wing);
  if (v < 20) {
    // 1~2층: 기둥 회랑(열주 반복) — 아이보리 기둥 사이에 세로로 긴 청록 유리(가운데 열주의 짙은 그늘과 구분되게 한 단계 밝게)
    if (v >= 18) return v === 19 ? "mainIvory" : "mainIvoryMid";
    if (m < 2) return "mainIvory";
    if (m === 2) return "mainIvoryMid";
    if (v >= 15) return "mainIvoryShade";
    return m >= 4 && m <= 6 ? (v === 14 ? "mainGlassLight" : "mainGlassDark") : "mainIvoryShade";
  }
  // 위층 2개 층: 네모난 청록 창 한 줄씩
  const fv = (v - 20) % 8;
  if (v >= 36) return "mainIvoryMid";
  if (fv === 7) return "mainIvoryMid";
  if (fv >= 2 && fv <= 5 && m >= 3 && m <= 6) return fv === 2 ? "mainGlassLight" : "mainGlass";
  return "mainIvory";
}
// 정문 위 가운데 덩어리: 박공 꼭대기가 이어지는 벽(열주 색 함수를 벽 높이만큼 올려 이어 그림)
function mainPorticoCap({ x, v, H, face, cx }) {
  if (face === "side") return v >= H - 1 ? "mainColumn" : "mainIvoryShade";
  return mainPorticoColor(x - cx, v + MAIN.blockH + MAIN.out) ?? (v >= H - 1 ? "mainColumn" : v === H - 2 ? "mainIvoryMid" : "mainIvory");
}
// 양 끝 파빌리온(날개보다 한 단 높은 네모 덩어리): 창 한 줄 + 처마
function mainPavilion({ x, v, H, face }) {
  if (v >= H - 1) return "mainColumn";
  if (v === H - 2) return "mainIvoryMid";
  const side = face === "side";
  if (v >= 1 && v <= 3 && ((x % 5) + 5) % 5 >= 2 && ((x % 5) + 5) % 5 <= 3) return side ? "mainGlassDark" : "mainGlass";
  return side ? "mainIvoryShade" : "mainIvory";
}
// 탑(열주 뒤 가운데, 땅에서 약 12층): 양 모서리 석재 기둥 + 가운데 6칸의 "세로 기둥띠 + 청록 유리 세로 줄" + 맨 위 크라운(세로 기둥 줄) + 남색 마크 · 간판 띠 + 처마.
// dx = 탑 정면 가운데에서 화면 오른쪽으로 몇 px, half = 정면 폭의 절반
function mainTower({ x, v, H, face, cx, half }) {
  if (v >= H - 1) return "mainColumn";
  if (v === H - 2) return "mainIvoryMid";
  const crown0 = H - 17, sign0 = H - 7;
  if (face === "side") {
    const m = ((x % 6) + 6) % 6;
    if (v >= sign0) return "mainIvoryShade";
    if (v >= crown0) return v === crown0 ? "mainIvoryMid" : m < 2 ? "mainIvoryMid" : "mainRecess";
    if (m < 2 || v % 6 === 5) return "mainIvoryShade";
    return "mainGlassDark";
  }
  const dx = x - cx;
  if (v >= sign0) {
    // 꼭대기 정면: 남색 학교 마크(왼쪽 둥근 점) + 남색 간판 띠(글자는 밝은 점으로만)
    if (dx >= -19 && dx <= -16 && v <= H - 3) return (dx === -19 || dx === -16) && (v === sign0 || v === H - 3) ? "mainIvory" : "mainNavy";
    if (dx >= -13 && dx <= 17 && v >= sign0 + 1 && v <= H - 4) return v === sign0 + 2 && dx % 3 === 0 && dx > -12 && dx < 16 ? "mainIvory" : "mainNavy";
    return "mainIvory";
  }
  const pier = Math.abs(dx) > half - 6;
  if (v >= crown0) {
    // 크라운: 한 단 들어간 최상층 — 세로 기둥 줄 + 그늘
    if (v === crown0) return "mainColumn";
    if (v === crown0 + 1) return "mainIvoryMid";
    if (pier) return "mainIvory";
    return (((dx + half) % 5) + 5) % 5 < 2 ? "mainColumn" : "mainRecess";
  }
  if (pier) return v % 6 === 5 ? "mainIvoryMid" : Math.abs(dx) === half - 6 ? "mainIvoryMid" : "mainIvory";
  const m = (((dx + half - 6) % 10) + 10) % 10; // 0~2 세로 기둥띠, 3~9 유리
  if (m < 2) return "mainIvory";
  if (m === 2) return "mainIvoryMid";
  if (v % 6 === 5) return "mainIvoryMid"; // 층 띠(층당 6px — 몸통 10개 층 + 크라운 2개 층 = 보이는 층 12층)
  return m === 6 ? "mainGlassLight" : v % 6 === 4 ? "mainGlassLight" : "mainGlass";
}
// 미네르바 입구(역사관 동쪽 면 아래 꺼진 마당, 사진 16-minerva-glass-wall-deck-stairs-ref · 16-history-minerva-entrance-overview).
// 마당 안쪽 벽 = 미네르바 1층 유리벽: 진한 청록 유리 + 세로 멀리온 + 가운데 유리문 2짝 + 안쪽 불빛 점. 그 위 흰 띠에 금색 "MINERVA COMPLEX" 글자, 그 위가 역사관 흰 벽.
const ME = MINERVA_ENTRANCE_M;
const MINERVA_CX = Math.round(toWorld([ME.wallE, ME.center[1]])[0]); // 유리벽 가운데의 화면 x
const MINERVA_HALF = Math.round((ME.wallE - ME.center[0]) * Math.tan((ME.half * Math.PI) / 180) * 3.64); // 마당이 벽에 닿는 폭의 절반(px)
const GLYPHS = {
  M: ["10001", "11011", "10101", "10001", "10001"], I: ["1", "1", "1", "1", "1"], N: ["1001", "1101", "1011", "1001", "1001"], E: ["111", "100", "110", "100", "111"],
  R: ["110", "101", "110", "101", "101"], V: ["101", "101", "101", "101", "010"], A: ["010", "101", "111", "101", "101"], C: ["011", "100", "100", "100", "011"],
  O: ["010", "101", "101", "101", "010"], P: ["110", "101", "110", "100", "100"], L: ["100", "100", "100", "100", "111"], X: ["101", "101", "010", "101", "101"], " ": ["00", "00", "00", "00", "00"],
};
// "MINERVA COMPLEX"를 3×5 픽셀 글자로(가로 60px): cols[x] = 그 열의 5줄 비트
const SIGN_COLS = (() => {
  const cols = [];
  for (const ch of "MINERVA COMPLEX") { const g = GLYPHS[ch]; for (let i = 0; i < g[0].length; i++) cols.push(g.map((row) => row[i] === "1")); cols.push([false, false, false, false, false]); }
  cols.pop();
  return cols;
})();
export function minervaGlass(x, h, hash) {
  // h: 마당 바닥에서 위로 몇 px
  const dx = x - MINERVA_CX;
  if (Math.abs(dx) <= 5) return dx === 0 ? "doorGap" : Math.abs(dx) === 5 ? "podiumLine" : h >= 12 ? "podiumLine" : "doorGlass"; // 유리문 2짝
  if (((dx % 4) + 4) % 4 === 0) return "podiumLine";
  if (hash(x, h + 77) > 0.965) return "tunnelLamp"; // 안쪽 불빛
  return h % 6 === 0 ? "podiumLight" : "podium";
}
// 역사관 벽 무늬에 더하는 부분: 동쪽 면(넓게 보이는 면) 아래 = 미네르바 유리벽 + 흰 띠의 금색 글자, 남쪽 면(좁게 보이는 면) 아래 = 분수 수반 쪽 미네르바 유리 띠
const SIGN_V0 = 8; // 글자 띠가 시작하는 높이(벽 바닥선에서 위로 px)
function historyMinerva({ x, v, face, hash }) {
  if (face === "side") return v >= 1 && v <= 7 ? (x % 3 === 0 ? "podiumLine" : v === 4 ? "podiumLight" : "podium") : v === 8 ? "eave" : null;
  const dx = x - MINERVA_CX;
  if (v >= 1 && v < SIGN_V0 && Math.abs(dx) <= MINERVA_HALF) return minervaGlass(x, v + ME.depthPx, hash);
  const half = Math.floor(SIGN_COLS.length / 2) + 3;
  if (v >= SIGN_V0 && v <= SIGN_V0 + 6 && Math.abs(dx) <= half) {
    const col = SIGN_COLS[dx + Math.floor(SIGN_COLS.length / 2)], row = SIGN_V0 + 5 - v; // row 0 = 글자 맨 윗줄
    return col && row >= 0 && row < 5 && col[row] ? "gold" : "eave";
  }
  return null;
}

// 법학관(사진 99-law-front-entrance-lawn-ref): 문 위 둥근 아치 유리 + 그 위 가운데 세로 유리 칸 + 맨 위 작은 삼각 박공
function lawFront({ x, y, v, H, face, door }) {
  if (face !== "front" || !door) return null;
  const dx = x - door.x, u = door.y - y;
  if (Math.abs(dx) > 10) return null;
  // 맨 위 작은 삼각 박공(벽 맨 위 처마 바로 아래)
  if (v >= H - 12 && v <= H - 3) {
    const hw = (H - 3 - v) * 1.15;
    if (Math.abs(dx) <= hw) return v === H - 12 ? "eaveShade" : Math.abs(dx) > hw - 1.6 ? "column" : "stoneWallShade";
  }
  if (u < 0) return null;
  if (u <= 19) {
    // 아치 입구: 양옆 흰 기둥 + 위쪽 반원 유리(흰 테두리)
    if (Math.abs(dx) > 9) return null;
    if (Math.abs(dx) >= 8) return u >= 11 ? null : "column";
    if (u < 11) return dx % 4 === 0 ? "podiumLine" : "podium";
    const r = Math.hypot(dx, u - 11);
    if (r > 8.4) return null;
    if (r > 6.6 || u === 11) return "column";
    return dx === 0 ? "glassBand" : "topGlass";
  }
  // 가운데 세로 유리 칸(층마다 흰 띠)
  if (Math.abs(dx) <= 6 && v < H - 14) return Math.abs(dx) === 6 ? "wallShade" : v % 6 === 0 ? "glassBand" : dx % 4 === 0 ? "mullion" : "glass";
  return null;
}
// 사회과학관(사진 99-social-side-ref): 층마다 가로로 이어진 유리 띠(3px) + 흰 띠 + 얇은 처마 선. 창을 점으로 나누지 않습니다.
function socialBands({ x, v, H, face }) {
  const side = face === "side";
  if (v >= H - 1) return "eave";
  if (v === H - 2) return "eaveFace";
  if (v < 1) return "plinth";
  const fv = (v - 1) % 7;
  if (fv === 6) return "eave"; // 얇은 처마 선
  if (fv === 5) return side ? "wallShade" : "eaveShade"; // 처마 아래 그늘
  if (fv >= 2) return side ? "winBDark" : x % 14 === 0 ? "wallWhite" : fv === 4 ? "glassLight" : "glass";
  return side ? "wallShade" : "wallWhite";
}
// 국제학사 · 학생회관(사진 07-dorm-union-side-law-right-ref): 베이지 벽 가운데 세로 청록 유리 탑(흰 격자).
// 문이 있는 덩어리는 문 위로, 다른 덩어리는 넓은 면의 모서리에서 조금 들어간 자리에 세웁니다.
function unionGlass({ x, y, v, H, face, door, part, cornerX }) {
  if (face !== "front" || v > H - 3) return null;
  let dx, from;
  if (part === 1 && door) { dx = x - door.x; from = door.y - y >= 13; }
  else { dx = x - (cornerX + 30); from = v >= 4; }
  if (!from || Math.abs(dx) > 9) return null;
  if (Math.abs(dx) === 9) return "beigeShade";
  if (Math.abs(dx) === 8 || dx === 0 || v % 6 === 0) return "glassBand";
  return (v + dx) % 5 === 0 ? "podiumLight" : "podium";
}
// ── 사이버관. 층 높이 7px × 8층 = 56px. 벽 = 회백색 석재 타일(가로 7px · 세로 8px마다 줄눈) + 깊게 들어간 네모 창(창 위 · 왼쪽 1px 그늘로 깊이 표현)
const CY = { floor: 7, liftH: 15 };
function cyberTile(x, v) {
  return v % CY.floor === CY.floor - 1 || ((x % 8) + 8) % 8 === 0 ? "cyJoint" : "cyWall";
}
// 깊은 네모 창: 한 칸(가로 8px) 안에 창 4×4px, 위 · 왼쪽에 그늘 1px, 아래에 밝은 창턱 1px
function cyberPunch(x, v) {
  const m = ((x % 8) + 8) % 8, fv = v % CY.floor;
  if (m >= 3 && m <= 6 && fv >= 1 && fv <= 4) return fv === 4 || m === 3 ? "cyWinDeep" : "cyWin";
  if (m >= 3 && m <= 6 && fv === 0) return "cyWinSill";
  return cyberTile(x, v);
}
// [0] 입구 쪽 면. px0 · px1 = 이 덩어리의 화면 x 범위
function cyberEntrance({ x, v, H, door, px0, px1 }) {
  if (v >= H - 1) return "cyWinSill"; // 지붕 난간
  if (v === H - 2) return "cyShade";
  const dx = door ? x - door.x : x - (px0 + px1) / 2;
  if (v <= CY.liftH) {
    // 아래 두 층: 왼쪽은 옆에 붙은 진회색 석재 덩어리, 나머지는 위 몸통이 들려 비어 있는 자리(어두운 천장 그늘) + 진회색 기둥 2개 + 옅은 청록 유리 상자
    if (x < px0 + 20) return v % 5 === 4 || x % 9 === 0 ? "cyStoneDark" : "cyStone";
    if (v === CY.liftH) return "cySoffitEdge"; // 들린 몸통의 밑면 모서리(밝은 선)
    if (dx === -37 || dx === -36 || dx === 37 || dx === 38) return v < 2 ? "cyStoneDark" : "cyStone"; // 기둥
    if (dx >= -33 && dx <= 33 && v <= 11) {
      // 유리 상자: 큰 유리판 격자(가로 6px · 세로 5px) + 밝은 틀
      if (v === 11 || v === 0) return "cyBoxLine";
      const mx = ((dx + 33) % 6 + 6) % 6;
      if (mx === 0 || v === 6) return "cyBoxLine";
      return (Math.floor((dx + 33) / 6) + (v > 6 ? 1 : 0)) % 3 === 0 ? "cyBoxLight" : v < 3 ? "cyBoxDark" : "cyBox";
    }
    return v >= 12 ? "cySoffit" : "cyStoneDark"; // 천장 그늘 · 유리 상자 옆 어두운 안쪽
  }
  // 몸통: 왼쪽 40%는 층마다 가로 유리 띠 + 진회색 가로 줄(모서리), 오른쪽은 석재 타일 + 깊은 네모 창
  const u = v - CY.liftH - 1;
  if (x < px0 + (px1 - px0) * 0.4) {
    const fv = u % CY.floor;
    if (x === Math.floor(px0 + (px1 - px0) * 0.4) - 1) return "cyShade";
    if (fv === CY.floor - 1) return "cyStoneDark";
    if (fv >= 2 && fv <= 4) return x % 5 === 0 ? "cyCurtainDark" : fv === 4 ? "cyCurtainLight" : "cyCurtain";
    return "cyWall";
  }
  return cyberPunch(x, u);
}
// [1] 교차로 쪽 면
function cyberStreet({ x, v, H, hash, px0, px1 }) {
  if (v >= H - 1) return "cyWinSill";
  if (v === H - 2) return "cyShade";
  const mid = Math.round((px0 + px1) / 2), dx = x - mid;
  if (v <= 10) {
    // 1층: 진회색 석재 + 밝은 기둥 사이 어두운 유리
    if (v === 10) return "cySoffitEdge";
    if (v === 0) return "cyStoneDark";
    const m = ((x - px0) % 14 + 14) % 14;
    if (m < 3) return "cyWall";
    return v >= 8 ? "cyStone" : m === 8 ? "cyStoneDark" : "cyWinDeep";
  }
  const u = v - 11;
  // 가운데 여러 층에 걸친 큰 유리 커튼월: 청록 유리 2단계 + 반사 점 + 가는 멀리온 + 층 선
  if (Math.abs(dx) <= 15 && v <= H - 9) {
    if (Math.abs(dx) === 15) return "cyShade";
    if (u % CY.floor === CY.floor - 1) return "cyCurtainDark";
    if (((dx + 15) % 5) === 0) return "cyCurtainDark";
    return hash(x, v) > 0.975 ? "cyBoxLine" : (Math.floor((dx + 15) / 5) + Math.floor(u / CY.floor)) % 2 ? "cyCurtainLight" : "cyCurtain";
  }
  // 왼쪽 위 4개 층: 회색 세로 루버(차양 핀)가 층마다 엇갈림
  if (dx < -15 && v >= H - 31) {
    const floor = Math.floor(u / CY.floor), fv = u % CY.floor;
    if (fv === CY.floor - 1) return "cyJoint";
    return ((x + floor * 2) % 4 + 4) % 4 < 2 ? "cyFin" : "cyFinDark";
  }
  return cyberPunch(x, u);
}

export const wallColor = (spec, part, ctx) => (part.facade ?? spec.facade)(ctx);
export { LIB_H, ROOF, WHITE, BEIGE, STONE, GRAY, PINK_LOWER, grid };
