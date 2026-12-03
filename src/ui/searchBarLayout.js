/*
 * 화면 맨 위 검색창(src/ui/searchBar.js)의 자리 숫자(HUD 게임 좌표)입니다. 브라우저 코드 없이 숫자만 두어
 * HUD 배치 계산(src/ui/hudLayout.js)과 테스트가 같은 값을 씁니다.
 * 왼쪽 상태창(12~190, 그림자까지 194)과 오른쪽 KO/EN 버튼 사이를 채웁니다.
 * 12/2 검색창 키우기(PM 결정: 이종헌): 상태창을 줄인 만큼 왼쪽으로 40px 길게(left 272 → 232), 높이 36 → 44.
 * 12/3 안내 문구 잘림(PM 결정): 상태창 208 → 178과 같이 30px 더 왼쪽으로(left 232 → 202). 상태창 그림자 끝(194)과 8px.
 *   모양(밝은 테두리 · 돋보기 그림)은 index.html의 .search-bar, 안내 글귀는 src/state.js searchPlaceholder.
 *   바꾸기 전 값은 SEARCH_BAR_BEFORE(11/27 처음 값)에 남겨 테스트가 "더 길고 더 높아졌는지"를 확인합니다.
 */
export const SEARCH_BAR_BEFORE = { left: 272, height: 36 };
export const SEARCH_BAR = { left: 202, top: 12, height: 44, rightGap: 116, minTouchPx: 44 };

/*
 * 안내 문구(placeholder) 글자 맞춤(12/3). 그래도 칸보다 긴 화면(휴대폰 가로 · 카카오톡 안 브라우저 · 세로로 긴 PC 창)에서
 * 안내 문구 글자만 칸에 들어가게 줄입니다. 입력하는 글자 크기는 그대로이고, 문구를 자르거나 말줄임하지 않습니다.
 * textWidth: 지금 글자 크기(basePx)로 그린 안내 문구 폭(css px), room: 입력칸 안쪽 폭(테두리 · 좌우 여백 뺌, css px).
 * 들어가면 basePx 그대로, 아니면 비율대로 줄여 0.25px 단위로 내림(slack만큼 여유), 최소 minPx(12px).
 * 최소로 줄여도 안 들어가면 minPx를 돌려줍니다(그 화면은 끝이 잘림 — PR 측정 표에 적음).
 */
export const PLACEHOLDER_FIT = { minPx: 12, slack: 2, step: 0.25 };
export function fitPlaceholderPx({ textWidth, room, basePx, minPx = PLACEHOLDER_FIT.minPx, slack = PLACEHOLDER_FIT.slack }) {
  if (!(textWidth > 0) || !(room > 0) || !(basePx > 0)) return basePx;
  const usable = room - slack;
  if (textWidth <= usable) return basePx;
  const step = PLACEHOLDER_FIT.step;
  const px = Math.floor(((basePx * usable) / textWidth) / step) * step;
  return Math.min(basePx, Math.max(minPx, px));
}

// 검색창 아래 끝(게임 좌표). 휴대폰은 실제 화면에서 44px(css) 이상이 되도록 높이를 키우므로,
// 게임 화면을 줄여 보여 주는 배율(displayScale = 화면 css 폭 / 게임 폭)로 나눠 게임 좌표로 바꿉니다.
export function searchBarBottom({ touch, displayScale = 1 }) {
  const height = Math.max(SEARCH_BAR.height, touch ? SEARCH_BAR.minTouchPx / (displayScale || 1) : 0);
  return SEARCH_BAR.top + height;
}
