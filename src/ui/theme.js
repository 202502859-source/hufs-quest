// 게임 화면 스타일을 한곳에서 정합니다(12/3 화면 스타일 개편, 타이틀 화면과 같은 느낌).
// 캔버스(Phaser)는 이 파일의 상수를, HTML 창은 index.html 맨 위 :root의 CSS 변수(같은 값)를 씁니다. 값을 바꾸면 두 곳을 같이 고칩니다.

// 글꼴: 화면 글자는 모두 Pretendard(src/ui/pretendard.css). 불러오지 못하면 sans-serif.
export const UI_FONT = "Pretendard, sans-serif";
// 도트 글꼴: 캔버스가 도트용으로 확대돼(pixelArt) Pretendard가 뭉개지는 아주 작은 글자에만 남깁니다(쓰는 곳은 docs/ARCHITECTURE.md 변경 기록 참고).
export const PIXEL_FONT = "Galmuri11, sans-serif";
// 캔버스 글자가 이 크기(게임 px)보다 작으면 도트 글꼴로 그립니다(src/ui/widgets.js fontFor). 12/3 확대 캡처 비교로 정함.
export const SMALL_TEXT_PX = 12;
export const PIXEL_FONT_SMALL = "Galmuri9, sans-serif";

// 글자색
export const TEXT = {
  body: "#ffffff", // 본문
  sub: "#d6deeb", // 보조
  dim: "#a9b6cf", // 흐린 글
  accent: "#f2c94c", // 강조 노랑
  accentSoft: "#ffe7a3", // 연노랑
  onAccent: "#10182a", // 노랑 버튼 위 글자(남색)
};

// 창 · 패널 · 버튼
export const PANEL = {
  fill: 0x18233a, // 남색
  alpha: 0.92, // 반투명
  radius: 8, // 둥근 모서리(작은 버튼은 높이에 맞춰 줄어듦)
  line: 0xc9d4e8, // 얇은 밝은 테두리
  lineAlpha: 0.6,
  lineWidth: 1.5,
  accent: 0xf2c94c, // 강조 창 테두리 · 주요 버튼
  accentWidth: 2,
  accentHover: 0xf7d76e,
  hover: 0x2d3f63,
  shadow: 0x040812, // 부드러운 그림자
  disabled: 0x232a3a,
  disabledLine: 0x3d4557,
};
