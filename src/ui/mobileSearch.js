/*
 * 휴대폰 검색 화면(12/2). 터치 기기에서 맨 위 검색창을 누르면 여는, 화면 맨 위에 붙는 HTML 화면입니다. PC는 쓰지 않습니다(검색창 그대로).
 *
 * 왜: 아이폰(사파리 · 카톡 인앱) 가로 화면에서 검색창을 누르면 키보드가 올라오며 브라우저가 화면을 밀어 올려
 *     검색창이 화면 밖으로 나가고, 치는 글자가 보이지 않았습니다(키보드 위 ∧∨✓ 줄만 보임).
 * 어떻게: 입력칸을 "지금 실제로 보이는 영역"(visualViewport — 키보드를 뺀 영역)의 맨 위에 둡니다.
 *     화면 높이 = visualViewport 높이, 위치 = visualViewport가 밀린 만큼(offsetTop). 키보드가 올라오거나 브라우저가 화면을 밀어도
 *     visualViewport의 resize · scroll을 따라가므로 입력칸은 항상 키보드 위에 보입니다.
 * 흐름: 열기(게임 멈춤 · 게임 크기 고정) → 입력 → [질문] → 키보드를 내리고 화면 크기가 돌아올 때까지 기다림(visualViewport 확인)
 *     → 닫고 지금처럼 답변 창 + 검색 경험치. [닫기] · Esc는 질문 없이 닫습니다.
 * 글자는 textContent · value로만 넣습니다. 질문 내용은 화면 · 콘솔 · 저장소에 남기지 않습니다(서버로 보내는 것은 기존 askApi 그대로).
 */
import { getLang, onLangChange, t } from "../state.js";

export const MOBILE_SEARCH = { settleMs: 1500, pollMs: 60, stableChecks: 2, tolerance: 2, maxLength: 200 };

// 지금 실제로 보이는 영역(css px). visualViewport가 없으면 창 전체.
export function visibleRect(win = window) {
  const vv = win.visualViewport;
  if (vv && vv.width > 0 && vv.height > 0) return { left: vv.offsetLeft || 0, top: vv.offsetTop || 0, width: vv.width, height: vv.height };
  return { left: 0, top: 0, width: win.innerWidth, height: win.innerHeight };
}

/*
 * 키보드가 내려가 화면 높이가 돌아올 때까지 기다립니다. 돌아왔으면 true, 시간이 다 되면 false(그래도 진행은 합니다).
 * - target(열기 전 높이)에 tolerance 안으로 돌아오면 바로 끝.
 * - 열기 전 높이를 모르거나(0) 브라우저 막대 때문에 조금 다르게 돌아오는 경우: 높이가 stableChecks번 연속 그대로면 끝.
 *   단, 키보드가 아직 안 내려간 채 그대로인 것과 구분하려고 "처음 잰 높이보다 커진 뒤"에만 그렇게 봅니다.
 * getHeight · sleep을 주입해 브라우저 없이 테스트합니다(tests/mobileSearch.test.js).
 */
