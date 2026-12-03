/*
 * HUD 배치(11/27 PM 결정: 이종헌)의 크기와 자리를 계산합니다. 그림 없이 숫자만 다뤄 테스트할 수 있습니다(tests/hudLayout.test.js).
 * - 왼쪽 위: 상태창(레벨 · 포인트 / 게스트 안내). 그대로.
 * - 오른쪽 위: 미니맵(오른쪽 선 = 화면 폭 − MARGIN, 위쪽 = 검색창 · KO/EN 버튼 아래 끝 + 8px),
 *   그 바로 아래(사이 DAILY_GAP) 일일 퀘스트 창(오른쪽 선을 미니맵과 맞춤, 펼치면 오른쪽 선은 그대로 두고 왼쪽으로 열림).
 *   펼친 창은 제목 탭만 불투명하고 본문 바탕은 반투명(DAILY_BODY_ALPHA), 글자 · 도장은 불투명 + 어두운 테두리.
 *   PC · 휴대폰 모두 일일 퀘스트 창은 낮고 넓은 모양(도장 4칸을 글자 옆에) — 오른쪽 아래 버튼 줄(N)과 겹치지 않게.
 * - 오른쪽 아래: 버튼 줄(마감 공지 N, 11/28 행사 V는 행사 기능 삭제로 뺌). 휴대폰의 방향키 자리는 src/ui/firstScreen.js(첫 화면 기준)가 정합니다.
 * 검색창 숫자는 src/ui/searchBarLayout.js, 첫 화면 카메라 오프셋 · 방향키는 src/ui/firstScreen.js.
 */
import { searchBarBottom } from "./searchBarLayout.js";

export const MARGIN = 12;
export const PANEL_SHADOW = 4; // drawPanel 그림자(오른쪽 · 아래로 4px)

// 오른쪽 아래 아이콘 버튼 줄(마감 공지 N, HudScene.hudButtons). PC는 아이콘 아래 단축키 글자 때문에 바닥 여백이 더 큽니다.
// keys는 HudScene.hudButtons의 버튼 순서와 같아야 합니다(tests/campusGate.test.js가 이 값으로 버튼 줄 자리를 계산).
// 11/27: 퀘스트 버튼(Q)은 일일 퀘스트 창으로 대체해 빠졌습니다. 11/28: 행사 버튼(V)은 행사 기능 삭제로 빠졌습니다.
// badge: 배지가 아이콘 위로 나오는 높이.
export const HUD_BUTTON = { size: 64, inset: 16, insetWithKey: 30, gap: 12, keys: ["N"], badge: 12 };
// 상태창(그림자 4px 별도). 12/2 검색창 키우기(PM 결정: 이종헌): 재학생 248×84 · 게스트 248×58 → 둘 다 208×58.
// 포인트 줄이 빠진 재학생 창은 [Lv · 로그아웃] 한 줄 + 경험치 막대(숫자는 막대 안) 두 줄로 줄였습니다(STATUS_STUDENT).
// 폭을 줄인 40px만큼 검색창이 왼쪽으로 길어집니다(src/ui/searchBarLayout.js). 휴대폰 방향키 기준선(statusCenterX)도 같이 20px 왼쪽으로.
// 12/3 검색창 안내 문구 잘림(PM 결정): 208 → 178로 30px 더 줄이고 검색창을 그만큼 왼쪽으로 늘림(방향키 기준선은 15px 더 왼쪽).
// 줄인 창 안의 글자 폭(Pretendard 실측, 게임 px): "게스트 모드" 65 · "Guest Mode" 77(14px), 안내 문구 134 · 98(12px), "Lv.99" 44(18px).
// STATUS_PANEL_BEFORE는 11/27 처음 값(검색창 SEARCH_BAR_BEFORE와 짝) — 줄인 폭 합계(248 → 178 = 70)를 테스트가 검색창과 맞춰 봅니다.
export const STATUS_PANEL_BEFORE = { w: 248, student: 84, guest: 58 };
export const STATUS_PANEL = { w: 178, student: 58, guest: 58, shadow: 4 };
// 재학생 상태창 안쪽 자리(HudScene.renderStatus와 같은 값): 윗줄 Lv 글자 · 오른쪽 로그아웃 버튼, 아랫줄 경험치 막대(안에 "EXP 10/40")
export const STATUS_STUDENT = {
  level: { x: MARGIN + 14, y: MARGIN + 8, size: 18 },
  logout: { w: 64, h: 22, x: MARGIN + STATUS_PANEL.w - 12 - 64, y: MARGIN + 7, font: 11 },
  bar: { x: MARGIN + 14, y: MARGIN + 34, w: STATUS_PANEL.w - 28, h: 16, font: 11 },
};
// KO/EN 버튼(src/ui/widgets.js addLangButtons): 44×32 두 개, 사이 4px, 오른쪽 위 MARGIN
export const LANG_BUTTONS = { w: 44, h: 32, gap: 4 };
// 터치 버튼이 실제 화면에서 최소 이 크기(css px)가 되도록 게임 안 크기를 키웁니다(48px + 여유).
export const MIN_TOUCH_PX = 52;
// 12/3 베타 피드백("모바일에서 버튼이 너무 작다"): 터치 기기 가로 화면은 게임 크기를 이 배율로 줄여(1169×540 → 1052×486)
// 화면에 1 ÷ 0.9 ≈ 1.11배로 그립니다 → 지도 · 캐릭터 · HUD · 버튼 · DOM 창이 같은 비율로 커짐. 카메라 배율은 줄이기 전 크기 기준
// (firstScreen.js campusZoom touch)이라 월드 좌표 · 그림 배율 · 충돌 · 상호작용 범위는 그대로이고, 보이는 지도만 가로 · 세로 10% 줄어듭니다. PC는 그대로.
export const TOUCH_GAME_SCALE = 0.9;
// 터치 기기에서 버튼의 누르는 칸(보이는 버튼은 그대로)이 실제 화면에서 최소 이 크기(css px)가 되게 넓힙니다(12/3 베타 피드백, widgets.js addButton).
export const MIN_HIT_CSS = 44;
// 누르는 칸 r({ x, y, w, h }, 게임 좌표)을 가운데 기준으로 min(게임 px)까지 넓힘. clip { x0, x1 }: 옆 버튼과 나누는 가로 경계
// (한쪽이 막히면 반대쪽으로 넓힘 — KO/EN처럼 붙은 버튼이 서로의 칸을 덮지 않게).
export function touchHitRect(r, min, { x0 = -Infinity, x1 = Infinity } = {}) {
  const w = Math.max(r.w, min);
  const h = Math.max(r.h, min);
  let x = r.x + r.w / 2 - w / 2;
  if (x + w > x1) x = x1 - w;
  if (x < x0) x = x0;
  return { x, y: r.y + r.h / 2 - h / 2, w: Math.min(w, x1 - x), h };
}

