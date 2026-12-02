import { getLang, setLang } from "../state.js";
import { PANEL, PIXEL_FONT, SMALL_TEXT_PX, TEXT, UI_FONT } from "./theme.js";

export const COLOR = { fill: PANEL.fill, hover: PANEL.hover, border: PANEL.accent, line: PANEL.line, shadow: 0x0a1020, gold: PANEL.accent, disabled: PANEL.disabled, disabledLine: PANEL.disabledLine };
// 글꼴은 src/ui/theme.js 한곳에서 정합니다.
export const FONT = UI_FONT;

const cornerRadius = (w, h) => Math.max(2, Math.min(PANEL.radius, Math.floor(Math.min(w, h) / 3.2)));

// 남색 반투명 · 둥근 모서리 · 얇은 테두리 패널입니다(12/3 스타일 개편, 예전: 모서리를 계단처럼 깎은 도트풍 + 4px 그림자).
// border가 강조색(노랑)이면 조금 굵게, 아니면 얇은 밝은 테두리. fillAlpha를 주면 채움의 투명도를 직접 정합니다.
export function drawPanel(g, x, y, w, h, { fill = COLOR.fill, border = COLOR.border, alpha = 1, fillAlpha = PANEL.alpha, shadow = true } = {}) {
  const r = cornerRadius(w, h);
  if (shadow) {
    // 부드러운 그림자: 아래로 조금 내려 여러 겹을 옅게
    for (let i = 4; i >= 1; i -= 1) g.fillStyle(PANEL.shadow, 0.07 * alpha).fillRoundedRect(x - i, y - i + 3, w + i * 2, h + i * 2, r + i);
  }
  g.fillStyle(fill, fillAlpha * alpha).fillRoundedRect(x, y, w, h, r);
  const accent = border === PANEL.accent;
  const lw = accent ? PANEL.accentWidth : PANEL.lineWidth;
  const lineAlpha = accent || border !== PANEL.line ? 1 : PANEL.lineAlpha;
  g.lineStyle(lw, border, lineAlpha * alpha).strokeRoundedRect(x + lw / 2, y + lw / 2, w - lw, h - lw, Math.max(1, r - lw / 2));
}

// 캔버스는 도트용으로 확대돼(pixelArt) 아주 작은 Pretendard 글자가 뭉개지므로, SMALL_TEXT_PX보다 작은 글자는 도트 글꼴로 둡니다.
export const fontFor = (size) => (size < SMALL_TEXT_PX ? PIXEL_FONT : FONT);

export function addLabel(scene, x, y, text, { size = 16, color = "#ffffff", ...rest } = {}) {
  return scene.add.text(x, y, text, { fontFamily: fontFor(size), fontSize: `${size}px`, color, ...rest });
}

// 버튼. 기본은 보조 버튼(남색 반투명 · 밝은 테두리), primary면 주요 버튼(노랑 채움 · 남색 글자), selected면 선택된 탭(노랑 채움).
// border 옵션은 예전 호출과 맞추려고 받기만 합니다(테두리 색은 종류로 정함).
export function addButton(scene, x, y, w, h, label, onClick, { size = 16, color = "#ffffff", primary = false, selected = false, weight = "600" } = {}) {
  const g = scene.add.graphics();
  const filled = primary || selected;
  const draw = (state) => {
    g.clear();
    if (state === "disabled") drawPanel(g, x, y, w, h, { fill: PANEL.disabled, border: PANEL.disabledLine, fillAlpha: 1, shadow: false });
    else if (filled) drawPanel(g, x, y, w, h, { fill: state === "hover" ? PANEL.accentHover : PANEL.accent, border: PANEL.accent, fillAlpha: 1, shadow: primary });
    else drawPanel(g, x, y, w, h, { fill: state === "hover" ? PANEL.hover : PANEL.fill, border: PANEL.line, shadow: false });
  };
  draw("normal");
  const textColor = filled ? TEXT.onAccent : color;
  const text = addLabel(scene, x + w / 2, y + h / 2, label, { size, color: textColor, fontStyle: weight }).setOrigin(0.5);
  const zone = scene.add.zone(x, y, w, h).setOrigin(0).setInteractive({ useHandCursor: true });
  let enabled = true;
  zone.on("pointerover", () => enabled && draw("hover"));
  zone.on("pointerout", () => enabled && draw("normal"));
  zone.on("pointerdown", () => enabled && onClick());
  // 눌러도 반응하지 않는 회색 모양으로 바꾸거나 되돌립니다.
  const setEnabled = (next) => {
    enabled = next;
    draw(next ? "normal" : "disabled");
    text.setColor(next ? textColor : "#6b7690");
    if (next) zone.setInteractive({ useHandCursor: true });
    else zone.disableInteractive();
  };
  return { g, text, zone, setEnabled };
}

// 960x540 기준으로 그린 화면을 게임 크기가 달라져도 가운데에 오게 합니다.
export function centerLayout(scene) {
  const apply = () => {
    scene.cameras.main.setScroll(-(scene.scale.width - 960) / 2, -(scene.scale.height - 540) / 2);
  };
  apply();
  scene.scale.on("resize", apply);
  scene.events.once("shutdown", () => scene.scale.off("resize", apply));
}

// 게임 크기가 달라져도 화면 전체를 덮는 어두운 막입니다.
export function addShade(scene, alpha) {
  return scene.add.rectangle(-600, -400, 2160, 1340, 0x060a14, alpha).setOrigin(0).setInteractive();
}

// KO/EN 전환 버튼 한 쌍입니다. 지금 쓰는 언어를 금색으로 표시합니다.
export function addLangButtons(scene, rightX, y) {
  const w = 44;
  const h = 32;
  [["ko", "KO"], ["en", "EN"]].forEach(([code, label], i) => {
    const active = getLang() === code;
    addButton(scene, rightX - (2 - i) * (w + 4) + 4, y, w, h, label, () => setLang(code), { size: 14, selected: active, color: TEXT.sub, weight: "700" });
  });
}
