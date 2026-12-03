// HUD 배치(src/ui/hudLayout.js): 오른쪽 위 미니맵 + 일일 퀘스트 창(11/27 PM 결정: 이종헌). 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DAILY_BEFORE,
  DAILY_BODY_ALPHA,
  DAILY_FONT,
  DAILY_GAP,
  DAILY_SHRINK,
  DAILY_STAMP,
  DAILY_TAB_ALPHA,
  DAILY_TEXT_ALPHA,
  DAILY_TEXT_STROKE,
  DAILY_STAMP_COUNT,
  HUD_TOP_GAP,
  MARGIN,
  MINIMAP,
  PANEL_SHADOW,
  dailyPanelSize,
  hudButtonRowRect,
  hudSideLayout,
  langButtonsRect,
  loadDailyCollapsed,
  saveDailyCollapsed,
  statusRect,
} from "../src/ui/hudLayout.js";
import { PLACEHOLDER_FIT, SEARCH_BAR, SEARCH_BAR_BEFORE, fitPlaceholderPx, searchBarBottom } from "../src/ui/searchBarLayout.js";
import { rectGap } from "../src/ui/firstScreen.js";
import { WORLD_H, WORLD_W } from "../src/data/campusV2.js";
import { STAMP_RALLY_STOPS } from "../shared/stampRally.js";
import { stampText } from "../src/ui/stampMark.js";

const mapAspect = WORLD_H / WORLD_W;
// PC 960×540, 지금 미리보기 700×657(PC 모드: 게임 960×540을 0.73배로 보임), 휴대폰 가로 844×390(게임 1169×540)
const SCREENS = [
  { name: "PC 960×540", W: 960, H: 540, touch: false, displayScale: 1 },
  { name: "미리보기 700×657", W: 960, H: 540, touch: false, displayScale: 700 / 960 },
  { name: "휴대폰 가로 844×390(12/3 게임 ×0.9)", W: 1052, H: 486, touch: true, displayScale: 844 / 1052 },
  { name: "휴대폰 16:9 667×375(12/3 게임 ×0.9)", W: 864, H: 486, touch: true, displayScale: 667 / 864 },
];
const CASES = [
  { guest: false, collapsed: false },
  { guest: false, collapsed: true },
  { guest: true, collapsed: false },
  { guest: true, collapsed: true },
];
const layout = (sc, c) => hudSideLayout({ ...sc, ...c, mapAspect, tabWidth: 110 });
const withShadow = (r) => ({ ...r, w: r.w + PANEL_SHADOW, h: r.h + PANEL_SHADOW });
const panels = (L) => [
  { name: "미니맵", ...withShadow({ x: L.minimap.x, y: L.minimap.y, w: L.minimap.panelW, h: L.minimap.panelH }) },
  { name: "일일 퀘스트 창", ...withShadow({ x: L.daily.x, y: L.daily.y, w: L.daily.w, h: L.daily.h }) },
];
const searchRect = (sc) => {
  const w = Math.max(160, sc.W - SEARCH_BAR.left - SEARCH_BAR.rightGap);
  return { x: SEARCH_BAR.left, y: SEARCH_BAR.top, w, h: searchBarBottom(sc) - SEARCH_BAR.top };
};

test("미니맵 7% 줄임(11/27 오후): PC 232 → 216px, 휴대폰 194 → 180px, 점 · 이름표는 그대로, 세로는 맵 비율대로", () => {
  assert.deepEqual([MINIMAP.pc.width, MINIMAP.touch.width], [216, 180]);
  assert.equal(MINIMAP.pc.width, Math.round(232 * 0.93));
  assert.equal(MINIMAP.touch.width, Math.round(194 * 0.93));
  assert.deepEqual([MINIMAP.pc.dot, MINIMAP.touch.dot, MINIMAP.pc.label, MINIMAP.touch.label], [1.2, 1, 8, 8]);
  for (const sc of SCREENS) assert.equal(layout(sc, CASES[0]).minimap.mapH, Math.round((sc.touch ? 180 : 216) * mapAspect));
});

