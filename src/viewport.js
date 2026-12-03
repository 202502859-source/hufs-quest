import { isTouchDevice, onTouchDetected } from "./device.js";
import { onLangChange, t } from "./state.js";
import { TOUCH_GAME_SCALE } from "./ui/hudLayout.js";

const BASE_WIDTH = 960;
const BASE_HEIGHT = 540;
const MAX_ASPECT = 21 / 9;
// 12/2 PC 화면 맞춤(PM 결정: 이종헌): PC에서 게임 1칸이 화면에 그려지는 크기의 상한(css px). 창이 이보다 커지면 HUD · 창은 더 커지지 않고
// 게임 크기(보이는 지도)가 늘어납니다. 0.75 = 화면 배율 200%인 PC(1440×900 css)에서 창을 반쪽(720 css)으로 줄였을 때의 크기(캡처로 잼).
export const PC_MAX_SCALE = 0.75;
// 화면 배율 100% 모니터에서는 0.75배면 도트 글자가 뭉개지므로, 게임 1칸이 실제 화면 1픽셀보다 작아지지는 않게 합니다(상한 = max(0.75, 1 ÷ 화면 배율)).
const PC_MIN_DEVICE_PX = 1;
const PC_MIN_ASPECT = 4 / 3; // 이보다 세로로 긴 창은 위아래를 비웁니다(태블릿 가로와 같은 범위까지만 HUD 배치를 확인함)
const PC_MAX_GAME = { width: 3840, height: 2160 }; // 지도(1640×1532, 카메라 3배 = 4920×4596) 바깥이 보이지 않는 범위

const isPortrait = () => window.innerHeight > window.innerWidth;

// 지금 실제로 보이는 화면 크기(css px). 12/2: 휴대폰 브라우저(사파리 탭 막대 · 카톡 인앱)는 window.innerHeight가 보이는 영역과
// 다를 수 있어 visualViewport가 있으면 그 폭 · 높이를 씁니다(손가락으로 확대한 상태도 원래 크기로 되돌려 셈).
export function visibleSize(win = window) {
  const vv = win.visualViewport;
  if (vv && vv.width > 0 && vv.height > 0) return { width: vv.width * (vv.scale || 1), height: vv.height * (vv.scale || 1) };
  return { width: win.innerWidth, height: win.innerHeight };
}

// 휴대폰 검색 화면(키보드가 떠 있는 동안)처럼 게임 크기를 잠시 고정해야 할 때 켭니다. 끄면 바로 다시 맞춥니다.
let frozen = false;
let applyNow = null;
export function freezeViewport(on) {
  frozen = Boolean(on);
  if (!frozen) applyNow?.();
}

// 화면 비율에 맞춘 가장 작은 게임 크기(짧은 쪽이 960 또는 540).
function fitAspect(aspect) {
  if (aspect >= BASE_WIDTH / BASE_HEIGHT) return { width: BASE_HEIGHT * aspect, height: BASE_HEIGHT };
  return { width: BASE_WIDTH, height: BASE_WIDTH / aspect };
}

// PC(12/2): 창 비율에 맞춰 꽉 채우고(검은 여백 없음), 그려지는 배율이 상한을 넘으면 그만큼 게임 크기를 늘립니다(최소 960×540).
// dpr: 화면 배율(devicePixelRatio).
export function pcViewportSize(size, dpr = 1) {
  const aspect = Math.min(Math.max(size.width / size.height, PC_MIN_ASPECT), MAX_ASPECT);
  const base = fitAspect(aspect);
  const shownHeight = Math.min(size.height, size.width / aspect); // 게임이 실제로 그려질 높이(css px)
  const cap = Math.max(PC_MAX_SCALE, PC_MIN_DEVICE_PX / (dpr > 0 ? dpr : 1));
  const grow = Math.min(Math.max(1, shownHeight / cap / base.height), PC_MAX_GAME.width / base.width, PC_MAX_GAME.height / base.height);
  return { width: Math.round(base.width * grow), height: Math.round(base.height * grow) };
}

// 터치 기기의 가로 화면은 왜곡 없이 꽉 차도록 게임 크기를 화면 비율에 맞춥니다(세로는 돌리라는 안내만 뜨므로 960×540). PC는 pcViewportSize.
// size: 게임을 놓을 자리의 크기(기본 = 보이는 화면). 안전 영역을 뺀 #game 크기를 넘길 수 있습니다.
export function viewportSize(size = visibleSize()) {
  if (!isTouchDevice()) return pcViewportSize(size, window.devicePixelRatio);
  if (isPortrait()) return { width: BASE_WIDTH, height: BASE_HEIGHT };
  return touchViewportSize(size);
}