// 미니맵 가로(px, 세로는 맵 비율대로). 11/27: 20% 축소(PC 264 → 211, 휴대폰 220 → 176) → 10% 키움(232 · 194)
// → 오후 Preview를 보고 7% 줄임(232 → 216, 194 → 180). dot: 점 · 위치 표시 배율, label: 건물 이름표 글자(8px, 읽히는 최소 크기).
export const MINIMAP = { pc: { width: 216, dot: 1.2, label: 8 }, touch: { width: 180, dot: 1, label: 8 } };
export const MINIMAP_PAD = 8; // 지도 둘레 여백
export const MINIMAP_FOOT = 36; // 지도 + 아래 "전체 지도 (M)" 줄까지의 덧높이(예전 40)
export const MINIMAP_BUTTON_FONT = 12; // "전체 지도 (M)" (예전 13)
export const HUD_TOP_GAP = 8; // 검색창 · KO/EN 버튼 아래 끝과 미니맵 사이

// 11/27 오후: 일일 퀘스트 창을 7% 줄임(DAILY_SHRINK). 예전 값(BEFORE)에 배율을 곱해 반올림합니다.
// 글자는 최대 1px만 줄이고 10px 밑으로는 내리지 않습니다.
export const DAILY_SHRINK = 0.93;
const shrink = (v) => Math.round(v * DAILY_SHRINK);
const shrinkFont = (v) => Math.max(10, v - 1, shrink(v));
export const DAILY_BEFORE = { gap: 5, font: { title: 13, row: 12, small: 11, note: 10 }, stamp: { pc: { radius: 17, gap: 10 }, touch: { radius: 13, gap: 5 } }, textCol: 96, tabH: { pc: 22, touch: 20 }, pad: 8 };
export const DAILY_GAP = shrink(DAILY_BEFORE.gap); // 미니맵과 일일 퀘스트 창 사이
// 글자 크기(px). HUD의 작은 글자(12~13px: EXP · 게스트 안내 · 전체 지도 · 버튼 단축키)에 맞췄습니다.
export const DAILY_FONT = Object.fromEntries(Object.entries(DAILY_BEFORE.font).map(([k, v]) => [k, shrinkFont(v)]));
// 도장 칸: PC는 약칭이 읽히는 크기(반지름 17 → 16), 휴대폰은 작게(13 → 12, 도장 안에는 약칭 첫 글자)
export const DAILY_STAMP = Object.fromEntries(Object.entries(DAILY_BEFORE.stamp).map(([k, v]) => [k, { radius: shrink(v.radius), gap: shrink(v.gap) }]));
export const DAILY_STAMP_COUNT = 4;
const DAILY_TEXT_COL = shrink(DAILY_BEFORE.textCol); // 도장 왼쪽 글자 칸("스탬프 랠리" · "다음: 학생회관") 폭
const TAB_H = { pc: shrink(DAILY_BEFORE.tabH.pc), touch: shrink(DAILY_BEFORE.tabH.touch) };
const DAILY_PAD = shrink(DAILY_BEFORE.pad); // 창 안쪽 좌우 여백
// 펼친 창 모양: 제목 탭("▶ 일일 퀘스트")은 불투명, 그 아래 본문 바탕만 반투명(뒤의 맵이 비쳐 보이게).
// 본문 글자 · 도장은 불투명 그대로이고, 맵 위에서도 읽히게 글자에 1px 어두운 테두리(stroke)를 넣습니다.
export const DAILY_BODY_ALPHA = 0.55;
export const DAILY_TAB_ALPHA = 1;
export const DAILY_TEXT_ALPHA = 1;
export const DAILY_TEXT_STROKE = { color: "#0a1020", px: 1 };