test("일일 퀘스트 창 7% 줄임: 폭 · 높이 · 간격 · 도장 반지름(PC 17 → 16, 휴대폰 13 → 12), 글자는 최대 1px만 줄이고 10px 이상", () => {
  assert.equal(DAILY_SHRINK, 0.93);
  assert.deepEqual([DAILY_STAMP.pc.radius, DAILY_STAMP.touch.radius], [16, 12]);
  assert.deepEqual(DAILY_STAMP.pc.gap, Math.round(DAILY_BEFORE.stamp.pc.gap * 0.93));
  assert.equal(DAILY_GAP, Math.round(DAILY_BEFORE.gap * 0.93));
  for (const [key, before] of Object.entries(DAILY_BEFORE.font)) {
    assert.ok(DAILY_FONT[key] >= 10 && before - DAILY_FONT[key] <= 1 && DAILY_FONT[key] <= before, `${key}: ${before} → ${DAILY_FONT[key]}`);
  }
  // 예전 크기(7% 줄이기 전: PC 292×86 · 게스트 102, 휴대폰 245×78 · 게스트 94)의 93% ± 2px
  const BEFORE = { pc: { w: 292, h: 86, hGuest: 102 }, touch: { w: 245, h: 78, hGuest: 94 } };
  for (const touch of [false, true]) {
    const mini = (touch ? MINIMAP.touch.width : MINIMAP.pc.width) + 16;
    const d = dailyPanelSize({ touch, guest: false, collapsed: false, minimapPanelWidth: mini, tabWidth: 110 });
    const g = dailyPanelSize({ touch, guest: true, collapsed: false, minimapPanelWidth: mini, tabWidth: 110 });
    const b = touch ? BEFORE.touch : BEFORE.pc;
    assert.ok(Math.abs(d.w - b.w * 0.93) <= 2, `폭 ${b.w} → ${d.w}`);
    assert.ok(Math.abs(d.h - b.h * 0.93) <= 2 && d.h < b.h, `높이 ${b.h} → ${d.h}`);
    assert.ok(Math.abs(g.h - b.hGuest * 0.93) <= 2 && g.h < b.hGuest, `게스트 높이 ${b.hGuest} → ${g.h}`);
  }
});

test("펼친 창 모양: 제목 탭은 불투명, 본문 바탕만 반투명(0.55), 글자 · 도장은 불투명 + 1px 어두운 테두리. HudScene이 이 상수를 씀", () => {
  assert.equal(DAILY_BODY_ALPHA, 0.55);
  assert.equal(DAILY_TAB_ALPHA, 1);
  assert.equal(DAILY_TEXT_ALPHA, 1);
  assert.deepEqual(DAILY_TEXT_STROKE, { color: "#0a1020", px: 1 });
  const hud = readFileSync(new URL("../src/scenes/HudScene.js", import.meta.url), "utf8");
  assert.match(hud, /fillStyle\(COLOR\.fill, DAILY_BODY_ALPHA\)/, "본문 바탕이 DAILY_BODY_ALPHA로 칠해짐");
  assert.match(hud, /drawPanel\(g, -w, 0, w, tabH, \{ border: COLOR\.line, alpha: DAILY_TAB_ALPHA \}\)/, "제목 탭은 DAILY_TAB_ALPHA");
  assert.match(hud, /strokeThickness: DAILY_TEXT_STROKE\.px \* 2/);
  assert.match(hud, /\.setAlpha\(DAILY_TEXT_ALPHA\)/);
  // 상세 창(본문을 눌렀을 때)은 그대로: questOverlay는 이 상수를 쓰지 않음
  const overlay = readFileSync(new URL("../src/ui/questOverlay.js", import.meta.url), "utf8");
  assert.doesNotMatch(overlay, /DAILY_BODY_ALPHA|opacity/);
});

test("오른쪽 위: 미니맵 오른쪽 선 = 화면 폭 − MARGIN, 위쪽 = 검색창 · KO/EN 아래 끝 + 8px, 일일 퀘스트 창은 미니맵 바로 아래(DAILY_GAP) · 오른쪽 선 같음", () => {
  for (const sc of SCREENS) {
    for (const c of CASES) {
      const L = layout(sc, c);
      const lang = langButtonsRect(sc.W);
      const bottom = Math.max(searchBarBottom(sc), lang.y + lang.h + PANEL_SHADOW);
      assert.equal(L.minimap.x + L.minimap.panelW, sc.W - MARGIN, sc.name);
      assert.equal(L.minimap.y, bottom + HUD_TOP_GAP, sc.name);
      assert.equal(L.daily.y, L.minimap.y + L.minimap.panelH + DAILY_GAP, sc.name);
      assert.equal(L.daily.x + L.daily.w, sc.W - MARGIN, `${sc.name}: 일일 퀘스트 창 오른쪽 선`);
    }
  }
  // 휴대폰은 검색창이 실제 화면 44px 이상이라 게임 좌표로 더 높음 → 미니맵도 그만큼 아래
  assert.ok(searchBarBottom(SCREENS[2]) > searchBarBottom(SCREENS[0]));
  assert.equal(searchBarBottom(SCREENS[2]), SEARCH_BAR.top + SEARCH_BAR.minTouchPx / (844 / 1052));
});