export async function waitForViewport({ getHeight, target = 0, timeoutMs = MOBILE_SEARCH.settleMs, pollMs = MOBILE_SEARCH.pollMs, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const first = getHeight();
  if (target > 0 && first >= target - MOBILE_SEARCH.tolerance) return true;
  let last = first;
  let stable = 0;
  for (let waited = 0; waited < timeoutMs; waited += pollMs) {
    await sleep(pollMs);
    const now = getHeight();
    if (target > 0 && now >= target - MOBILE_SEARCH.tolerance) return true;
    stable = now === last ? stable + 1 : 0;
    last = now;
    if (stable >= MOBILE_SEARCH.stableChecks && now > first + MOBILE_SEARCH.tolerance) return true;
  }
  return false;
}

/*
 * 화면을 만듭니다. hooks:
 *   canOpen()  지금 열어도 되는지(튜토리얼 · 출석 창 · 다른 창이 떠 있으면 false)
 *   onOpen()   열렸을 때(게임 멈춤 · 게임 크기 고정)
 *   onClose(question) 닫히고 화면 크기가 돌아온 뒤. question이 있으면 질문, null이면 그냥 닫음
 * open()은 사용자가 누른 그 순간(click 처리 안)에 불러야 합니다 — 아이폰은 그때만 focus()로 키보드를 올려 줍니다.
 */
export function createMobileSearch({ canOpen = () => true, onOpen = () => {}, onClose = () => {}, win = window, doc = document } = {}) {
  const root = doc.createElement("div");
  root.className = "msearch";
  root.hidden = true;
  const form = doc.createElement("form");
  form.className = "msearch-form";
  form.setAttribute("role", "search");
  const input = doc.createElement("input");
  input.type = "search";
  input.className = "msearch-input";
  input.maxLength = MOBILE_SEARCH.maxLength;
  input.autocomplete = "off";
  input.enterKeyHint = "search";
  const ask = doc.createElement("button");
  ask.type = "submit";
  ask.className = "msearch-ask";
  const close = doc.createElement("button");
  close.type = "button";
  close.className = "msearch-close";
  form.append(input, ask, close);
  root.append(form);
  doc.body.append(root);

  const applyText = () => {
    input.placeholder = t("searchPlaceholder"); // 안내 글귀는 맨 위 검색창과 같은 문구
    input.setAttribute("aria-label", t("searchPlaceholder"));
    ask.textContent = t("searchButton");
    close.textContent = t("mobileSearchClose");
    root.lang = getLang();
  };
  applyText();
  onLangChange(applyText);

  let open = false;
  let closing = false;
  let heightBefore = 0;

  // 보이는 영역(키보드를 뺀 영역)에 맞춰 놓습니다.
  const place = () => {
    if (!open) return;
    const r = visibleRect(win);
    Object.assign(root.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  };
  win.visualViewport?.addEventListener?.("resize", place);
  win.visualViewport?.addEventListener?.("scroll", place);
  win.addEventListener("resize", place);

  // 키보드를 내리고, 화면 높이가 돌아온 뒤에 닫습니다. question이 있으면 질문으로 넘깁니다.
  async function finish(question) {
    if (!open || closing) return;
    closing = true;
    input.blur();
    ask.disabled = true;
    close.disabled = true;
    await waitForViewport({ getHeight: () => visibleRect(win).height, target: heightBefore });
    // 브라우저가 키보드 때문에 밀어 올린 화면을 제자리로
    win.scrollTo?.(0, 0);
    open = false;
    closing = false;
    root.hidden = true;
    ask.disabled = false;
    close.disabled = false;
    input.value = "";
    onClose(question);
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const question = input.value.trim();
    if (!question) {
      input.focus();
      return;
    }
    finish(question);
  });
  close.addEventListener("click", () => finish(null));
  root.addEventListener("keydown", (event) => {
    // 입력 중인 키가 게임 조작으로 넘어가지 않게 막고, Esc는 닫기(한글 조합 중의 Esc는 조합 취소라 그대로 둠)
    event.stopPropagation();
    if (event.key === "Escape" && !event.isComposing && event.keyCode !== 229) finish(null);
  });
  ["keyup", "keypress"].forEach((type) => root.addEventListener(type, (event) => event.stopPropagation()));
  // 입력칸 바깥(어두운 부분)을 눌러도 닫지 않습니다 — 키보드를 치다 잘못 눌러 글이 사라지지 않게. 닫기는 [닫기] · Esc로만.

  return {
    isOpen: () => open,
    // 열었으면 true. 누른 그 순간에 불러야 키보드가 올라옵니다.
    open() {
      if (open || !canOpen()) return false;
      open = true;
      closing = false;
      heightBefore = visibleRect(win).height;
      root.hidden = false;
      place();
      onOpen();
      input.focus();
      return true;
    },
    // 로그아웃 등으로 바로 치워야 할 때(기다리지 않고, 콜백 없이)
    hide() {
      if (!open) return;
      input.blur();
      open = false;
      closing = false;
      root.hidden = true;
      input.value = "";
    },
  };
}
