import { isTouchDevice, onTouchDetected } from "../device.js";
import { getLang, onLangChange, t } from "../state.js";
import { SEARCH_BAR, fitPlaceholderPx } from "./searchBarLayout.js";
import { escapeLeaves, releaseAfterEmptySubmit, releaseFocus } from "./searchBarFocus.js";

// HUD 기준(게임 좌표) 검색창 위치입니다. 숫자는 src/ui/searchBarLayout.js(HUD 배치 계산과 같이 씀)
const { left: LEFT, top: TOP, height: HEIGHT, rightGap: RIGHT_GAP, minTouchPx: MIN_TOUCH_PX } = SEARCH_BAR;

/*
 * 화면 맨 위에 항상 떠 있는 학사 정보 검색창입니다.
 * 한글 입력(IME)이 깨지지 않도록 Phaser 글자가 아니라 HTML 입력칸을 게임 화면 위에 얹습니다.
 * 12/2: 눈에 띄게 키웠습니다 — 자리 · 크기는 searchBarLayout.js, 밝은 테두리 · 돋보기 그림은 index.html의 .search-bar.
 */
// onMobileOpen: 터치 기기에서 검색창을 눌렀을 때 부릅니다(휴대폰 검색 화면 열기, 12/2). 없으면 PC처럼 그 자리에서 입력합니다.
export function createSearchBar(game, onSubmit, { onMobileOpen = null } = {}) {
  const form = document.createElement("form");
  form.className = "ask-form search-bar";
  form.setAttribute("role", "search");
  const input = document.createElement("input");
  input.type = "search";
  input.maxLength = 200;
  input.autocomplete = "off";
  input.enterKeyHint = "search";
  const button = document.createElement("button");
  button.type = "submit";
  form.append(input, button);

  // 안내 문구가 칸보다 길면 안내 문구 글자만 줄입니다(12/3, 최소 12px). 입력 글자 크기는 그대로(index.html --search-ph).
  // 입력칸 폭 · 글자 크기가 바뀌는 place(), 언어 바꿈(applyText), 글꼴 로드 뒤에 다시 잽니다.
  let measure = null;
  const fitPlaceholder = () => {
    if (form.hidden || !input.clientWidth) return;
    const style = getComputedStyle(input);
    const basePx = parseFloat(style.fontSize);
    const room = input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    measure ??= document.createElement("canvas").getContext("2d");
    if (!measure || !basePx) return;
    measure.font = `${style.fontStyle} ${style.fontWeight} ${basePx}px ${style.fontFamily}`;
    const px = fitPlaceholderPx({ textWidth: measure.measureText(input.placeholder).width, room, basePx });
    if (px < basePx) input.style.setProperty("--search-ph", `${px}px`);
    else input.style.removeProperty("--search-ph");
  };

  const applyText = () => {
    input.placeholder = t("searchPlaceholder");
    input.setAttribute("aria-label", t("searchPlaceholder"));
    button.textContent = t("searchButton");
    form.lang = getLang();
    fitPlaceholder();
  };
  applyText();
  onLangChange(applyText);

  // 휴대폰(터치): 이 자리에서 입력하면 키보드가 올라오며 검색창이 화면 밖으로 밀립니다. 그래서 입력칸은 읽기 전용으로 두고
  // (눌러도 키보드가 안 올라옴), 누르면 화면 맨 위에 붙는 휴대폰 검색 화면(src/ui/mobileSearch.js)을 엽니다. PC는 그대로.
  // 누른 그 순간(click 처리 안)에 열어야 아이폰이 키보드를 올려 줍니다.
  const mobile = () => Boolean(onMobileOpen) && isTouchDevice();
  const applyMobile = () => {
    input.readOnly = mobile();
  };
  applyMobile();
  onTouchDetected(applyMobile);
  form.addEventListener(
    "click",
    (event) => {
      if (!mobile() || input.disabled) return;
      event.preventDefault();
      event.stopPropagation();
      releaseFocus(form, document); // 입력칸 · "질문" 버튼 어느 쪽에 남은 포커스든 뺌
      onMobileOpen();
    },
    true,
  );

  // 검색창 안(입력칸 · "질문" 버튼)에 남은 포커스를 뺍니다. 포커스가 남으면 아래 키 막기 때문에 방향키 · Esc가 게임에 닿지 않습니다.
  const release = () => releaseFocus(form, document);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const question = input.value.trim();
    if (!question) {
      releaseAfterEmptySubmit(button, document);
      return;
    }
    // 입력칸뿐 아니라 마우스로 누른 "질문" 버튼의 포커스도 뺍니다(12/1). 답변 창을 닫은 뒤 바로 방향키로 움직일 수 있게.
    release();
    onSubmit(question);
  });
  // Esc: 검색창에서 빠져나옵니다. 입력한 글자는 지우지 않습니다(type="search"의 Esc 기본 동작 = 글자 지우기를 막음). 한글 조합 중에는 그대로 둡니다.
  form.addEventListener("keydown", (event) => {
    if (!escapeLeaves(event)) return;
    event.preventDefault();
    release();
  });
  // 입력 중인 키(방향키, 스페이스, M 등)가 게임 조작으로 넘어가지 않게 막습니다.
  ["keydown", "keyup", "keypress"].forEach((type) => form.addEventListener(type, (event) => event.stopPropagation()));
  // 게임 화면(캔버스)을 누르거나 터치하면 검색창에서 빠져나옵니다. Phaser가 캔버스 mousedown의 기본 동작(포커스 옮기기)을 막아서
  // 브라우저가 알아서 포커스를 빼 주지 않습니다. pointerdown이 없는 브라우저를 위해 mousedown · touchstart도 듣습니다(여러 번 불려도 같음).
  ["pointerdown", "mousedown", "touchstart"].forEach((type) => game.canvas.addEventListener(type, release, { passive: true }));

  document.body.append(form);

  const place = () => {
    const rect = game.canvas.getBoundingClientRect();
    const scale = rect.width / game.scale.width;
    const width = Math.max(160, game.scale.width - LEFT - RIGHT_GAP);
    const height = Math.max(HEIGHT * scale, isTouchDevice() ? MIN_TOUCH_PX : 0);
    Object.assign(form.style, {
      left: `${rect.left + LEFT * scale}px`,
      top: `${rect.top + TOP * scale}px`,
      width: `${width * scale}px`,
      height: `${height}px`,
      // 16px보다 작으면 일부 휴대폰이 입력할 때 화면을 확대합니다.
      fontSize: `${Math.max(isTouchDevice() ? 16 : 14, 17 * scale)}px`,
    });
    fitPlaceholder();
  };
  place();
  game.scale.on("resize", place);
  window.addEventListener("resize", place);
  // 웹 글꼴(Pretendard)이 늦게 오면 글자 폭이 달라지므로 다시 잽니다.
  document.fonts?.ready?.then(fitPlaceholder);
  document.fonts?.addEventListener?.("loadingdone", fitPlaceholder);

  return {
    setVisible(visible) {
      form.hidden = !visible;
      if (visible) place();
      else release();
    },
    clear() {
      input.value = "";
    },
    // 튜토리얼(12/2) 동안: 입력을 막고("dim" · "lit" 둘 다) 스페이스 · 글자가 들어가지 않게 포커스를 뺍니다.
    // "dim"은 다른 기능을 설명하는 동안 흐리게, "lit"은 검색창을 설명하는 동안 밝게, "off"는 평소대로.
    setTutorial(state) {
      const on = state === "dim" || state === "lit";
      input.disabled = on;
      button.disabled = on;
      form.style.pointerEvents = on ? "none" : "";
      form.style.opacity = state === "dim" ? "0.28" : "";
      if (on) release();
    },
  };
}