test("오른쪽 HUD가 질문창 · KO/EN 버튼 · 상태창과 안 겹침", () => {
  for (const sc of SCREENS) {
    for (const c of CASES) {
      for (const p of panels(layout(sc, c))) {
        for (const o of [{ name: "질문창", ...searchRect(sc) }, { name: "KO/EN", ...withShadow(langButtonsRect(sc.W)) }, { name: "상태창", ...statusRect(c.guest) }]) {
          assert.ok(rectGap(p, o) >= 0 && !(p.x < o.x + o.w && o.x < p.x + p.w && p.y < o.y + o.h && o.y < p.y + p.h), `${sc.name}: ${p.name}이(가) ${o.name}과(와) 겹침`);
        }
      }
    }
  }
});

test("펼친 · 접힌 일일 퀘스트 창이 오른쪽 아래 N 버튼 줄과 안 겹침(학생 · 게스트, 8px 여유)", () => {
  for (const sc of SCREENS) {
    const row = hudButtonRowRect(sc);
    for (const c of CASES) {
      for (const p of panels(layout(sc, c))) assert.ok(rectGap(p, row) >= 8, `${sc.name} ${c.guest ? "게스트" : "학생"} ${c.collapsed ? "접힘" : "펼침"}: ${p.name}과 버튼 줄 ${rectGap(p, row)}px`);
    }
  }
});

test("일일 퀘스트 창: PC · 휴대폰 모두 낮고 넓은 모양(도장 4칸이 글자 오른쪽 한 줄), 도장 크기는 PC 16 · 휴대폰 12, 접히면 오른쪽 끝에 탭만", () => {
  for (const touch of [false, true]) {
    for (const guest of [false, true]) {
      const minimapPanelWidth = (touch ? MINIMAP.touch.width : MINIMAP.pc.width) + 16;
      const d = dailyPanelSize({ touch, guest, collapsed: false, minimapPanelWidth, tabWidth: 110 });
      const { x, y, radius, gap } = d.rows.stamps;
      assert.equal(radius, touch ? DAILY_STAMP.touch.radius : DAILY_STAMP.pc.radius);
      assert.equal(radius, touch ? 12 : 16);
      const last = x + (DAILY_STAMP_COUNT - 1) * (radius * 2 + gap);
      assert.ok(x - radius > d.rows.rallyLabel.x + 80, "도장이 글자 오른쪽에 있음");
      assert.ok(last + radius <= d.w - 6, `도장 칸이 창(${d.w}px) 밖으로 나감`);
      assert.ok(y - radius >= d.tabH && y + radius < d.rows.quizLabel.y, "도장 줄 아래에 일일 퀴즈 줄");
      assert.ok(d.w >= minimapPanelWidth, "창 폭이 미니맵 이상(넓으면 왼쪽으로 더 나감)");
      assert.equal(Boolean(d.rows.note), guest);
      assert.ok(!guest || d.rows.note.y + DAILY_FONT.note <= d.h);
    }
  }
  const L = layout(SCREENS[0], { guest: false, collapsed: true });
  assert.equal(L.daily.rows, null);
  assert.deepEqual([L.daily.w, L.daily.x + L.daily.w], [110, 960 - MARGIN], "접힌 탭은 오른쪽 선에 붙음");
});

test("글자 크기: 새 HUD 글자는 기존 HUD 작은 글자(12~13px) 이하", () => {
  assert.ok(DAILY_FONT.title <= 13 && DAILY_FONT.row <= 12 && DAILY_FONT.small <= 12 && DAILY_FONT.note >= 10);
});

