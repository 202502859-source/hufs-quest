/*
 * 튜토리얼(12/2)이 밝게 하는 자리와 대화창 자리를 계산합니다. 그림 없이 숫자만 다뤄 테스트할 수 있습니다(tests/tutorial.test.js).
 * 좌표는 HUD와 같은 게임 좌표(W × H)입니다. 실제 HUD 자리(src/ui/hudLayout.js · searchBarLayout.js · firstScreen.js)를 그대로 가져와
 * 버튼이 옮겨지면 밝게 하는 자리도 같이 옮겨집니다.
 */
import { HUD_BUTTON, MARGIN, STATUS_PANEL, attendButtonRect, helpButtonRect } from "./hudLayout.js";
import { SEARCH_BAR, searchBarBottom } from "./searchBarLayout.js";

export const TUTORIAL_PAD = 6; // 밝게 하는 자리를 실제 버튼보다 이만큼 넓게
// topY: 위쪽으로 옮긴 대화창의 y. 이름표(tabH)까지 휴대폰 검색창 아래 끝(약 82) 밑에 오도록 126
export const TUTORIAL_DIALOG = { margin: 24, h: 144, tabH: 34, topY: 126, gap: 10 };
export const TUTORIAL_CARD = { w: 320, h: 128, y: 92 }; // 퀴즈 상자 · 팻말 · 부스 그림을 보여 주는 가운데 카드
export const TUTORIAL_SKIP = { w: 96, h: 32 }; // 오른쪽 위 [건너뛰기](KO/EN 버튼 자리)

const grow = (r, by = TUTORIAL_PAD) => ({ x: r.x - by, y: r.y - by, w: r.w + by * 2, h: r.h + by * 2 });
const clamp = (r, W, H) => {
  const x = Math.max(0, r.x);
  const y = Math.max(0, r.y);
  return { x, y, w: Math.min(W, r.x + r.w) - x, h: Math.min(H, r.y + r.h) - y };
};

// 가운데 그림 카드 자리
export const tutorialCardRect = ({ W }) => ({ x: Math.round(W / 2 - TUTORIAL_CARD.w / 2), y: TUTORIAL_CARD.y, w: TUTORIAL_CARD.w, h: TUTORIAL_CARD.h });

/*
 * target별 실제 자리(넓히기 전). side = hudSideLayout 결과(미니맵 · 일일 퀘스트 창, 접힘 상태 반영), pad = 휴대폰 방향키 사각형(없으면 null),
 * player = 캐릭터의 화면 사각형(PC "이동" 설명용, 없으면 화면 가운데).
 */
export function tutorialRawRect(target, { W, H, touch = false, displayScale = 1, guest = false, side, pad = null, player = null }) {
  switch (target) {
    case "move":
      if (touch && pad) return { ...pad };
      return player ? { ...player } : { x: W / 2 - 28, y: H / 2 - 40, w: 56, h: 72 };
    case "status":
      return { x: MARGIN, y: MARGIN, w: STATUS_PANEL.w + STATUS_PANEL.shadow, h: (guest ? STATUS_PANEL.guest : STATUS_PANEL.student) + STATUS_PANEL.shadow };
    case "search":
      return { x: SEARCH_BAR.left, y: SEARCH_BAR.top, w: Math.max(160, W - SEARCH_BAR.left - SEARCH_BAR.rightGap), h: searchBarBottom({ touch, displayScale }) - SEARCH_BAR.top };
    case "minimap":
      return { x: side.minimap.x, y: side.minimap.y, w: side.minimap.panelW + 4, h: side.minimap.panelH + 4 };
    case "daily":
      return { x: side.daily.x, y: side.daily.y, w: side.daily.w + 4, h: side.daily.h + 4 };
    case "deadline": {
      // 오른쪽 아래 버튼 줄의 맨 오른쪽 칸(마감 임박 공지 N): 배지가 위로, PC는 단축키 글자가 아래로 나옵니다.
      const { size, inset, insetWithKey, badge } = HUD_BUTTON;
      const y = H - (touch ? inset : insetWithKey) - size;
      return { x: W - inset - size, y: y - badge, w: size + badge, h: size + badge + (touch ? 4 : 18) };
    }
    case "help":
      return helpButtonRect({ touch, displayScale });
    case "attend":
      return attendButtonRect({ touch, displayScale });
    case "card":
      return tutorialCardRect({ W });
    default:
      return null;
  }
}

// 밝게 하는 자리(넓히고 화면 안으로 자름). 없는 target이면 null(화면 전체를 어둡게만).
export function tutorialTargetRect(target, ctx) {
  const raw = tutorialRawRect(target, ctx);
  return raw ? clamp(grow(raw), ctx.W, ctx.H) : null;
}

const overlaps = (a, b, gap = 0) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

/*
 * 대화창 자리. 기본은 화면 아래. 밝게 하는 자리(target)가 아래쪽에 있어 대화창(이름표 포함)에 가리면 위쪽으로 옮깁니다.
 * 반환: { x, y, w, h, top }(top: 위쪽으로 옮겼는지). 이름표는 대화창 바로 위(tabH)에 붙습니다.
 */
export function tutorialDialogRect({ W, H }, target = null) {
  const { margin, h, tabH, topY, gap } = TUTORIAL_DIALOG;
  const bottom = { x: margin, y: H - margin - h, w: W - margin * 2, h };
  const withTab = (r) => ({ x: r.x, y: r.y - tabH, w: r.w, h: r.h + tabH });
  if (!target || !overlaps(withTab(bottom), target, gap)) return { ...bottom, top: false };
  const top = { x: margin, y: topY, w: W - margin * 2, h };
  if (!overlaps(withTab(top), target, gap)) return { ...top, top: true };
  // 12/3 모바일 확대(게임 높이 486): 위 · 아래 자리 모두 가리면(오른쪽 위 미니맵처럼 세로로 긴 자리) 아래 자리에서 폭만 줄여 옆으로 비킵니다.
  if (target.x + target.w / 2 >= W / 2) return { ...bottom, w: Math.max(0, target.x - gap - margin), top: false };
  const x = target.x + target.w + gap;
  return { ...bottom, x, w: Math.max(0, W - margin - x), top: false };
}

// 어둡게 덮는 네 조각(밝게 하는 자리만 비움). hole이 없으면 화면 전체 한 조각.
export function tutorialDimRects({ W, H }, hole) {
  if (!hole) return [{ x: 0, y: 0, w: W, h: H }];
  return [
    { x: 0, y: 0, w: W, h: hole.y },
    { x: 0, y: hole.y + hole.h, w: W, h: H - hole.y - hole.h },
    { x: 0, y: hole.y, w: hole.x, h: hole.h },
    { x: hole.x + hole.w, y: hole.y, w: W - hole.x - hole.w, h: hole.h },
  ].filter((r) => r.w > 0 && r.h > 0);
}
