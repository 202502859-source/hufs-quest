/*
 * 지도 위 퀴즈 상자 표시(미니맵 · 전체 지도 공통, 11/27 오후): 작은 샛노란 원 + 1px 어두운 테두리. 깜빡이지 않습니다.
 * 내 위치(흰색 깜빡이는 네모) · 다음 부스 강조(노란 네모 테두리, 깜빡임) · 부스(파란 네모)와는 모양(원)과 정지 표시로 구분합니다.
 * 크기는 지도마다 다른 점 배율 k에 곱합니다(미니맵 k = MINIMAP dot, 전체 지도 k = QUIZ_DOT.fullMapK).
 * 반지름 1.32 × k — 12/2 19차에 10% 키움(예전 1.2 × k = 주황 네모 한 변 4 × k의 약 60% 지름 → 지금 약 66%).
 */
export const QUIZ_DOT_RADIUS_BEFORE = 1.2;
export const QUIZ_DOT_RADIUS = 1.32;
export const QUIZ_DOT = { color: 0xffe600, edge: 0x10182a, edgePx: 1, blink: false, squareBefore: 4, fullMapK: 2.5 };

// 지도 위 내 위치 표시 색(미니맵 · 전체 지도 공통, 11/27 저녁 PM 결정: 노랑 0xffe14d → 흰색). 어두운 그림자 네모 · 깜빡임은 그대로.
export const HERE_COLOR = 0xffffff;
export const HERE_COLOR_BEFORE = 0xffe14d;

// graphics에 퀴즈 점 하나를 그립니다. (x, y): 지도 위 가운데, k: 점 배율
export function drawQuizDot(graphics, x, y, k) {
  const r = QUIZ_DOT_RADIUS * k;
  graphics.fillStyle(QUIZ_DOT.edge, 1).fillCircle(x, y, r + QUIZ_DOT.edgePx);
  graphics.fillStyle(QUIZ_DOT.color, 1).fillCircle(x, y, r);
  return graphics;
}

// 지도 위 스탬프 랠리 부스 표시(미니맵 · 일일 퀘스트 창 범례 공통, 12/2 19차에 HudScene에서 옮김): 흰 네모(한 변 6k) 안에 부스 지붕색 파란 네모(한 변 4k).
export const BOOTH_DOT = { color: 0x2f6fd0, edge: 0xffffff, size: 4, edgeSize: 6 };
export function drawBoothDot(graphics, x, y, k) {
  const outer = BOOTH_DOT.edgeSize * k, inner = BOOTH_DOT.size * k;
  graphics.fillStyle(BOOTH_DOT.edge, 1).fillRect(x - outer / 2, y - outer / 2, outer, outer);
  graphics.fillStyle(BOOTH_DOT.color, 1).fillRect(x - inner / 2, y - inner / 2, inner, inner);
  return graphics;
}

// 일일 퀘스트 창 범례: 줄 이름("스탬프 랠리" · "일일 퀴즈") 오른쪽에 지도와 같은 표식을 하나씩. gap: 이름 끝 ↔ 표식 왼쪽 끝
export const DAILY_LEGEND = { gap: 5 };