test("도장 글자: PC 크기(반지름 16)는 약칭 전체(4자는 두 줄), 휴대폰 크기(반지름 12)는 첫 글자", () => {
  assert.deepEqual(stampText("도서관", 16).text, "도서관");
  assert.deepEqual(stampText("학생회관", 16).text, "학생\n회관");
  assert.deepEqual(stampText("본관", 16).text, "본관");
  assert.deepEqual(STAMP_RALLY_STOPS.map((s) => stampText(s.label.ko, 12).text), ["도", "학", "본", "인"]);
  for (const s of STAMP_RALLY_STOPS) assert.ok(stampText(s.label.ko, 16).size >= 8, s.label.ko);
});

test("접힘 상태 기억: 첫 방문은 펼침, 저장소가 고장 나도 오류 없이 동작", () => {
  const memory = new Map();
  const storage = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v) };
  assert.equal(loadDailyCollapsed(storage), false);
  saveDailyCollapsed(true, storage);
  assert.equal(loadDailyCollapsed(storage), true);
  saveDailyCollapsed(false, storage);
  assert.equal(loadDailyCollapsed(storage), false);
  const broken = {
    getItem() {
      throw new Error("blocked");
    },
    setItem() {
      throw new Error("blocked");
    },
  };
  assert.equal(loadDailyCollapsed(broken), false);
  assert.doesNotThrow(() => saveDailyCollapsed(true, broken));
  assert.equal(loadDailyCollapsed(undefined), false);
});

// ── 게스트 상태창 [로그인하기] 버튼(12/1) ─────────────────────────────
import { GUEST_LOGIN, GUEST_LOGIN_BLOCKING_SCENES, GUEST_TEXT, MIN_TOUCH_PX, STATUS_PANEL, STATUS_PANEL_BEFORE, STATUS_STUDENT, canGoToLogin, guestLoginRect, guestLoginTouchRect, statusCenterX } from "../src/ui/hudLayout.js";

// 상태창 글자 폭(게임 px). 12/3 개발 서버에서 Phaser 글자로 잰 값(글꼴을 다 불러온 뒤, src/ui/widgets.js fontFor: 12px 이상 Pretendard ·
// 그보다 작으면 Galmuri11, 버튼 글자는 굵기 600). 12/2까지는 Galmuri11 어림(한글 = 글자 크기, 그 밖 0.65배)이었는데 #195 뒤로 글꼴이 바뀌어 실측으로 바꿈.
// 문구 · 글자 크기를 바꾸면 여기서 멈춥니다 → 개발 서버에서 다시 재서 넣어 주세요.
const MEASURED = {
  "게스트 모드@14": 65,
  "Guest Mode@14": 77,
  "레벨과 경험치는 재학생 전용@12": 134,
  "Log in to earn EXP@12": 98,
  "로그인하기@12": 52,
  "Log in@12": 34,
  "로그아웃@11": 41,
  "Log out@11": 42,
  "Lv.99@18": 44,
  "EXP 9999/9999@11": 90,
};
const textWidth = (text, size) => {
  const w = MEASURED[`${text}@${size}`];
  assert.ok(w, `"${text}"(${size}px) 글자 폭을 재지 않았음 — tests/hudLayout.test.js MEASURED에 실측값을 넣어 주세요`);
  return w;
};
const stateSrc = readFileSync(new URL("../src/state.js", import.meta.url), "utf8");
const stringOf = (key) => {
  const m = stateSrc.match(new RegExp(String.raw`\n\s*${key}: \{ ko: "([^"]*)", en: "([^"]*)" \}`));
  assert.ok(m, `src/state.js에 ${key} 문구가 없음`);
  return { ko: m[1], en: m[2] };
};

