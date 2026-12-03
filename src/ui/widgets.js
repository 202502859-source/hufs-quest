import { getLang, setLang } from "../state.js";
import { isTouchDevice } from "../device.js";
import { MIN_HIT_CSS, touchHitRect } from "./hudLayout.js";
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
// 화면 1 css px에 해당하는 게임(그 장면의 월드) px 수의 역수: 캔버스 css 폭 / 게임 폭 × 그 장면 카메라 배율
export function cssPerGamePx(scene) {
  const rect = scene.game?.canvas?.getBoundingClientRect?.();
  const display = rect && rect.width > 0 ? rect.width / scene.scale.width : 1;
  return display * (scene.cameras?.main?.zoom ?? 1);
}
// hitClip: 터치 기기에서 누르는 칸을 넓힐 때 넘지 않을 가로 경계 { x0, x1 }(붙어 있는 버튼끼리)
export function addButton(scene, x, y, w, h, label, onClick, { size = 16, color = "#ffffff", primary = false, selected = false, weight = "600", hitClip } = {}) {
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
  // 12/3 베타 피드백: 터치 기기는 누르는 칸만 실제 화면 MIN_HIT_CSS(44px) 이상으로 넓힘(보이는 버튼 · PC는 그대로)
  const hit = isTouchDevice() ? touchHitRect({ x, y, w, h }, Math.ceil(MIN_HIT_CSS / cssPerGamePx(scene)), hitClip) : { x, y, w, h };
  const zone = scene.add.zone(hit.x, hit.y, hit.w, hit.h).setOrigin(0).setInteractive({ useHandCursor: true });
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
// content: 그 화면에서 실제로 그리는 범위(960x540 기준 좌표 { x0, y0, x1, y1 }, 그림자 포함).
// 12/3 모바일 확대: 휴대폰 게임 크기가 960x540보다 작을 수 있어(예: 1052×486), 그리는 범위가 화면 밖으로 나가면 그만큼만 줄여 보입니다.
// 범위가 들어가면 배율 1 그대로(= 휴대폰에서 1.11배로 크게 보임). PC(게임 960x540 이상)는 언제나 배율 1 · 예전과 같은 자리.
// (휴대폰에서는 그 범위의 가운데를 화면 가운데에 둡니다.)
// top(선택): 휴대폰에서 그리는 범위의 위 끝을 놓을 게임 y를 돌려주는 함수(예: 검색창 아래 — 답변 창). 없으면 가운데.
export function centerLayout(scene, content, { top } = {}) {
  const apply = () => {
    const camera = scene.cameras.main;
    const { width: W, height: H } = scene.scale;
    if (W >= 960 && H >= 540) {
      // PC · 큰 화면: 예전과 같음(배율 1, 960x540 가운데)
      camera.setZoom(1).setScroll(-(W - 960) / 2, -(H - 540) / 2);
      return;
    }
    // 휴대폰(게임이 960x540보다 작음): 그리는 범위의 가운데를 화면 가운데에, 들어가지 않으면 그만큼만 줄임
    const box = content ?? { x0: 0, y0: 0, x1: 960, y1: 540 };
    const y0 = top ? top() : null;
    const room = y0 === null ? H : H - 8 - y0;
    const zoom = Math.min(1, W / (box.x1 - box.x0), room / (box.y1 - box.y0));
    camera.setZoom(zoom);
    // 위 끝을 y0에 맞출 때: 화면 y = H/2 + (월드 y − 가운데 y) × 배율 → 가운데 y = box.y0 − (y0 − H/2) / 배율
    camera.centerOn((box.x0 + box.x1) / 2, y0 === null ? (box.y0 + box.y1) / 2 : box.y0 - (y0 - H / 2) / zoom);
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
  const split = rightX - w - 2; // 두 버튼 사이 가운데(터치 누르는 칸 경계)
  [["ko", "KO"], ["en", "EN"]].forEach(([code, label], i) => {
    const active = getLang() === code;
    const hitClip = i === 0 ? { x1: split } : { x0: split };
    addButton(scene, rightX - (2 - i) * (w + 4) + 4, y, w, h, label, () => setLang(code), { size: 14, selected: active, color: TEXT.sub, weight: "700", hitClip });
  });
}
