import { isTouchDevice, onTouchDetected } from "./device.js";
import { onLangChange, t } from "./state.js";

const BASE_WIDTH = 960;
const BASE_HEIGHT = 540;
const MAX_ASPECT = 21 / 9;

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

// PC는 960x540을 유지합니다. 터치 기기의 가로 화면은 왜곡 없이 꽉 차도록 게임 크기를 화면 비율에 맞춥니다.
// size: 게임을 놓을 자리의 크기(기본 = 보이는 화면). 노치 쪽 안전 영역을 뺀 #game 폭을 넘길 수 있습니다.
export function viewportSize(size = visibleSize()) {
  if (!isTouchDevice() || isPortrait()) return { width: BASE_WIDTH, height: BASE_HEIGHT };
  const aspect = Math.min(size.width / size.height, MAX_ASPECT);
  if (aspect >= BASE_WIDTH / BASE_HEIGHT) return { width: Math.round(BASE_HEIGHT * aspect), height: BASE_HEIGHT };
  return { width: BASE_WIDTH, height: Math.round(BASE_WIDTH / aspect) };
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
    // 비율은 실제로 게임이 놓이는 자리(#game: 노치 쪽 안전 영역을 뺀 폭)와 보이는 높이로 정합니다.
    const visible = visibleSize();
    const parentWidth = game.canvas?.parentElement?.getBoundingClientRect?.().width;
    const { width, height } = viewportSize({ width: parentWidth > 0 ? Math.min(parentWidth, visible.width) : visible.width, height: visible.height });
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