test("[로그인하기] 버튼: 게스트 · 재학생 상태창이 같은 크기(12/2 248 → 208, 12/3 → 178 × 58)이고, 방향키 기준선이 그 가운데, 버튼(그림자 포함)이 창 안에 있음", () => {
  assert.deepEqual([STATUS_PANEL.w, STATUS_PANEL.guest, STATUS_PANEL.student], [178, 58, 58], "상태창 크기를 바꾸면 휴대폰 방향키 자리 · 검색창 왼쪽 끝을 같이 맞춰야 함");
  assert.equal(statusCenterX(), MARGIN + 89);
  assert.deepEqual(statusRect(true), { x: 0, y: 0, w: MARGIN + 178 + 4, h: MARGIN + 58 + 4 });
  assert.deepEqual([GUEST_LOGIN.w, GUEST_LOGIN.padRight, STATUS_STUDENT.logout.w], [64, 12, 64], "12/3: [로그인하기] 76 → 64(재학생 [로그아웃]과 같은 폭)");
  assert.deepEqual(statusRect(false), statusRect(true), "재학생 창도 같은 크기");
  const b = guestLoginRect();
  const panel = { x0: MARGIN + 4, y0: MARGIN + 4, x1: MARGIN + STATUS_PANEL.w - 4, y1: MARGIN + STATUS_PANEL.guest - 4 }; // 테두리 4px 안쪽
  assert.ok(b.x >= panel.x0 && b.y >= panel.y0, `버튼 왼쪽 위 (${b.x}, ${b.y})`);
  assert.ok(b.x + b.w + PANEL_SHADOW <= panel.x1 + 4 && b.y + b.h + PANEL_SHADOW <= panel.y1, `버튼 오른쪽 아래(그림자 포함) (${b.x + b.w + PANEL_SHADOW}, ${b.y + b.h + PANEL_SHADOW})`);
  assert.ok(b.x + b.w <= MARGIN + STATUS_PANEL.w - 8, "창 오른쪽 안쪽 여백");
});

test("[로그인하기] 버튼: '게스트 모드' · 안내 문구와 겹치지 않음(한국어 · 영어)", () => {
  const b = guestLoginRect();
  const badge = stringOf("guestBadge");
  const note = stringOf("guestNote");
  const label = stringOf("guestLogin");
  assert.deepEqual(label, { ko: "로그인하기", en: "Log in" });
  for (const lang of ["ko", "en"]) {
    // 윗줄: 배지 글자 오른쪽 끝과 버튼 왼쪽 사이 8px 이상
    const badgeRight = GUEST_TEXT.x + textWidth(badge[lang], GUEST_TEXT.badgeSize);
    assert.ok(b.x - badgeRight >= 8, `${lang}: 배지 "${badge[lang]}" 오른쪽 ${Math.round(badgeRight)} · 버튼 왼쪽 ${b.x}`);
    // 버튼 글자가 버튼 안에 들어감(양쪽 6px 여유)
    assert.ok(textWidth(label[lang], GUEST_LOGIN.font) <= b.w - 12, `${lang}: 버튼 글자 폭`);
  }
  // 안내 문구가 줄어든 창(안쪽 = 창 오른쪽 끝 − 12px) 안에 들어감. 12/2: 영어는 창이 좁아져 짧은 문구로 바꿈
  assert.equal(note.en, "Log in to earn EXP");
  for (const lang of ["ko", "en"]) {
    const noteRight = GUEST_TEXT.x + textWidth(note[lang], GUEST_TEXT.noteSize);
    assert.ok(noteRight <= MARGIN + STATUS_PANEL.w - 12, `${lang}: 안내 문구 오른쪽 끝 ${Math.round(noteRight)} · 창 안쪽 ${MARGIN + STATUS_PANEL.w - 12}`);
  }
  // 아랫줄 안내 문구는 버튼 그림자 아래에서 시작 → 가로로 겹쳐도 세로로는 안 겹침
  assert.ok(b.y + b.h + PANEL_SHADOW <= GUEST_TEXT.noteY, `버튼 아래 끝(그림자) ${b.y + b.h + PANEL_SHADOW} · 안내 문구 위 ${GUEST_TEXT.noteY}`);
  assert.equal(note.ko, "레벨과 경험치는 재학생 전용", "한국어 안내 문구(12/2 포인트 폐지로 '포인트' → '경험치', 글자 수 같음)");
});