// KO/EN 버튼 사각형(그림자 제외)
export const langButtonsRect = (W) => {
  const w = LANG_BUTTONS.w * 2 + LANG_BUTTONS.gap;
  return { x: W - MARGIN - w, y: MARGIN, w, h: LANG_BUTTONS.h };
};

// 오른쪽 아래 버튼 줄 사각형(배지 포함)
export function hudButtonRowRect({ W, H, touch }) {
  const { size, gap, inset, insetWithKey, keys, badge } = HUD_BUTTON;
  const x = W - inset - size * keys.length - gap * (keys.length - 1);
  const y = H - (touch ? inset : insetWithKey) - size - badge;
  return { x, y, w: W - x, h: H - y };
}

// 상태창 사각형(그림자 포함)
// 상태창(게스트 모드 창 · 재학생 레벨 창) 본체의 가로 정중앙 x(그림자 제외). 두 창의 폭이 같아 같은 값. 휴대폰 방향키가 이 세로선에 맞춥니다.
export const statusCenterX = () => MARGIN + STATUS_PANEL.w / 2;
export const statusRect = (guest) => ({ x: 0, y: 0, w: MARGIN + STATUS_PANEL.w + STATUS_PANEL.shadow, h: MARGIN + (guest ? STATUS_PANEL.guest : STATUS_PANEL.student) + STATUS_PANEL.shadow });

// 상태창 바로 아래 왼쪽에 세로로 붙는 작은 버튼 둘: [도움말](튜토리얼 다시 보기) · 그 아래 [출석](출석 창). 게스트 · 재학생 같은 자리.
// 상태창 안은 208×58(12/3부터 178×58)로 줄여 자리가 없어(게스트 창은 [로그인하기] 누르는 칸이 창 높이 전체) 창 아래에 붙였습니다.
// 12/2: [?] 28×24 · 글자 14 → [도움말] 66×28 · 글자 15(글자 +1px · 높이 +4px, 폭은 "도움말" 글자에 맞춤), 같은 크기의 [출석] 추가.
// 휴대폰: 실제 화면에서 가로 · 세로 모두 44px(css) 이상이 되도록 버튼 자체를 키웁니다(누르는 칸 = 보이는 버튼).
export const SIDE_BUTTON = { w: 66, h: 28, gap: 6, font: 15, minTouchPx: 44 };
export function sideButtonSize({ touch = false, displayScale = 1 } = {}) {
  const need = touch ? Math.ceil(SIDE_BUTTON.minTouchPx / (displayScale || 1)) : 0;
  return { w: Math.max(SIDE_BUTTON.w, need), h: Math.max(SIDE_BUTTON.h, need) };
}
export const helpButtonRect = (screen) => ({ x: MARGIN, y: MARGIN + STATUS_PANEL.guest + STATUS_PANEL.shadow + SIDE_BUTTON.gap, ...sideButtonSize(screen) });
export const attendButtonRect = (screen) => {
  const help = helpButtonRect(screen);
  return { ...help, y: help.y + help.h + PANEL_SHADOW + SIDE_BUTTON.gap };
};
// 두 버튼을 합친 자리(그림자 포함). 휴대폰 방향키 누르는 범위가 이 자리를 피합니다(src/ui/firstScreen.js padLayout).
export const sideButtonsRect = (screen) => {
  const help = helpButtonRect(screen);
  const attend = attendButtonRect(screen);
  return { x: help.x, y: help.y, w: help.w + PANEL_SHADOW, h: attend.y + attend.h + PANEL_SHADOW - help.y };
};