// 터치 기기 가로(12/3 베타 피드백): 화면 비율에 맞춘 크기 × TOUCH_GAME_SCALE(0.9) → 화면에 약 1.11배로 그려짐(hudLayout.js).
export function touchViewportSize(size) {
  const fit = fitAspect(Math.min(size.width / size.height, MAX_ASPECT));
  return { width: Math.round(fit.width * TOUCH_GAME_SCALE), height: Math.round(fit.height * TOUCH_GAME_SCALE) };
}

// 안전 영역 네 값(css px). 아이폰 가로의 노치(왼쪽 · 오른쪽) · 홈 막대(아래), 인앱 브라우저가 웹 화면 위에 겹쳐 그리는 막대(위 · 아래).
// index.html #game이 비우는 것과 같은 값입니다. env()는 코드에서 바로 읽을 수 없어, 안 보이는 칸의 padding으로 읽습니다.
let safeProbe = null;
export function safeArea() {
  const zero = { top: 0, right: 0, bottom: 0, left: 0 };
  if (typeof document === "undefined" || !document.createElement || !document.body || typeof getComputedStyle !== "function") return zero;
  if (!safeProbe) {
    safeProbe = document.createElement("div");
    safeProbe.setAttribute("aria-hidden", "true");
    safeProbe.style.cssText =
      "position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)";
    document.body.appendChild(safeProbe);
  }
  const cs = getComputedStyle(safeProbe);
  const px = (v) => parseFloat(v) || 0;
  return { top: px(cs.paddingTop), right: px(cs.paddingRight), bottom: px(cs.paddingBottom), left: px(cs.paddingLeft) };
}

// 휴대폰의 주소창을 숨기기 위해 첫 터치 때 전체 화면을 요청합니다. 지원하지 않는 브라우저에서는 그냥 넘어갑니다.
function requestFullscreenOnce() {
  const request = () => {
    const root = document.documentElement;
    if (!root.requestFullscreen || document.fullscreenElement) return;
    root
      .requestFullscreen({ navigationUI: "hide" })
      .then(() => window.screen.orientation?.lock?.("landscape"))
      .catch(() => {});
  };
  window.addEventListener("pointerup", request, { once: true });
}

export function setupViewport(game) {
  const notice = document.getElementById("rotate-notice");
  const noticeText = document.getElementById("rotate-text");

  const apply = () => {
    const portrait = isTouchDevice() && isPortrait();
    notice.hidden = !portrait;
    // 세로 안내가 떠 있는 동안 미니게임 타이머 등이 흐르지 않게 멈춥니다.
    if (portrait && !game.isPaused) game.pause();
    if (!portrait && game.isPaused) game.resume();
    // 휴대폰 키보드가 올라와 화면이 줄어든 경우에는 게임 크기를 바꾸지 않습니다.
    // 휴대폰 검색 화면이 열려 있는 동안(freezeViewport)도 같습니다.
    if (portrait || frozen || document.activeElement?.tagName === "INPUT") return;
    // 비율은 실제로 게임이 놓이는 자리(#game: 안전 영역을 뺀 폭)와 보이는 높이(위 · 아래 안전 영역을 뺌)로 정합니다.
    const visible = visibleSize();
    const safe = safeArea();
    const parentWidth = game.canvas?.parentElement?.getBoundingClientRect?.().width;
    const { width, height } = viewportSize({
      width: parentWidth > 0 ? Math.min(parentWidth, visible.width) : visible.width,
      height: Math.max(1, visible.height - safe.top - safe.bottom),
    });
    // 창 크기가 바뀐 직후에는 Phaser가 기억하는 부모 크기(parentSize)가 아직 "바로 전 창 크기"입니다.
    // 그대로 refresh()를 부르면 옛 크기에 맞춰 놓고 끝에서 parentSize만 새 값으로 바꿔서, Phaser 자체 확인(step)이
    // "바뀐 것 없음"으로 보고 다시 맞추지 않습니다 → 화면이 작게 남거나 창보다 커져 잘림(12/2 버그).
    // 그래서 크기를 정하기 전에 부모 크기를 먼저 다시 읽습니다. setGameSize()도 안에서 refresh()를 부르므로 그 앞에 둡니다.
    game.scale.getParentBounds();
    if (width !== game.scale.width || height !== game.scale.height) game.scale.setGameSize(width, height);
    game.scale.refresh();
  };

  const updateText = () => {
    noticeText.textContent = t("rotateNotice");
  };

  updateText();
  onLangChange(updateText);
  applyNow = apply;
  apply();
  window.addEventListener("resize", apply);
  // 휴대폰 주소창 · 탭 막대 · 키보드가 들어가고 나올 때는 window resize 없이 visualViewport만 바뀌기도 합니다.
  window.visualViewport?.addEventListener?.("resize", apply);
  window.addEventListener("orientationchange", apply);
  document.addEventListener("fullscreenchange", apply);
  onTouchDetected(apply);
  if (isTouchDevice()) requestFullscreenOnce();
}