test("검색창 키우기(12/2 272 → 232, 12/3 → 202): 상태창이 줄어든 만큼 왼쪽으로 길어지고 높아짐(36 → 44), 상태창과 8px 떨어짐", () => {
  assert.deepEqual(SEARCH_BAR_BEFORE, { left: 272, height: 36 });
  assert.deepEqual([SEARCH_BAR.left, SEARCH_BAR.top, SEARCH_BAR.height, SEARCH_BAR.rightGap, SEARCH_BAR.minTouchPx], [202, 12, 44, 116, 44]);
  assert.deepEqual(STATUS_PANEL_BEFORE, { w: 248, student: 84, guest: 58 });
  assert.equal(SEARCH_BAR_BEFORE.left - SEARCH_BAR.left, STATUS_PANEL_BEFORE.w - STATUS_PANEL.w, "상태창을 줄인 만큼 검색창이 길어짐");
  for (const guest of [true, false]) {
    const status = statusRect(guest);
    assert.equal(SEARCH_BAR.left - (status.x + status.w), 8, "상태창(그림자 포함)과 검색창 사이 8px");
    assert.ok(status.h < STATUS_PANEL_BEFORE.student + MARGIN + STATUS_PANEL.shadow, "재학생 창 높이도 줄어듦(포인트 줄 삭제)");
  }
  // 화면별 검색창 폭: 11/27 처음보다 70px(12/2 40 + 12/3 30) 넓음. 휴대폰은 실제 화면에서 높이 44px(css) 이상
  for (const sc of SCREENS) {
    const r = searchRect(sc);
    assert.equal(r.w, sc.W - SEARCH_BAR.left - SEARCH_BAR.rightGap);
    assert.equal(r.w - (sc.W - SEARCH_BAR_BEFORE.left - SEARCH_BAR.rightGap), 70, sc.name);
    assert.ok(r.h >= SEARCH_BAR.height, sc.name);
    if (sc.touch) assert.ok(r.h * sc.displayScale >= SEARCH_BAR.minTouchPx - 0.01, `${sc.name}: 실제 높이 ${(r.h * sc.displayScale).toFixed(1)}px`);
  }
  // 재학생 상태창 안: Lv 글자 · 로그아웃 버튼 · 경험치 막대가 창(테두리 4px 안쪽) 안에 있고 서로 겹치지 않음
  const inner = { x0: MARGIN + 4, y0: MARGIN + 4, x1: MARGIN + STATUS_PANEL.w - 4, y1: MARGIN + STATUS_PANEL.student - 4 };
  const { level, logout, bar } = STATUS_STUDENT;
  for (const [name, r] of [["로그아웃", { ...logout, w: logout.w + PANEL_SHADOW, h: logout.h + PANEL_SHADOW }], ["막대", bar]]) {
    assert.ok(r.x >= inner.x0 && r.y >= inner.y0 && r.x + r.w <= inner.x1 + 4 && r.y + r.h <= inner.y1, `${name}이 창 안에 있음`);
  }
  assert.ok(level.x + textWidth("Lv.99", level.size) + 8 <= logout.x, "Lv 글자와 로그아웃 버튼이 안 겹침");
  assert.ok(level.x + textWidth("Lv.99", level.size) <= inner.x1, "Lv 글자가 창 안");
  assert.ok(logout.y + logout.h + PANEL_SHADOW <= bar.y, "로그아웃 버튼(그림자) 아래에 막대");
  assert.ok(textWidth("EXP 9999/9999", bar.font) <= bar.w - 8, "경험치 숫자가 막대 안에 들어감");
  assert.ok(textWidth(stringOf("logout").ko, logout.font) <= logout.w - 10 && textWidth(stringOf("logout").en, logout.font) <= logout.w - 10, "로그아웃 글자가 버튼 안에 들어감");
  // 화면 연결: HudScene이 이 상수로 그리고, 안내 글귀에 검색 경험치(+20)가 들어감(12/3 한국어는 "(+20exp)"로 줄임, 영어 그대로)
  const hud = readFileSync(new URL("../src/scenes/HudScene.js", import.meta.url), "utf8");
  assert.ok(hud.includes("STATUS_PANEL.w, STATUS_PANEL.student") && hud.includes("STATUS_PANEL.w, STATUS_PANEL.guest") && !/drawPanel\(g, MARGIN, MARGIN, \d/.test(hud));
  const state = readFileSync(new URL("../src/state.js", import.meta.url), "utf8");
  assert.ok(state.includes("학사 정보를 물어보세요 (예: 졸업이수학점 알려줘) (+${SEARCH_REWARD_EXP}exp)"), "안내 글귀의 숫자는 상수에서");
  assert.ok(state.includes("Ask about academics (e.g. graduation credits) (+${SEARCH_REWARD_EXP} EXP)"), "영어 안내 글귀는 그대로");
  assert.ok(!state.includes("SEARCH_REWARD_EXP} 경험치)"), "한국어 '(+20 경험치)'는 '(+20exp)'로 바뀜");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.ok(/\.search-bar input \{[^}]*border-color: #9fd0ff/.test(html) && html.includes(".search-bar input::placeholder"), "밝은 테두리 · 돋보기 그림");
});

test("[로그인하기] 버튼: 휴대폰에서 누르는 칸은 상태창 안에서 가능한 최대(가로는 최소 터치 크기 이상)", () => {
  const b = guestLoginRect();
  const touch = guestLoginTouchRect();
  assert.ok(touch.x <= b.x && touch.y <= b.y && touch.x + touch.w >= b.x + b.w && touch.y + touch.h >= b.y + b.h, "누르는 칸이 보이는 버튼을 덮음");
  assert.ok(touch.x >= MARGIN && touch.y >= MARGIN && touch.x + touch.w <= MARGIN + STATUS_PANEL.w && touch.y + touch.h <= MARGIN + STATUS_PANEL.guest, "누르는 칸이 상태창 밖으로 나가지 않음(방향키 · 검색창과 안 겹침)");
  assert.equal(touch.h, STATUS_PANEL.guest, "세로는 창 높이 전체(가능한 최대)");
  // "게스트 모드" 글자 위까지 덮지 않음(글자를 누르려다 로그인 화면으로 가지 않게)
  assert.ok(touch.x >= GUEST_TEXT.x + textWidth(stringOf("guestBadge").en, GUEST_TEXT.badgeSize), "배지 글자와 안 겹침");
  for (const s of SCREENS.filter((screen) => screen.touch)) {
    const cssW = touch.w * s.displayScale, cssH = touch.h * s.displayScale;
    assert.ok(cssW >= SEARCH_BAR.minTouchPx, `${s.name}: 가로 ${cssW.toFixed(1)}px`);
    // 세로: 창 높이 58 × 0.72 ≈ 42px — 최소 44px(searchBarLayout)에 2px 모자람. 창 크기를 바꿀 수 없어 가능한 최대(40px 이상은 지킴)
    assert.ok(cssH >= 40 && cssH < MIN_TOUCH_PX, `${s.name}: 세로 ${cssH.toFixed(1)}px`);
  }
});

test("[로그인하기]: 게스트일 때만, 창(답변 · 지도 · 퀴즈 등)이 열려 있으면 눌러도 아무 일 없음", () => {
  assert.equal(canGoToLogin({ guest: true, overlayOpen: false, activeScenes: ["Campus", "Hud", "Dialog"] }), true);
  assert.equal(canGoToLogin({ guest: false, overlayOpen: false, activeScenes: ["Campus", "Hud", "Dialog"] }), false, "재학생에게는 없음");
  assert.equal(canGoToLogin({ guest: true, overlayOpen: true, activeScenes: ["Campus", "Hud", "Dialog"] }), false, "답변 창 · HTML 창이 열려 있음");
  for (const key of ["Map", "Quiz", "Booth", "QuestInfo"]) {
    assert.ok(GUEST_LOGIN_BLOCKING_SCENES.includes(key));
    assert.equal(canGoToLogin({ guest: true, overlayOpen: false, activeScenes: ["Hud", "Dialog", key] }), false, `${key} 장면이 떠 있음`);
  }
  // 화면 연결: 버튼은 게스트 상태창 안에서만 만들고, 새 로그인 흐름 없이 CampusScene.goToLogin()을 부름
  const hud = readFileSync(new URL("../src/scenes/HudScene.js", import.meta.url), "utf8");
  const guestBlock = hud.slice(hud.indexOf("if (isGuest()) {", hud.indexOf("renderStatus() {")), hud.indexOf("const { level, exp, expMax } = session;"));
  assert.equal(hud.split('t("guestLogin")').length - 1, 1, "버튼은 한 군데서만 만듦");
  assert.ok(guestBlock.includes('t("guestLogin")') && guestBlock.includes("campus.goToLogin()") && guestBlock.includes("canGoToLogin("), "게스트 상태창 안에서 goToLogin을 부름");
  assert.ok(/return;\s*\}\s*$/.test(guestBlock), "게스트 창을 그린 뒤 재학생 창(로그아웃 버튼)은 그리지 않음");
});

// ── 12/3 검색창 안내 문구 맞춤(placeholder 글자만 줄임, 최소 12px) ─────────────────────────────
test("안내 문구 맞춤 fitPlaceholderPx: 들어가면 그대로, 넘치면 비율대로 0.25px 단위 내림(여유 2px), 최소 12px, 이상한 값이면 그대로", () => {
  assert.deepEqual(PLACEHOLDER_FIT, { minPx: 12, slack: 2, step: 0.25 });
  // 들어감(여유 2px 포함): 그대로
  assert.equal(fitPlaceholderPx({ textWidth: 300, room: 302, basePx: 16 }), 16);
  assert.equal(fitPlaceholderPx({ textWidth: 300, room: 500, basePx: 14 }), 14);
  // 넘침: 16 × (398 − 2) / 450 = 14.08 → 14
  assert.equal(fitPlaceholderPx({ textWidth: 450, room: 398, basePx: 16 }), 14);
  // 0.25 단위 내림: 16 × 298 / 320 = 14.9 → 14.75
  assert.equal(fitPlaceholderPx({ textWidth: 320, room: 300, basePx: 16 }), 14.75);
  // 줄인 글자로 다시 재면 칸(여유 포함)에 들어감(글자 폭은 글자 크기에 비례)
  for (const [textWidth, room, basePx] of [[450, 398, 16], [320, 300, 16], [612, 520, 17], [401, 333, 14]]) {
    const px = fitPlaceholderPx({ textWidth, room, basePx });
    if (px > PLACEHOLDER_FIT.minPx) assert.ok((textWidth * px) / basePx <= room - PLACEHOLDER_FIT.slack + 1e-9, `${textWidth}/${room}: ${px}px`);
  }
  // 최소 12px(그래도 넘치는 화면은 끝이 잘림 — PR 측정 표에 적음)
  assert.equal(fitPlaceholderPx({ textWidth: 800, room: 300, basePx: 16 }), 12);
  // 기본 글자가 12px보다 작으면 키우지 않음
  assert.equal(fitPlaceholderPx({ textWidth: 800, room: 300, basePx: 10 }), 10);
  // 아직 못 잼(폭 0 · 숨긴 칸) · 숫자가 아님: 그대로
  for (const bad of [{ textWidth: 0, room: 300 }, { textWidth: 400, room: 0 }, { textWidth: NaN, room: 300 }, { textWidth: 400, room: NaN }]) {
    assert.equal(fitPlaceholderPx({ ...bad, basePx: 16 }), 16);
  }
});

test("안내 문구 맞춤 연결: 입력칸 자리 계산(place) · 언어 바꿈 · 글꼴 로드 뒤 다시 재고, CSS 변수로 placeholder 글자만 줄임(입력 글자 · 문구는 그대로)", () => {
  const bar = readFileSync(new URL("../src/ui/searchBar.js", import.meta.url), "utf8");
  assert.match(bar, /const fitPlaceholder = \(\) => \{/);
  assert.match(bar, /fitPlaceholderPx\(\{ textWidth: measure\.measureText\(input\.placeholder\)\.width, room, basePx \}\)/);
  assert.match(bar, /input\.style\.setProperty\("--search-ph", `\$\{px\}px`\)/);
  assert.match(bar, /input\.style\.removeProperty\("--search-ph"\)/);
  assert.match(bar, /form\.lang = getLang\(\);\s*fitPlaceholder\(\);/, "언어를 바꾸면(applyText) 다시 잼");
  assert.match(bar, /fontSize: `\$\{Math\.max\(isTouchDevice\(\) \? 16 : 14, 17 \* scale\)\}px`,\s*\}\);\s*fitPlaceholder\(\);/, "자리 · 글자 크기를 정한 뒤(place) 다시 잼");
  assert.match(bar, /document\.fonts\?\.ready\?\.then\(fitPlaceholder\)/);
  assert.match(bar, /document\.fonts\?\.addEventListener\?\.\("loadingdone", fitPlaceholder\)/);
  assert.doesNotMatch(bar, /text-overflow|ellipsis/, "문구를 자르거나 말줄임하지 않음");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /\.search-bar input::placeholder \{ color: #d6deeb; font-size: var\(--search-ph, 1em\); \}/);
  assert.doesNotMatch(html, /\.search-bar input \{[^}]*--search-ph/, "입력 글자 크기는 그대로(placeholder에만 씀)");
});