/*
 * 게스트 상태창 안 오른쪽의 [로그인하기] 버튼(12/1 종헌 요청). 12/2: 창 폭이 248 → 208로 줄어 버튼 폭 84 → 76 · 오른쪽 여백 16 → 12, 배지 글자 16 → 14로 맞췄습니다.
 * 12/3: 창 폭 208 → 178이라 버튼 폭 76 → 64(재학생 [로그아웃]과 같은 폭, "로그인하기" 글자 52px + 양쪽 6px).
 *   버튼 x = 12 + 178 − 12 − 64 = 114 → "Guest Mode"(26~103)와 11px, "게스트 모드"(26~91)와 23px 떨어짐(8px 이상, tests/hudLayout.test.js).
 * - 자리: 윗줄("게스트 모드") 오른쪽. 버튼 몸통 17~39, 그림자 4px까지 43 → 아랫줄 안내 문구(44~)와 겹치지 않음. 그래서 안내 문구는 줄이거나 나누지 않음.
 * - 크기: 64×22(윗줄에 들어가게). 글자 12px.
 * - 휴대폰: 보이는 버튼은 그대로 두고 누르는 칸만 창 높이 전체(58) × 버튼 왼쪽 6px ~ 창 오른쪽 끝으로 넓힘(guestLoginTouchRect).
 *   창 높이가 58이라 휴대폰 가로 844×390(배율 0.72)에서 세로 약 42px(css)로, 최소 터치 크기 44px에 2px 모자람 — 창 크기를 못 바꿔 가능한 최대.
 */
export const GUEST_LOGIN = { w: 64, h: 22, padRight: 12, top: 5, font: 12, touchPadLeft: 6 };
// 게스트 상태창의 글자 자리(HudScene.renderStatus와 같은 값)
export const GUEST_TEXT = { x: MARGIN + 14, badgeY: MARGIN + 11, badgeSize: 14, noteY: MARGIN + 32, noteSize: 12 };
export const guestLoginRect = () => ({ x: MARGIN + STATUS_PANEL.w - GUEST_LOGIN.padRight - GUEST_LOGIN.w, y: MARGIN + GUEST_LOGIN.top, w: GUEST_LOGIN.w, h: GUEST_LOGIN.h });
// 휴대폰에서 누르는 칸(보이지 않음): 상태창 안에서 가능한 최대
export const guestLoginTouchRect = () => {
  const x = guestLoginRect().x - GUEST_LOGIN.touchPadLeft;
  return { x, y: MARGIN, w: MARGIN + STATUS_PANEL.w - x, h: STATUS_PANEL.guest };
};
// 이 장면들이 떠 있으면(전체 지도 · 퀴즈 · 부스 · 퀘스트 안내 · 모의 수강신청) [로그인하기]를 눌러도 아무 일도 하지 않습니다. HTML 창 · 답변 창은 CampusScene.anyOverlayOpen()으로 봅니다.
export const GUEST_LOGIN_BLOCKING_SCENES = ["Map", "Quiz", "Booth", "QuestInfo", "MockReg"];
// [로그인하기]를 눌렀을 때 로그인 화면으로 가도 되는지: 게스트이고, 열린 창 · 장면이 없을 때만
export const canGoToLogin = ({ guest, overlayOpen, activeScenes = [] }) => Boolean(guest) && !overlayOpen && !activeScenes.some((key) => GUEST_LOGIN_BLOCKING_SCENES.includes(key));

/*
 * 일일 퀘스트 창의 크기와 안쪽 자리(창 왼쪽 위 기준). PC · 휴대폰 모두 낮고 넓은 모양:
 * [스탬프 랠리 / 다음: …] 옆에 도장 4칸, 아래 한 줄에 [일일 퀴즈 · 맞춘 정답]. 도장 크기만 기기별(DAILY_STAMP).
 * collapsed면 제목 탭만(가로 = tabWidth). guest면 맨 아래에 안내 한 줄이 더 붙습니다.
 */
