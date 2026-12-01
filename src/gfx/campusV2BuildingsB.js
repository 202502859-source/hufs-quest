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

export const B_BUILDINGS = {
  // 표본 구역
  library: {
    h: LIB_H, facade: libraryWall,
    roof: { ...ROOF.white, features: { panels: [[-6, 1, -164, -160], [4, 11, -164, -160], [14, 21, -164, -160], [24, 31, -164, -160]], units: [[30, 36, -177, -172], [4, 9, -184, -180]] } },
  },
  // A 구역: 정문안내실 — 낮은 단층, 회색 석재 벽 + 넓은 창, 흰 평지붕 슬래브(사진 03-gatehouse-front-corner)
  gatehouse: { h: 13, facade: grid({ ...GRAY, floorH: 9, period: 8, w0: 1, w1: 6, win: "podium", winLight: "podiumLight", winSide: "podiumDark", capShade: "eaveShade" }), roof: ROOF.white },

  // B 구역: 본관 — 밝은 석재. 북쪽 동 · 12층 탑 · 남쪽 동. 탑의 넓은 면(동쪽 정면) 아래에 열주(기둥 + 삼각 박공)(사진 05-main-front-roundabout)
  main: {
    frontSteps: { half: 31, rows: 4 }, // 열주 앞 넓은 계단(그림만)
    facade: grid({ ...STONE, floorH: 6, period: 6, w0: 2, w1: 3 }),
    parts: [
      { h: 34, roof: ROOF.gray },
      // 12층 탑: 열주보다 높고 더 밝은 석재, 가운데는 세로로 이어진 창 줄(사진 05-main-front-stairs)
      { h: 76, tower: true, roof: ROOF.white, facade: grid({ wall: "towerWall", side: "towerShade", line: "towerLine", cap: "stoneWallLight", capFace: "stoneWall", floorH: 6, period: 7, w0: 2, w1: 4, win: "towerWin", winLight: "winBLight", extra: mainPortico }) },
      { h: 34, roof: ROOF.gray },
    ],
  },
  // 역사관 — 흰색 4층, 넓은 창 칸. 화면에 보이는 벽의 맨 아래 한 단은 미네르바 컴플렉스 입구(어두운 유리)(사진 99-history-hall-minerva-road)
  history: {
    h: 32, roof: ROOF.white,
    facade: grid({ ...WHITE, floorH: 7, period: 8, w0: 1, w1: 6, lower: { floors: 1, wall: "recess", side: "recess", line: "podiumCap", win: "podium", winLight: "podiumLight", winSide: "podiumDark", period: 7, w0: 1, w1: 5 } }),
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

  // E 구역: 사이버관 — 회색 석재, 층마다 어두운 창 띠, 위쪽 세로 루버, 아래 두 층은 유리(사진 02-cyber-front)
  cyber: {
    roof: ROOF.gray,
    facade: grid({ ...GRAY, floorH: 6, ribbon: true, period: 10, win: "winBDark", winLight: "winB", extra: cyberFront, lower: { floors: 2, wall: "podium", side: "podiumDark", line: "podiumLine", ribbon: true, period: 8, win: "podium", winLight: "podiumLight", winSide: "podiumDark" } }),
    parts: [{ h: 45 }, { h: 45 }],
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

// 본관 정면 열주(사진 05-main-colonnade-front-close · 05-main-front-stairs): 문 좌우로 흰 기둥 6개(밝은 세로 줄 + 사이 그늘) → 기둥머리 → 띠 → 삼각 박공.
// 벽 바닥선이 화면에서 기울어 있어도 열주는 똑바로 서게, 문 바닥 높이(door.y)를 기준으로 화면 위쪽으로 잽니다.
// 기준보다 아래에 남는 벽(문 왼쪽)은 열주 앞 넓은 계단으로 그립니다. 기둥 사이는 유리색이 아닌 따뜻한 그늘 색입니다.
// 크기(12/1 3차): 폭 = 탑 정면 벽 폭(약 170px)의 약 1/3, 기둥 높이 = 창 줄 약 5~6개(실제 건물의 2개 층 높이 열주처럼 탑 아래쪽을 크게 차지)
export const PORTICO = { half: 27, period: 10, col: 4, colH: 34, bandH: 5, pedH: 16 };
function mainPortico({ x, y, v, face, door }) {
  if (face !== "front" || !door) return null;
  const P = PORTICO;
  const dx = x - door.x;
  if (Math.abs(dx) > P.half + 4) return null;
  const u = door.y - y; // 문 바닥에서 화면 위로 몇 px
  const band0 = P.colH, ped0 = band0 + P.bandH, top = ped0 + P.pedH;
  if (u >= top) return null;
  if (u < 0) {
    // 열주 앞 넓은 계단: 밝은 디딤판 + 어두운 챌면, 양 끝은 낮은 옆벽
    if (Math.abs(dx) > P.half + 2) return null;
    if (Math.abs(dx) > P.half) return "graniteLight";
    return v === 0 ? "graniteDark" : -u % 3 === 1 ? "graniteLight" : -u % 3 === 2 ? "granite" : "graniteDark";
  }
  if (u < band0) {
    if (Math.abs(dx) > P.half) return null;
    if (u < 2) return u === 1 ? "column" : "columnShade"; // 기단
    const m = (((dx + P.half) % P.period) + P.period) % P.period; // 0 ~ col-2 기둥(밝음), col-1 기둥 그늘, 나머지 기둥 사이 그늘
    if (u >= band0 - 3) return m <= P.col || m === P.period - 1 ? "column" : "columnShade"; // 기둥머리(양옆으로 1px 넓음)
    if (u < 4) return m <= P.col || m === P.period - 1 ? "columnShade" : "porticoShade"; // 기둥 받침
    if (m < P.col - 1) return "column";
    if (m === P.col - 1) return "columnShade";
    return u >= band0 - 10 ? "porticoDeep" : "porticoShade";
  }
  if (u < ped0) {
    if (Math.abs(dx) > P.half + 2) return null; // 띠(엔타블러처): 기둥보다 양옆으로 2px 넓음
    return u === band0 ? "columnShade" : u === ped0 - 1 ? "column" : "pediment";
  }
  // 삼각 박공: 밝은 테두리 + 안쪽 한 단 어두운 면 + 가운데 둥근 문장 점
  const hw = ((top - u) / P.pedH) * (P.half + 4);
  if (Math.abs(dx) > hw) return null;
  if (Math.abs(dx) > hw - 2.5 || u === ped0) return "column";
  if (Math.abs(dx) <= 1.5 && u >= ped0 + 4 && u <= ped0 + 6) return "porticoShade";
  return "columnShade";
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
// 사이버관(사진 02-cyber-front): 맨 위 두 층은 세로 루버(밝은 세로 줄), 문 위로는 세로 유리 칸, 그 밖은 콘크리트 기둥 격자
function cyberFront({ x, y, v, H, face, door }) {
  if (face !== "front") return null;
  if (v >= H - 15 && v <= H - 4) return x % 3 === 0 ? "grayFin" : "winBDark";
  if (door && Math.abs(x - door.x) <= 6 && door.y - y >= 12) return Math.abs(x - door.x) === 6 ? "grayFin" : v % 6 === 0 ? "glassBand" : (x - door.x) % 3 === 0 ? "mullion" : "glass";
  if (v >= 13 && x % 10 === 0) return "grayFin"; // 콘크리트 기둥
  return null;
}

export const wallColor = (spec, part, ctx) => (part.facade ?? spec.facade)(ctx);
export { LIB_H, ROOF, WHITE, BEIGE, STONE, GRAY, PINK_LOWER, grid };