export function dailyPanelSize({ touch, guest, collapsed, minimapPanelWidth, tabWidth }) {
  const tabH = touch ? TAB_H.touch : TAB_H.pc;
  if (collapsed) return { w: tabWidth, h: tabH, tabH, rows: null };
  const stamp = touch ? DAILY_STAMP.touch : DAILY_STAMP.pc;
  const stampsW = DAILY_STAMP_COUNT * stamp.radius * 2 + (DAILY_STAMP_COUNT - 1) * stamp.gap;
  // 글자 한 줄의 실제 높이(Galmuri11은 글자 크기보다 줄이 조금 높음)
  const LH = { row: DAILY_FONT.row + 4, small: DAILY_FONT.small + 3, note: DAILY_FONT.note + 3 };
  const noteH = guest ? LH.note + 1 : 0;
  // 미니맵보다 넓어야 하면 왼쪽으로 더 나갑니다(오른쪽 선은 미니맵과 같음).
  const pad = DAILY_PAD;
  const w = Math.max(minimapPanelWidth, pad + DAILY_TEXT_COL + shrink(12) + stampsW + pad + 2);
  const y0 = tabH + 4;
  const rallyH = Math.max(LH.row + LH.small, stamp.radius * 2 + 2);
  const quizY = y0 + rallyH + 3;
  const rows = {
    rallyLabel: { x: pad, y: y0 },
    next: { x: pad, y: y0 + LH.row },
    stamps: { x: w - pad - 2 - stampsW + stamp.radius, y: y0 + rallyH / 2, ...stamp },
    rallyZone: { y: tabH, h: quizY - 1 - tabH },
    quizLabel: { x: pad, y: quizY },
    quizCount: { x: w - pad, y: quizY + 1, alignRight: true },
    quizZone: { y: quizY - 1, h: LH.row + 2 },
    note: guest ? { x: pad, y: quizY + LH.row + 2 } : null,
    shortNext: true, // "다음: 학생회관"처럼 약칭으로(도장 옆 칸이 좁음)
  };
  return { w, h: quizY + LH.row + 5 + noteH, tabH, rows };
}

/*
 * 오른쪽 위 HUD(미니맵 + 일일 퀘스트 창) 자리. 11/27 hudLeftLayout(왼쪽 줄)에서 바꿈.
 * W · H: 게임 화면 크기, displayScale: 화면 css 폭 / 게임 폭(휴대폰 검색창 최소 높이 계산), mapAspect = 맵 세로 / 가로.
 * 반환: { top, minimap: {x, y, mapW, mapH, panelW, panelH, dot, label}, daily: {x, y, w, h, tabH, rows, right} }
 */
export function hudSideLayout({ W, H, touch, guest, collapsed, displayScale = 1, mapAspect, tabWidth }) {
  const size = touch ? MINIMAP.touch : MINIMAP.pc;
  const mapW = size.width;
  const mapH = Math.round(mapW * mapAspect);
  const panelW = mapW + MINIMAP_PAD * 2;
  const panelH = mapH + MINIMAP_FOOT;
  const lang = langButtonsRect(W);
  const top = Math.max(searchBarBottom({ touch, displayScale }), lang.y + lang.h + PANEL_SHADOW) + HUD_TOP_GAP;
  const right = W - MARGIN;
  const daily = dailyPanelSize({ touch, guest, collapsed, minimapPanelWidth: panelW, tabWidth });
  return {
    top,
    screen: { W, H },
    minimap: { x: right - panelW, y: top, mapW, mapH, panelW, panelH, dot: size.dot, label: size.label },
    daily: { x: right - daily.w, y: top + panelH + DAILY_GAP, right, ...daily },
  };
}

// 접힘 상태 기억(localStorage). 저장소를 못 쓰는 환경이어도 동작합니다(첫 방문은 펼침).
const COLLAPSE_KEY = "hufs-quest-daily-collapsed";
export function loadDailyCollapsed(storage = globalThis.localStorage) {
  try {
    return storage?.getItem(COLLAPSE_KEY) === "1";
  } catch {
    return false;
  }
}
export function saveDailyCollapsed(collapsed, storage = globalThis.localStorage) {
  try {
    storage?.setItem(COLLAPSE_KEY, collapsed ? "1" : "0");
  } catch {
    // 저장하지 못해도 이번 접속 동안은 그대로 동작합니다.
  }
}
